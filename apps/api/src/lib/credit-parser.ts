/**
 * Reads "money received" alerts from Indian banks and UPI apps.
 *
 * It would rather miss a credit than invent one: anything unclear returns null and the
 * merchant confirms by hand.
 */
export interface ParsedCredit {
  amountPaise: number;
  /** 12-digit UPI reference (RRN), when the alert carries exactly one. */
  utr: string | null;
  payer: string | null;
  /** NX code from the UPI note, when the alert includes exactly one. */
  payCode: string | null;
}

/** The code NXPayment puts at the start of the UPI note. */
export function findPayCode(text: string): string | null {
  const found = text.toUpperCase().match(/\bNX[A-Z2-9]{8}\b/g);
  return found?.length === 1 ? found[0]! : null;
}

const AMOUNT = /(?:\brs\.?|\binr\.?|₹|\brupees)\s*:?\s*(\d[\d,]*(?:\.\d{1,2})?)(?!\.?\d)(\s*(?:lakhs?|lacs?|crores?|cr\b|k\b|thousand))?/gi;

const RECEIVED = /\b(?:credited|received|deposited|(?:has |have )?(?:paid|sent) you)\b/i;

/** Money going out. "Debited for Rs 240; SWIGGY credited" is a payment made, not received. */
const OUTGOING =
  /\b(?:debited|withdrawn|spent|deducted|purchase|you(?:'ve| have)? (?:paid|sent)|(?:paid|sent|transferred|transfer) to|credited to (?:beneficiary|payee|merchant))\b|\bdr\b/i;

/** Wording that means the money has not arrived, or is not a customer paying. */
const NOT_A_PAYMENT =
  /\b(?:request(?:ed|s)?|requesting|will be|to be|shall be|not (?:been )?(?:credited|received)|pending|processing|failed|declined|unsuccessful|revers(?:ed|al)|refund(?:ed)?|cashback|reward|offer|loan|emi|interest|salary|credit card|bill|recharge|limit|otp)\b/i;

const BALANCE = /\b(?:bal(?:ance)?|avl|avbl|available)\b/i;

function normalise(text: string): string {
  return text
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, "")
    .replace(/[\u00a0\t\r ]+/g, " ")
    .trim();
}

function splitClauses(text: string): string[] {
  return text.split(/\n+|;|[!?]\s+|(?<!\b(?:rs|inr|no|ref|a\/c|ac))\.\s+(?!\d)/i);
}

function toPaise(raw: string): number {
  const [rupees, paise = ""] = raw.replace(/,/g, "").split(".");
  return Number(rupees) * 100 + Number(paise.padEnd(2, "0"));
}

function findUtr(text: string): string | null {
  const labelled = [
    ...text.matchAll(
      /\b(?:utr|rrn|ref(?:erence)?|txn|transaction|upi)\b[^\d\n]{0,40}(\d{12})(?!\d)/gi
    ),
  ].map((m) => m[1]!);
  const found = new Set(labelled);
  return found.size === 1 ? [...found][0]! : null;
}

export function parseCreditAlert(rawText: string): ParsedCredit | null {
  const text = normalise(rawText);
  if (!text || OUTGOING.test(text)) return null;

  const amounts = new Set<number>();
  for (const clause of splitClauses(text)) {
    if (!RECEIVED.test(clause)) continue;
    if (NOT_A_PAYMENT.test(clause)) return null;
    let from = 0;
    for (const match of clause.matchAll(AMOUNT)) {
      const before = clause.slice(from, match.index);
      from = match.index + match[0].length;
      if (BALANCE.test(before)) continue;
      if (match[2]) return null;
      amounts.add(toPaise(match[1]!));
    }
  }
  if (amounts.size !== 1) return null;

  const [amountPaise] = amounts;
  if (!Number.isSafeInteger(amountPaise) || amountPaise! <= 0) return null;
  return {
    amountPaise: amountPaise!,
    utr: findUtr(text),
    payer: /\b(?:from|by|vpa)\s+(?:vpa\s+)?([a-z0-9._-]{2,64}@[a-z][a-z0-9]{1,30})\b/i.exec(text)?.[1] ?? null,
    payCode: findPayCode(text),
  };
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h\d)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&#8377;|&#x20b9;/gi, "₹")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"');
}
