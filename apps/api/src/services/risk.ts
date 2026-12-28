import { formatInr } from "@nxpayment/shared";
import { getDb } from "../db/schema.js";
import { pushAlert } from "./alerts.js";

export interface RiskSignals {
  /** Payments started in the last five minutes, including this one. */
  recentPayments: number;
  /** Other open payments for the same amount. */
  sameAmountOpen: number;
  /** Payments rejected in the last five minutes. */
  recentRejected: number;
  largeAmount: boolean;
}

export const HIGH_RISK_SCORE = 60;
const LARGE_AMOUNT_PAISE = 50_000_00;
const WINDOW_MS = 5 * 60 * 1000;

/** 0 to 100. It never blocks a payment; it only asks the merchant to look twice. */
export function computeRiskScore(s: RiskSignals): number {
  let score = 0;
  if (s.recentPayments >= 5) score += 35;
  else if (s.recentPayments >= 3) score += 20;
  else if (s.recentPayments >= 2) score += 10;

  if (s.sameAmountOpen >= 2) score += 40;
  else if (s.sameAmountOpen === 1) score += 15;

  if (s.recentRejected >= 3) score += 20;
  else if (s.recentRejected >= 1) score += 8;

  if (s.largeAmount) score += 12;
  return Math.min(100, score);
}

export function scoreNewPayment(paymentId: string, amountPaise: number): void {
  const db = getDb();
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const count = (sql: string, ...params: unknown[]) =>
    (db.prepare(`SELECT COUNT(*) AS c FROM payments WHERE method = 'upi' AND ${sql}`).get(...params) as {
      c: number;
    }).c;

  const signals: RiskSignals = {
    recentPayments: count(`created_at >= ?`, since),
    sameAmountOpen: count(
      `id <> ? AND amount_paise = ? AND status IN ('INITIATED','ACTIVE','PROCESSING')`,
      paymentId,
      amountPaise
    ),
    recentRejected: count(`status = 'FAILED' AND created_at >= ?`, since),
    largeAmount: amountPaise >= LARGE_AMOUNT_PAISE,
  };
  const score = computeRiskScore(signals);
  db.prepare(`UPDATE payments SET risk_score = ?, risk_signals = ? WHERE id = ?`).run(
    score,
    JSON.stringify(signals),
    paymentId
  );
  if (score >= HIGH_RISK_SCORE) {
    pushAlert({
      kind: "high_risk",
      severity: "warning",
      title: `Check this ${formatInr(amountPaise)} payment carefully`,
      body: "There are several payments or matching amounts in a short time. Confirm only after you see the money.",
      paymentId,
    });
  }
}
