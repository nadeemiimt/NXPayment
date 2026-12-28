import { nanoid } from "nanoid";
import {
  IN_PROGRESS_STATUSES,
  formatInr,
  type PaymentDto,
  type PaymentStatus,
  type TallyReport,
} from "@nxpayment/shared";
import { config } from "../config.js";
import { getDb } from "../db/schema.js";
import { computeGst } from "../lib/money-gst.js";
import { ProviderNotConfiguredError } from "../rails/registry.js";
import { pushAlert } from "./alerts.js";
import { getAutoConfirmSettings } from "./auto-confirm-settings.js";
import { getGstSettings } from "./gst-settings.js";
import { resolveReceivingVpa } from "./merchant.js";
import { pickCheckoutProvider } from "./providers.js";
import { scoreNewPayment } from "./risk.js";
import { dispatchTerminalWebhook } from "./webhooks.js";

interface PaymentRow {
  id: string;
  merchant_order_id: string | null;
  amount_paise: number;
  currency: string;
  status: PaymentStatus;
  note: string | null;
  receiving_vpa: string;
  receiving_name: string;
  upi_uri: string;
  idempotency_key: string | null;
  confirm_duplicate: number;
  created_at: string;
  updated_at: string;
  expires_at: string;
  confirmed_at: string | null;
  failure_reason: string | null;
  shop_id?: string | null;
  taxable_paise?: number | null;
  cgst_paise?: number | null;
  sgst_paise?: number | null;
  igst_paise?: number | null;
  gst_rate_percent?: number | null;
  gst_split_mode?: string | null;
  gst_price_mode?: string | null;
  provider_id?: string | null;
  method?: PaymentDto["method"];
  risk_score?: number;
}

function toDto(row: PaymentRow): PaymentDto {
  return {
    id: row.id,
    merchantOrderId: row.merchant_order_id,
    amountPaise: row.amount_paise,
    currency: "INR",
    status: row.status,
    note: row.note,
    upiUri: row.upi_uri,
    receivingVpa: row.receiving_vpa,
    receivingName: row.receiving_name,
    idempotencyKey: row.idempotency_key,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    expiresAt: row.expires_at,
    confirmedAt: row.confirmed_at,
    providerId: row.provider_id ?? "upi_direct",
    method: row.method ?? "upi",
    riskScore: row.risk_score ?? 0,
  };
}

function audit(paymentId: string | null, action: string, detail?: string) {
  getDb()
    .prepare(
      `INSERT INTO audit_log (payment_id, action, detail, created_at) VALUES (?, ?, ?, ?)`
    )
    .run(paymentId, action, detail ?? null, new Date().toISOString());
}

export class SameAmountInProgressError extends Error {
  readonly code: string = "same_amount_in_progress";
  constructor(
    public readonly existing: PaymentDto[],
    message = "A payment with this amount is already in progress. Confirm to start another."
  ) {
    super(message);
    this.name = "SameAmountInProgressError";
  }
}

/** "One payment at a time" is on and another customer is still paying. */
export class PaymentInProgressError extends SameAmountInProgressError {
  override readonly code = "payment_in_progress";
  constructor(existing: PaymentDto[]) {
    super(existing, "Another payment is still open. Finish it first, or start this one anyway.");
    this.name = "PaymentInProgressError";
  }
}

export function findInProgressSameAmount(amountPaise: number): PaymentDto[] {
  const placeholders = IN_PROGRESS_STATUSES.map(() => "?").join(",");
  const rows = getDb()
    .prepare(
      `SELECT * FROM payments WHERE amount_paise = ? AND status IN (${placeholders})
       ORDER BY created_at DESC`
    )
    .all(amountPaise, ...IN_PROGRESS_STATUSES) as PaymentRow[];
  return rows.map(toDto);
}

export async function createPayment(input: {
  amountPaise: number;
  merchantOrderId?: string;
  note?: string;
  idempotencyKey?: string;
  confirmDuplicate?: boolean;
  shopId?: string | null;
  /** Optional override — normally selected via provider registry. */
  providerId?: string | null;
}): Promise<PaymentDto> {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error("amountPaise must be a positive integer");
  }

  if (input.idempotencyKey) {
    const existing = getDb()
      .prepare("SELECT * FROM payments WHERE idempotency_key = ?")
      .get(input.idempotencyKey) as PaymentRow | undefined;
    if (existing) return toDto(existing);
  }

  const conflicts = findInProgressSameAmount(input.amountPaise);
  if (conflicts.length > 0 && !input.confirmDuplicate) {
    throw new SameAmountInProgressError(conflicts);
  }
  if (!input.confirmDuplicate && getAutoConfirmSettings().onePaymentAtATime) {
    const open = listPendingConfirms();
    if (open.length > 0) throw new PaymentInProgressError(open);
  }

  const receiving = resolveReceivingVpa(input.shopId);
  const id = nanoid(16);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + config.paymentTtlMs);

  const { provider: chosen } = await pickCheckoutProvider();
  const checkout = await chosen.createPayment({
    id,
    amountPaise: input.amountPaise,
    note: input.note,
    receivingVpa: receiving.vpa,
    receivingName: receiving.name,
  });

  if (checkout.notConfigured || !checkout.upiUri) {
    throw new ProviderNotConfiguredError(
      chosen.id,
      checkout.message ?? `${chosen.id} is not configured`
    );
  }

  getDb()
    .prepare(
      `INSERT INTO payments (
        id, merchant_order_id, amount_paise, currency, status, note,
        receiving_vpa, receiving_name, upi_uri, idempotency_key, confirm_duplicate,
        created_at, updated_at, expires_at, confirmed_at, failure_reason, shop_id,
        provider_id
      ) VALUES (
        @id, @merchant_order_id, @amount_paise, 'INR', 'ACTIVE', @note,
        @receiving_vpa, @receiving_name, @upi_uri, @idempotency_key, @confirm_duplicate,
        @created_at, @updated_at, @expires_at, NULL, NULL, @shop_id,
        @provider_id
      )`
    )
    .run({
      id,
      merchant_order_id: input.merchantOrderId ?? null,
      amount_paise: input.amountPaise,
      note: input.note ?? null,
      receiving_vpa: receiving.vpa,
      receiving_name: receiving.name,
      upi_uri: checkout.upiUri,
      idempotency_key: input.idempotencyKey ?? null,
      confirm_duplicate: input.confirmDuplicate ? 1 : 0,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
      shop_id: receiving.shopId,
      provider_id: checkout.provider ?? chosen.id,
    });

  audit(
    id,
    "created",
    `amount=${input.amountPaise};shop=${receiving.shopId ?? ""};provider=${chosen.id}`
  );
  scoreNewPayment(id, input.amountPaise);
  return getPayment(id)!;
}

function snapshotGstOnSettle(id: string, amountPaise: number) {
  const gst = getGstSettings();
  const breakdown = computeGst({
    amountPaise,
    ratePercent: gst.ratePercent,
    splitMode: gst.splitMode,
    priceMode: gst.priceMode,
  });
  getDb()
    .prepare(
      `UPDATE payments SET
        taxable_paise = ?, cgst_paise = ?, sgst_paise = ?, igst_paise = ?,
        gst_rate_percent = ?, gst_split_mode = ?, gst_price_mode = ?
       WHERE id = ?`
    )
    .run(
      breakdown.taxablePaise,
      breakdown.cgstPaise,
      breakdown.sgstPaise,
      breakdown.igstPaise,
      breakdown.ratePercent,
      breakdown.splitMode,
      breakdown.priceMode,
      id
    );
}

export function getPayment(id: string): PaymentDto | null {
  const row = getDb().prepare("SELECT * FROM payments WHERE id = ?").get(id) as
    | PaymentRow
    | undefined;
  return row ? toDto(row) : null;
}

export function listPayments(opts: {
  status?: PaymentStatus;
  limit?: number;
}): PaymentDto[] {
  const limit = opts.limit ?? 50;
  let rows: PaymentRow[];
  if (opts.status) {
    rows = getDb()
      .prepare(
        `SELECT * FROM payments WHERE status = ? ORDER BY created_at DESC LIMIT ?`
      )
      .all(opts.status, limit) as PaymentRow[];
  } else {
    rows = getDb()
      .prepare(`SELECT * FROM payments ORDER BY created_at DESC LIMIT ?`)
      .all(limit) as PaymentRow[];
  }
  return rows.map(toDto);
}

export function listPendingConfirms(): PaymentDto[] {
  return listPayments({ status: "ACTIVE", limit: 100 }).concat(
    listPayments({ status: "PROCESSING", limit: 100 })
  );
}

async function transition(
  id: string,
  from: PaymentStatus[],
  to: PaymentStatus,
  extra?: { failureReason?: string; confirmedAt?: string }
): Promise<PaymentDto> {
  const row = getDb().prepare("SELECT * FROM payments WHERE id = ?").get(id) as
    | PaymentRow
    | undefined;
  if (!row) throw new Error("Payment not found");
  if (!from.includes(row.status)) {
    throw new Error(`Cannot transition ${row.status} → ${to}`);
  }
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `UPDATE payments SET status = ?, updated_at = ?, failure_reason = COALESCE(?, failure_reason),
        confirmed_at = COALESCE(?, confirmed_at) WHERE id = ?`
    )
    .run(to, now, extra?.failureReason ?? null, extra?.confirmedAt ?? null, id);

  audit(id, `status:${to}`, extra?.failureReason);
  const updated = getPayment(id)!;

  if (["SUCCESS", "FAILED", "EXPIRED", "CANCELLED"].includes(to)) {
    await dispatchTerminalWebhook(updated as unknown as Record<string, unknown>, `payment.${to.toLowerCase()}`);
  }
  return updated;
}

export async function merchantConfirm(id: string): Promise<PaymentDto> {
  const current = getPayment(id);
  if (!current) throw new Error("Payment not found");
  if (current.status !== "ACTIVE" && current.status !== "PROCESSING") {
    throw new Error(`Cannot confirm payment in status ${current.status}`);
  }
  // Move through PROCESSING briefly for state-machine honesty
  if (current.status === "ACTIVE") {
    getDb()
      .prepare(`UPDATE payments SET status = 'PROCESSING', updated_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), id);
    audit(id, "status:PROCESSING", "merchant confirm started");
  }
  // Immutable tax snapshot at settle
  snapshotGstOnSettle(id, current.amountPaise);
  return transition(id, ["ACTIVE", "PROCESSING"], "SUCCESS", {
    confirmedAt: new Date().toISOString(),
  });
}

export async function merchantReject(
  id: string,
  reason?: string
): Promise<PaymentDto> {
  return transition(id, ["ACTIVE", "PROCESSING"], "FAILED", {
    failureReason: reason ?? "Rejected by merchant",
  });
}

export async function cancelPayment(id: string): Promise<PaymentDto> {
  return transition(id, ["INITIATED", "ACTIVE"], "CANCELLED", {
    failureReason: "Cancelled",
  });
}

export function expireDuePayments(): number {
  const now = new Date().toISOString();
  const due = getDb()
    .prepare(
      `SELECT id FROM payments
       WHERE status IN ('INITIATED','ACTIVE','PROCESSING') AND expires_at <= ?`
    )
    .all(now) as { id: string }[];

  for (const { id } of due) {
    getDb()
      .prepare(
        `UPDATE payments SET status = 'EXPIRED', updated_at = ?, failure_reason = ?
         WHERE id = ? AND status IN ('INITIATED','ACTIVE','PROCESSING')`
      )
      .run(now, "Payment timed out", id);
    audit(id, "status:EXPIRED", "TTL");
    const payment = getPayment(id);
    if (payment) {
      pushAlert({
        kind: "payment_expired",
        severity: "info",
        title: `${formatInr(payment.amountPaise)} payment timed out`,
        body: "Nobody confirmed it in time. If the money did arrive, check your bank app.",
        paymentId: id,
      });
      void dispatchTerminalWebhook(
        payment as unknown as Record<string, unknown>,
        "payment.expired"
      );
    }
  }
  return due.length;
}

export function getTally(
  fromIso: string,
  toIso: string,
  shopId?: string | null
): TallyReport {
  const shopSql = shopId ? " AND shop_id = ?" : "";
  const params: unknown[] = [fromIso, toIso];
  if (shopId) params.push(shopId);
  const rows = getDb()
    .prepare(
      `SELECT status, COUNT(*) as cnt, COALESCE(SUM(CASE WHEN status = 'SUCCESS' THEN amount_paise ELSE 0 END), 0) as sales
       FROM payments
       WHERE created_at >= ? AND created_at <= ?${shopSql}
       GROUP BY status`
    )
    .all(...params) as { status: PaymentStatus; cnt: number; sales: number }[];

  const tally: TallyReport = {
    from: fromIso,
    to: toIso,
    successCount: 0,
    failedCount: 0,
    expiredCount: 0,
    cancelledCount: 0,
    paymentCount: 0,
    totalSalesPaise: 0,
  };

  for (const r of rows) {
    tally.paymentCount += r.cnt;
    if (r.status === "SUCCESS") {
      tally.successCount = r.cnt;
      tally.totalSalesPaise = r.sales;
    } else if (r.status === "FAILED") tally.failedCount = r.cnt;
    else if (r.status === "EXPIRED") tally.expiredCount = r.cnt;
    else if (r.status === "CANCELLED") tally.cancelledCount = r.cnt;
  }
  return tally;
}

/** Reconciliation extension stub. */
export async function reconciliationStub() {
  return {
    stub: true as const,
    message: "Bank reconciliation import not implemented in MVP",
  };
}
