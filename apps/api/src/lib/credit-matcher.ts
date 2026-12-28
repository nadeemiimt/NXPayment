/** Which payments could a bank credit belong to? Used by auto-confirm and the Confirm screen alike. */

export interface MatchCredit {
  id: string;
  amountPaise: number;
  observedAt: string;
  utr: string | null;
  /** NX code copied from the UPI note, when the alert includes one. */
  payCode?: string | null;
}

export interface MatchPayment {
  id: string;
  amountPaise: number;
  status: string;
  createdAt: string;
  expiresAt: string;
  payCode?: string | null;
}

/** A customer can pay a QR after it closed, and alerts can be slow. */
export const LATE_WINDOW_MS = 15 * 60 * 1000;
/** Tolerance for clocks that disagree. It only ever makes a match less certain, never more. */
const CLOCK_SKEW_MS = 2 * 60 * 1000;

const ms = (iso: string) => new Date(iso).getTime();

/** Every payment the credit might be for. More than one means a person has to decide. */
export function findClaimants<P extends MatchPayment>(credit: MatchCredit, payments: P[]): P[] {
  const at = ms(credit.observedAt);
  return payments.filter(
    (p) =>
      p.amountPaise === credit.amountPaise &&
      (!credit.payCode || p.payCode === credit.payCode) &&
      ms(p.createdAt) <= at + CLOCK_SKEW_MS &&
      ms(p.expiresAt) + LATE_WINDOW_MS >= at
  );
}

export function isOpen(p: MatchPayment): boolean {
  return p.status === "ACTIVE" || p.status === "PROCESSING";
}

/** Safe to confirm without a person: one claimant, still open, and paid after it was created. */
export function soleOpenClaimant<P extends MatchPayment>(credit: MatchCredit, claimants: P[]): P | null {
  const [only] = claimants;
  if (claimants.length !== 1 || !only || !isOpen(only)) return null;
  return ms(only.createdAt) <= ms(credit.observedAt) ? only : null;
}

const isUpiRef = (utr: string | null) => !!utr && /^\d{12}$/.test(utr);

/**
 * One payment often produces several alerts (SMS, email, app). Two credits for the same
 * amount close together count as separate only when both carry their own bank reference.
 */
export function mayBeSameMoney(a: MatchCredit, b: MatchCredit): boolean {
  if (a.amountPaise !== b.amountPaise) return false;
  if (Math.abs(ms(a.observedAt) - ms(b.observedAt)) > LATE_WINDOW_MS) return false;
  return !(isUpiRef(a.utr) && isUpiRef(b.utr) && a.utr !== b.utr);
}
