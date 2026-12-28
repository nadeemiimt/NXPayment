import { nanoid } from "nanoid";
import type { PaymentDto } from "@nxpayment/shared";
import { getDb } from "../db/schema.js";
import { resolveReceivingVpa } from "./merchant.js";
import { getPayment, merchantConfirm } from "./payments.js";

export type TillMethod = "cash" | "card_counter";

/** Records money already taken at the counter, so it goes straight to paid. */
export async function recordTillSale(input: {
  amountPaise: number;
  method: TillMethod;
  note?: string;
  idempotencyKey?: string;
}): Promise<PaymentDto> {
  const db = getDb();
  if (input.idempotencyKey) {
    const existing = db.prepare(`SELECT id FROM payments WHERE idempotency_key = ?`).get(input.idempotencyKey) as
      | { id: string }
      | undefined;
    if (existing) return getPayment(existing.id)!;
  }

  const receiving = resolveReceivingVpa();
  const id = nanoid(16);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO payments (
       id, amount_paise, currency, status, note, receiving_vpa, receiving_name, upi_uri, idempotency_key,
       created_at, updated_at, expires_at, shop_id, provider_id, method
     ) VALUES (?, ?, 'INR', 'ACTIVE', ?, ?, ?, '', ?, ?, ?, ?, ?, 'till_desk', ?)`
  ).run(
    id,
    input.amountPaise,
    input.note ?? null,
    receiving.vpa,
    receiving.name,
    input.idempotencyKey ?? null,
    now,
    now,
    new Date(Date.now() + 60_000).toISOString(),
    receiving.shopId,
    input.method
  );
  return merchantConfirm(id);
}

export function listTillSales(limit = 20): PaymentDto[] {
  const rows = getDb()
    .prepare(
      `SELECT id FROM payments WHERE method <> 'upi' AND status = 'SUCCESS' ORDER BY created_at DESC LIMIT ?`
    )
    .all(limit) as { id: string }[];
  return rows.map((r) => getPayment(r.id)!);
}
