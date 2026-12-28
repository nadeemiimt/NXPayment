import { nanoid } from "nanoid";
import { getDb } from "../db/schema.js";
import type { ObservedCredit } from "../lib/confirm-scorer.js";

interface CreditRow {
  id: string;
  amount_paise: number;
  observed_at: string;
  utr: string | null;
  source: string | null;
  note: string | null;
  matched_payment_id: string | null;
}

/** The bank credit cannot be used for this payment. */
export class CreditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CreditError";
  }
}

const toCredit = (r: CreditRow): ObservedCredit & { id: string } => ({
  id: r.id,
  amountPaise: r.amount_paise,
  observedAt: r.observed_at,
  utr: r.utr,
  source: r.source,
  note: r.note,
});

const get = (id: string) =>
  getDb().prepare("SELECT * FROM observed_credits WHERE id = ?").get(id) as CreditRow | undefined;

export function recordObservedCredit(input: {
  amountPaise: number;
  observedAt?: string;
  utr?: string | null;
  source?: string | null;
  note?: string | null;
}): ObservedCredit & { id: string } {
  const at = input.observedAt ? new Date(input.observedAt) : new Date();
  if (Number.isNaN(at.getTime())) throw new CreditError("That date is not valid.");
  const utr = input.utr?.trim().toUpperCase() || null;
  if (utr && getDb().prepare("SELECT 1 FROM observed_credits WHERE UPPER(utr) = ?").get(utr)) {
    throw new CreditError(`Bank reference ${utr} was already logged.`);
  }
  const id = `oc_${nanoid(10)}`;
  getDb()
    .prepare(
      `INSERT INTO observed_credits (id, amount_paise, observed_at, utr, source, note, matched_payment_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`
    )
    .run(
      id,
      input.amountPaise,
      at.toISOString(),
      utr,
      input.source ?? "manual",
      input.note ?? null,
      new Date().toISOString()
    );
  return toCredit(get(id)!);
}

export function listUnmatchedCredits(limit = 100): ObservedCredit[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM observed_credits WHERE matched_payment_id IS NULL
       ORDER BY observed_at DESC LIMIT ?`
    )
    .all(limit) as CreditRow[];
  return rows.map(toCredit);
}

/** Tie one bank credit to one payment. Runs inside the confirm transaction. */
export function claimCredit(creditId: string, paymentId: string, amountPaise: number): void {
  const credit = get(creditId);
  if (!credit) throw new CreditError("That bank credit was not found.");
  if (credit.matched_payment_id && credit.matched_payment_id !== paymentId) {
    throw new CreditError("That bank credit already paid for another sale.");
  }
  if (credit.amount_paise !== amountPaise) {
    throw new CreditError("That bank credit is for a different amount.");
  }
  getDb()
    .prepare("UPDATE observed_credits SET matched_payment_id = ? WHERE id = ?")
    .run(paymentId, creditId);
}
