/** Match bank credits the merchant has seen to open UPI payments. */

export interface ObservedCredit {
  id?: string;
  amountPaise: number;
  observedAt: string;
  utr?: string | null;
  source?: string | null;
  note?: string | null;
}

export interface OpenPaymentCandidate {
  id: string;
  amountPaise: number;
  createdAt: string;
  expiresAt: string;
  sameAmountCount: number;
}

export type MatchConfidence = "high" | "medium" | "low" | "none";

export interface ConfirmMatch {
  paymentId: string;
  creditId: string | null;
  score: number;
  confidence: MatchConfidence;
  reasons: string[];
  sameAmountCollision: boolean;
  sameAmountCount: number;
  recommendConfirm: boolean;
}

export function confidenceFromScore(score: number): MatchConfidence {
  if (score >= 80) return "high";
  if (score >= 55) return "medium";
  if (score >= 30) return "low";
  return "none";
}

/** Bank clocks and the shop computer may differ a little. */
const CLOCK_SKEW_MS = 60_000;

/**
 * The QR fixes the amount, so a different amount is a different payment, and money seen
 * before the QR existed cannot be for it. Both rule a credit out completely.
 */
export function scoreCreditAgainstPayment(
  credit: ObservedCredit,
  payment: OpenPaymentCandidate
): ConfirmMatch {
  const reasons: string[] = [];
  const afterMs = Date.parse(credit.observedAt) - Date.parse(payment.createdAt);
  const collision = payment.sameAmountCount > 1;
  let score = 0;

  if (credit.amountPaise !== payment.amountPaise) reasons.push("amount_mismatch");
  if (!(afterMs >= -CLOCK_SKEW_MS)) reasons.push("before_payment");
  const possible = reasons.length === 0;

  if (possible) {
    score = 55;
    reasons.push("exact_amount");
    if (afterMs <= 5 * 60_000) {
      score += 30;
      reasons.push("within_5m");
    } else if (afterMs <= 30 * 60_000) {
      score += 18;
      reasons.push("within_30m");
    } else {
      score -= 15;
      reasons.push("outside_window");
    }
    if (credit.utr && credit.utr.trim().length >= 8) {
      score += 10;
      reasons.push("utr_present");
    }
    if (collision) {
      score -= 40;
      reasons.push("same_amount_collision");
    }
  }

  const confidence = confidenceFromScore(score);
  return {
    paymentId: payment.id,
    creditId: possible ? (credit.id ?? null) : null,
    score,
    confidence,
    reasons,
    sameAmountCollision: collision,
    sameAmountCount: payment.sameAmountCount,
    recommendConfirm: possible && !collision && (confidence === "high" || confidence === "medium"),
  };
}

/** Best possible credit per open payment, or an empty result when none can fit. */
export function buildConfirmAssists(
  payments: OpenPaymentCandidate[],
  credits: ObservedCredit[]
): ConfirmMatch[] {
  return payments.map((payment) => {
    let best: ConfirmMatch | null = null;
    for (const credit of credits) {
      const m = scoreCreditAgainstPayment(credit, payment);
      if (m.score > 0 && (!best || m.score > best.score)) best = m;
    }
    if (best) return best;
    const collision = payment.sameAmountCount > 1;
    return {
      paymentId: payment.id,
      creditId: null,
      score: 0,
      confidence: "none",
      reasons: collision ? ["no_credit_observed", "same_amount_collision"] : ["no_credit_observed"],
      sameAmountCollision: collision,
      sameAmountCount: payment.sameAmountCount,
      recommendConfirm: false,
    };
  });
}
