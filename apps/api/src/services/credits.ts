import { nanoid } from "nanoid";
import { formatInr, type PaymentDto } from "@nxpayment/shared";
import { getDb } from "../db/schema.js";
import {
  findClaimants,
  isOpen,
  LATE_WINDOW_MS,
  mayBeSameMoney,
  soleOpenClaimant,
  type MatchCredit,
  type MatchPayment,
} from "../lib/credit-matcher.js";
import { pushAlert } from "./alerts.js";
import { getAutoConfirmSettings } from "./auto-confirm-settings.js";
import { listPendingConfirms, merchantConfirm } from "./payments.js";

/**
 * recorded: seen, waiting for a person or unrelated to any payment
 * confirmed: linked to a payment that is now paid
 * review: could belong to more than one payment, or repeat an earlier alert
 * duplicate: repeats a credit that is already settled
 */
export type CreditOutcome = "recorded" | "confirmed" | "review" | "duplicate";

export interface Credit extends MatchCredit {
  source: string;
  payer: string | null;
  outcome: CreditOutcome;
  paymentId: string | null;
}

export interface CreditInput {
  amountPaise: number;
  observedAt?: string;
  utr?: string | null;
  payer?: string | null;
  source: string;
  note?: string | null;
  externalId?: string;
  payCode?: string | null;
  /** Only trusted sources may confirm a payment without a person. */
  trusted: boolean;
}

export class CreditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CreditError";
  }
}

interface CreditRow {
  id: string;
  amount_paise: number;
  observed_at: string;
  utr: string | null;
  source: string | null;
  payer: string | null;
  outcome: CreditOutcome;
  matched_payment_id: string | null;
  pay_code: string | null;
}

function toCredit(row: CreditRow): Credit {
  return {
    id: row.id,
    amountPaise: row.amount_paise,
    observedAt: row.observed_at,
    utr: row.utr,
    source: row.source ?? "manual",
    payer: row.payer,
    outcome: row.outcome,
    paymentId: row.matched_payment_id,
    payCode: row.pay_code,
  };
}

function getCredit(id: string): Credit | null {
  const row = getDb().prepare(`SELECT * FROM observed_credits WHERE id = ?`).get(id) as CreditRow | undefined;
  return row ? toCredit(row) : null;
}

export function listCredits(limit = 20): Credit[] {
  return (
    getDb()
      .prepare(`SELECT * FROM observed_credits ORDER BY observed_at DESC, rowid DESC LIMIT ?`)
      .all(limit) as CreditRow[]
  ).map(toCredit);
}

/** UPI payments for this amount that no credit has been linked to yet. */
function unlinkedPayments(amountPaise: number): MatchPayment[] {
  return getDb()
    .prepare(
      `SELECT id, amount_paise AS amountPaise, status, created_at AS createdAt, expires_at AS expiresAt,
              pay_code AS payCode
       FROM payments p
       WHERE amount_paise = ? AND method = 'upi'
         AND NOT EXISTS (SELECT 1 FROM observed_credits c WHERE c.matched_payment_id = p.id)`
    )
    .all(amountPaise) as MatchPayment[];
}

function nearbyCredits(credit: MatchCredit): Credit[] {
  const at = new Date(credit.observedAt).getTime();
  return (
    getDb()
      .prepare(
        `SELECT * FROM observed_credits WHERE amount_paise = ? AND id <> ? AND observed_at BETWEEN ? AND ?`
      )
      .all(
        credit.amountPaise,
        credit.id,
        new Date(at - LATE_WINDOW_MS).toISOString(),
        new Date(at + LATE_WINDOW_MS).toISOString()
      ) as CreditRow[]
  )
    .map(toCredit)
    .filter((other) => mayBeSameMoney(credit, other));
}

function setOutcome(id: string, outcome: CreditOutcome, paymentId: string | null = null): void {
  getDb()
    .prepare(`UPDATE observed_credits SET outcome = ?, matched_payment_id = ? WHERE id = ?`)
    .run(outcome, paymentId, id);
}

function findRepeat(input: CreditInput, utr: string | null): Credit | null {
  const row = getDb()
    .prepare(
      `SELECT * FROM observed_credits
       WHERE (external_id IS NOT NULL AND external_id = ?)
          OR (utr IS NOT NULL AND utr = ?)
       LIMIT 1`
    )
    .get(input.externalId ?? null, utr) as CreditRow | undefined;
  return row ? toCredit(row) : null;
}

/** Links a credit to a payment inside the confirm transaction. */
export function claimCredit(creditId: string, paymentId: string, amountPaise: number): void {
  const row = getDb()
    .prepare(`SELECT amount_paise, matched_payment_id FROM observed_credits WHERE id = ?`)
    .get(creditId) as { amount_paise: number; matched_payment_id: string | null } | undefined;
  if (!row) throw new CreditError("That credit is already used or is for a different amount.");
  if (row.amount_paise !== amountPaise) {
    throw new CreditError("That credit is for a different amount.");
  }
  if (row.matched_payment_id && row.matched_payment_id !== paymentId) {
    throw new CreditError("That credit is already used. It paid for another sale.");
  }
  getDb()
    .prepare(`UPDATE observed_credits SET matched_payment_id = ?, outcome = 'confirmed' WHERE id = ?`)
    .run(paymentId, creditId);
}

/**
 * The single entry point for money seen in a bank account, whatever noticed it.
 *
 * Everything up to the confirm call is synchronous, so two alerts arriving together cannot
 * both claim the same payment.
 */
export async function recordCredit(
  input: CreditInput
): Promise<{ credit: Credit; repeated: boolean }> {
  const utr = input.utr?.replace(/\s+/g, "").toUpperCase() || null;
  const repeat = findRepeat(input, utr);
  if (repeat) {
    if (input.source === "manual" && utr) {
      throw new CreditError(`Bank reference ${utr} was already logged.`);
    }
    return { credit: repeat, repeated: true };
  }

  const now = new Date();
  const seen = input.observedAt ? new Date(input.observedAt) : now;
  const observedAt = (seen > now ? now : seen).toISOString();
  const id = `oc_${nanoid(10)}`;
  getDb()
    .prepare(
      `INSERT INTO observed_credits
         (id, amount_paise, observed_at, utr, source, payer, note, external_id, pay_code, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      input.amountPaise,
      observedAt,
      utr,
      input.source,
      input.payer ?? null,
      input.note ?? null,
      input.externalId ?? null,
      input.payCode ?? null,
      now.toISOString()
    );

  await settle(getCredit(id)!, input.trusted);
  return { credit: getCredit(id)!, repeated: false };
}

/**
 * Another alert that this credit might repeat, so using it could count the same money twice:
 * one already linked to a payment, or one that came in before this payment existed.
 */
function repeatsEarlierMoney(nearby: Credit[], payment: MatchPayment): boolean {
  return nearby.some((c) => c.paymentId || c.observedAt < payment.createdAt);
}

async function settle(credit: Credit, trusted: boolean): Promise<void> {
  const pool = unlinkedPayments(credit.amountPaise);
  const claimants = findClaimants(credit, pool);
  const nearby = nearbyCredits(credit);
  if (nearby.some((c) => c.paymentId) && !claimants.some(isOpen)) {
    return setOutcome(credit.id, "duplicate");
  }
  if (!trusted) return;

  const amount = formatInr(credit.amountPaise);
  const askMerchant = (kind: "credit_review" | "credit_late", title: string, body: string, paymentId?: string) => {
    setOutcome(credit.id, "review");
    if (nearby.some((c) => c.outcome === "review")) return;
    pushAlert({ kind, severity: "warning", title, body, paymentId });
  };

  if (credit.payCode && claimants.length === 0) {
    const waiting = pool.filter(isOpen);
    if (!waiting.length) return;
    return askMerchant(
      "credit_review",
      `${amount} received, but the note does not match`,
      "The bank message names a different payment, so nothing was confirmed. Use Mark as paid only if you can see the money.",
      waiting.length === 1 ? waiting[0]!.id : undefined
    );
  }

  if (claimants.length > 1) {
    return askMerchant(
      "credit_review",
      `${amount} received, but ${claimants.length} payments match`,
      "Nothing was confirmed. Ask the customer for the UPI reference, then confirm the right one by hand."
    );
  }

  const [only] = claimants;
  if (!only) return;

  if (repeatsEarlierMoney(nearby, only)) {
    if (!isOpen(only)) return setOutcome(credit.id, "duplicate");
    return askMerchant(
      "credit_review",
      `Check a ${amount} credit`,
      "It could be a second alert for money that was already counted. Check your bank app, then confirm by hand."
    );
  }

  // The merchant confirmed by hand before the alert came in.
  if (only.status === "SUCCESS") return setOutcome(credit.id, "confirmed", only.id);

  if (!isOpen(only)) {
    return askMerchant(
      "credit_late",
      `${amount} arrived after the payment closed`,
      `The payment is ${only.status.toLowerCase()}. If the money is in your bank app, use Mark as paid on the Payments page.`,
      only.id
    );
  }

  const payment = soleOpenClaimant(credit, claimants);
  if (!payment || !getAutoConfirmSettings().autoConfirm) return;

  await confirmPayment(payment.id, credit.id);
  pushAlert({
    kind: "auto_confirmed",
    severity: "info",
    title: `${amount} confirmed automatically`,
    body: credit.payer ? `Paid by ${credit.payer}.` : undefined,
    paymentId: payment.id,
  });
}

/** Confirms a payment, by hand or automatically. A credit is linked inside that same save. */
export async function confirmPayment(paymentId: string, creditId?: string): Promise<PaymentDto> {
  return merchantConfirm(paymentId, creditId ? { creditId } : {});
}

/** A person typed a credit in. A repeated bank reference is refused. */
export async function recordObservedCredit(input: {
  amountPaise: number;
  observedAt?: string;
  utr?: string | null;
  source?: string | null;
  note?: string | null;
}): Promise<Credit> {
  const { credit } = await recordCredit({
    amountPaise: input.amountPaise,
    observedAt: input.observedAt,
    utr: input.utr,
    note: input.note,
    source: input.source || "manual",
    trusted: false,
  });
  return credit;
}

export interface ConfirmAssist {
  paymentId: string;
  creditId: string | null;
  confidence: "high" | "medium" | "none";
  message: string;
  /** Open payments for this same amount, including this one. */
  sameAmountCount: number;
  recommendConfirm: boolean;
}

function assistFor(payment: PaymentDto, credits: Credit[], sameAmountCount: number): ConfirmAssist {
  const result = (
    confidence: ConfirmAssist["confidence"],
    message: string,
    credit?: Credit
  ): ConfirmAssist => ({
    paymentId: payment.id,
    creditId: credit?.id ?? null,
    confidence,
    message,
    sameAmountCount,
    recommendConfirm: confidence === "high",
  });

  const possible = credits.filter((c) => findClaimants(c, [payment]).length > 0);
  if (possible.length === 0) return result("none", "No matching credit seen yet. Check your bank app.");

  const amount = formatInr(payment.amountPaise);
  const others = unlinkedPayments(payment.amountPaise);
  const clear = possible.find(
    (c) => c.outcome === "recorded" && soleOpenClaimant(c, findClaimants(c, others))?.id === payment.id
  );
  if (clear && !repeatsEarlierMoney(nearbyCredits(clear), payment)) {
    const details = [clear.payer && `from ${clear.payer}`, clear.utr && `ref ${clear.utr}`].filter(Boolean);
    return result("high", [`${amount} received`, ...details].join(" · "), clear);
  }

  const credit = possible[0]!;
  return result(
    "medium",
    findClaimants(credit, others).length > 1
      ? `${amount} received, but another payment has the same amount. Check the UPI reference first.`
      : `${amount} received, but it may repeat an earlier alert. Check your bank app first.`,
    credit
  );
}

export function getPendingWithAssists(): { payments: Array<{ payment: PaymentDto; assist: ConfirmAssist }> } {
  const pending = listPendingConfirms();
  const unused = (
    getDb()
      .prepare(
        `SELECT * FROM observed_credits
         WHERE matched_payment_id IS NULL AND outcome <> 'duplicate' AND observed_at >= ?
         ORDER BY observed_at ASC`
      )
      .all(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()) as CreditRow[]
  ).map(toCredit);

  return {
    payments: pending.map((payment) => ({
      payment,
      assist: assistFor(
        payment,
        unused.filter((c) => c.amountPaise === payment.amountPaise),
        pending.filter((p) => p.amountPaise === payment.amountPaise).length
      ),
    })),
  };
}
