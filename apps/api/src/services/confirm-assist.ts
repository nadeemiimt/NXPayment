import { buildConfirmAssists, type ConfirmMatch } from "../lib/confirm-scorer.js";
import { listUnmatchedCredits } from "./credits.js";
import { listPendingConfirms } from "./payments.js";

export interface PendingAssistDto {
  payment: ReturnType<typeof listPendingConfirms>[number];
  assist: ConfirmMatch;
}

export function getPendingWithAssists(): { payments: PendingAssistDto[] } {
  const pending = listPendingConfirms();
  const key = (p: { amountPaise: number; receivingVpa: string }) => `${p.receivingVpa}:${p.amountPaise}`;
  const counts = new Map<string, number>();
  for (const p of pending) counts.set(key(p), (counts.get(key(p)) ?? 0) + 1);

  const assists = buildConfirmAssists(
    pending.map((p) => ({
      id: p.id,
      amountPaise: p.amountPaise,
      createdAt: p.createdAt,
      expiresAt: p.expiresAt,
      sameAmountCount: counts.get(key(p)) ?? 1,
    })),
    listUnmatchedCredits()
  );
  return { payments: pending.map((payment, i) => ({ payment, assist: assists[i]! })) };
}
