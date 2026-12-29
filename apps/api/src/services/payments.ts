import { customAlphabet, nanoid } from "nanoid";
import {
  formatInr,
  IN_PROGRESS_STATUSES,
  type PaymentDto,
  type PaymentStatus,
  type TallyReport,
} from "@nxpayment/shared";
import { PLACEHOLDER_VPA, config } from "../config.js";
import { getDb } from "../db/schema.js";
import { splitGross } from "../lib/money-gst.js";
import { getAutoConfirmSettings } from "./auto-confirm-settings.js";
import { pushAlert } from "./alerts.js";
import { scoreNewPayment } from "./risk.js";
import { ProviderNotConfiguredError } from "../rails/registry.js";
import { claimCredit } from "./credits.js";
import { getGstSettings } from "./gst-settings.js";
import { earnForPayment, refundPoints, retakePoints } from "./loyalty.js";
import { resolveReceivingVpa } from "./merchant.js";
import { pickCheckoutProvider } from "./providers.js";
import { restoreStock, retakeStock } from "./stock.js";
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
  created_at: string;
  updated_at: string;
  expires_at: string;
  confirmed_at: string | null;
  failure_reason: string | null;
  shop_id: string | null;
  provider_id: string | null;
  customer_id: string | null;
  points_redeemed: number;
  discount_paise: number;
  agent_key_id: string | null;
  method: "upi" | "cash" | "card_counter";
  cash_tendered_paise: number | null;
  change_paise: number | null;
  risk_score: number;
  pay_code: string | null;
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
    discountPaise: row.discount_paise,
    method: row.method,
    cashTenderedPaise: row.cash_tendered_paise,
    changePaise: row.change_paise,
    riskScore: row.risk_score,
    payCode: row.pay_code,
  };
}

function audit(paymentId: string | null, action: string, detail?: string) {
  getDb()
    .prepare(
      `INSERT INTO audit_log (payment_id, action, detail, created_at) VALUES (?, ?, ?, ?)`
    )
    .run(paymentId, action, detail ?? null, new Date().toISOString());
}

function getRow(id: string): PaymentRow | undefined {
  return getDb().prepare("SELECT * FROM payments WHERE id = ?").get(id) as PaymentRow | undefined;
}

export class SameAmountInProgressError extends Error {
  readonly code: string = "same_amount_in_progress";
  constructor(public readonly existing: PaymentDto[]) {
    super("A payment with the same amount is already in progress");
    this.name = "SameAmountInProgressError";
  }
}

/** Raised when Setup is set to one payment at a time and another is still open. */
export class PaymentInProgressError extends SameAmountInProgressError {
  override readonly code = "payment_in_progress";
  constructor(existing: PaymentDto[]) {
    super(existing);
    this.name = "PaymentInProgressError";
    this.message = "Another payment is in progress";
  }
}

const newPayCode = customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 8);

export class IdempotencyMismatchError extends Error {
  constructor() {
    super("This idempotency key was already used for a different amount");
    this.name = "IdempotencyMismatchError";
  }
}

export class UpiIdMissingError extends Error {
  constructor() {
    super("Add your own UPI ID in Setup before taking payments.");
    this.name = "UpiIdMissingError";
  }
}

export class PaymentStateError extends Error {
  constructor(
    message: string,
    public readonly status: PaymentStatus
  ) {
    super(message);
    this.name = "PaymentStateError";
  }
}

/** Open payments a merchant could mix up: same amount, same receiving UPI ID. */
export function findInProgressSameAmount(amountPaise: number, vpa: string): PaymentDto[] {
  const placeholders = IN_PROGRESS_STATUSES.map(() => "?").join(",");
  const rows = getDb()
    .prepare(
      `SELECT * FROM payments
       WHERE amount_paise = ? AND receiving_vpa = ? AND status IN (${placeholders}) AND expires_at > ?
         AND COALESCE(method, 'upi') = 'upi'
       ORDER BY created_at DESC`
    )
    .all(amountPaise, vpa, ...IN_PROGRESS_STATUSES, new Date().toISOString()) as PaymentRow[];
  return rows.map(toDto);
}

export interface NewPayment {
  amountPaise: number;
  merchantOrderId?: string;
  note?: string;
  idempotencyKey?: string;
  confirmDuplicate?: boolean;
  shopId?: string | null;
  agentKeyId?: string | null;
  customerId?: string | null;
  pointsRedeemed?: number;
  discountPaise?: number;
  /** Cash at the counter. Does not create a UPI QR. */
  method?: "upi" | "cash";
}

/**
 * Create a payment. `alongside` runs in the same transaction, so stock and points are
 * held only when the payment really exists, and the other way round.
 */
export async function createPayment(
  input: NewPayment,
  alongside?: (paymentId: string) => void
): Promise<PaymentDto> {
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error("amountPaise must be a positive integer");
  }

  const replay = findReplay(input);
  if (replay) return replay;

  const receiving = resolveReceivingVpa(input.shopId);
  if (receiving.vpa.toLowerCase() === PLACEHOLDER_VPA) throw new UpiIdMissingError();

  const id = nanoid(16);
  const cash = input.method === "cash";
  const payCode = `NX${newPayCode()}`;
  let upiUri = "";
  let providerId = "till_desk";
  if (!cash) {
    const railNote = input.note ? `${payCode} ${input.note}` : payCode;
    const { provider: chosen } = await pickCheckoutProvider();
    const checkout = await chosen.createPayment({
      id,
      amountPaise: input.amountPaise,
      note: railNote.slice(0, 80),
      receivingVpa: receiving.vpa,
      receivingName: receiving.name,
    });
    upiUri = checkout.upiUri ?? "";
    if (checkout.notConfigured || !upiUri) {
      throw new ProviderNotConfiguredError(
        chosen.id,
        checkout.message ?? `${chosen.id} is not configured`
      );
    }
    providerId = checkout.provider ?? chosen.id;
  }

  // Nothing below awaits, so two requests cannot both pass the checks.
  return getDb().transaction((): PaymentDto => {
    const again = findReplay(input);
    if (again) return again;
    if (!input.confirmDuplicate) {
      if (getAutoConfirmSettings().onePaymentAtATime && listPendingConfirms().length > 0) {
        throw new PaymentInProgressError(listPendingConfirms());
      }
      if (!cash) {
        const conflicts = findInProgressSameAmount(input.amountPaise, receiving.vpa);
        if (conflicts.length > 0) throw new SameAmountInProgressError(conflicts);
      }
    }
    const now = new Date();
    getDb()
      .prepare(
        `INSERT INTO payments (
          id, merchant_order_id, amount_paise, currency, status, note,
          receiving_vpa, receiving_name, upi_uri, idempotency_key, confirm_duplicate,
          created_at, updated_at, expires_at, shop_id, provider_id,
          customer_id, points_redeemed, discount_paise, agent_key_id, pay_code, method
        ) VALUES (
          @id, @merchant_order_id, @amount_paise, 'INR', 'ACTIVE', @note,
          @receiving_vpa, @receiving_name, @upi_uri, @idempotency_key, @confirm_duplicate,
          @created_at, @created_at, @expires_at, @shop_id, @provider_id,
          @customer_id, @points_redeemed, @discount_paise, @agent_key_id, @pay_code, @method
        )`
      )
      .run({
        id,
        merchant_order_id: input.merchantOrderId ?? null,
        amount_paise: input.amountPaise,
        note: input.note ?? null,
        receiving_vpa: receiving.vpa,
        receiving_name: receiving.name,
        upi_uri: upiUri,
        idempotency_key: input.idempotencyKey ?? null,
        confirm_duplicate: input.confirmDuplicate ? 1 : 0,
        created_at: now.toISOString(),
        expires_at: new Date(now.getTime() + config.paymentTtlMs).toISOString(),
        shop_id: receiving.shopId,
        provider_id: providerId,
        customer_id: input.customerId ?? null,
        points_redeemed: input.pointsRedeemed ?? 0,
        discount_paise: input.discountPaise ?? 0,
        agent_key_id: input.agentKeyId ?? null,
        pay_code: payCode,
        method: cash ? "cash" : "upi",
      });
    scoreNewPayment(id, input.amountPaise);
    alongside?.(id);
    audit(
      id,
      "created",
      `amount=${input.amountPaise};shop=${receiving.shopId ?? ""};provider=${providerId};method=${cash ? "cash" : "upi"}`
    );
    return getPayment(id)!;
  })();
}

function findReplay(input: NewPayment): PaymentDto | null {
  if (!input.idempotencyKey) return null;
  const row = getDb()
    .prepare("SELECT * FROM payments WHERE idempotency_key = ?")
    .get(input.idempotencyKey) as PaymentRow | undefined;
  if (!row) return null;
  if (
    row.amount_paise !== input.amountPaise ||
    (input.shopId && row.shop_id && row.shop_id !== input.shopId) ||
    (input.agentKeyId ?? null) !== (row.agent_key_id ?? null)
  ) {
    throw new IdempotencyMismatchError();
  }
  return toDto(row);
}

export function getPayment(id: string): PaymentDto | null {
  const row = getRow(id);
  return row ? toDto(row) : null;
}

/** What a buyer holding the payment link may see. */
export function toPublicPayment(p: PaymentDto): PaymentDto {
  return { ...p, merchantOrderId: null, idempotencyKey: null };
}

export function getAgentPayment(id: string, agentKeyId: string): PaymentDto | null {
  const row = getRow(id);
  return row && row.agent_key_id === agentKeyId ? toDto(row) : null;
}

export function listPayments(opts: { status?: PaymentStatus; limit?: number }): PaymentDto[] {
  const limit = Math.min(500, Math.max(1, Math.trunc(opts.limit ?? 50)));
  const rows = (
    opts.status
      ? getDb()
          .prepare(`SELECT * FROM payments WHERE status = ? ORDER BY created_at DESC LIMIT ?`)
          .all(opts.status, limit)
      : getDb().prepare(`SELECT * FROM payments ORDER BY created_at DESC LIMIT ?`).all(limit)
  ) as PaymentRow[];
  return rows.map(toDto);
}

export function listPendingConfirms(shopId?: string | null): PaymentDto[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM payments
       WHERE status IN ('ACTIVE','PROCESSING') AND (? IS NULL OR shop_id IS NULL OR shop_id = ?)
       ORDER BY created_at DESC LIMIT 200`
    )
    .all(shopId ?? null, shopId ?? null) as PaymentRow[];
  return rows.map(toDto);
}

function setStatus(id: string, to: PaymentStatus, reason: string | null, confirmedAt?: string) {
  getDb()
    .prepare(
      `UPDATE payments SET status = ?, updated_at = ?, failure_reason = ?, confirmed_at = ? WHERE id = ?`
    )
    .run(to, new Date().toISOString(), reason, confirmedAt ?? null, id);
  audit(id, `status:${to}`, reason ?? undefined);
}

/** Sent after the change is saved. A slow or broken receiver never holds up the counter. */
function announce(payment: PaymentDto) {
  void dispatchTerminalWebhook(
    payment as unknown as Record<string, unknown>,
    `payment.${payment.status.toLowerCase()}`
  ).catch(() => undefined);
}

function snapshotGst(id: string, amountPaise: number) {
  const gst = getGstSettings();
  const b = splitGross(amountPaise, gst.ratePercent, gst.splitMode);
  getDb()
    .prepare(
      `UPDATE payments SET
        taxable_paise = ?, cgst_paise = ?, sgst_paise = ?, igst_paise = ?,
        gst_rate_percent = ?, gst_split_mode = ?, gst_price_mode = ?
       WHERE id = ?`
    )
    .run(
      b.taxablePaise,
      b.cgstPaise,
      b.sgstPaise,
      b.igstPaise,
      b.ratePercent,
      b.splitMode,
      gst.priceMode,
      id
    );
}

const OPEN: PaymentStatus[] = ["INITIATED", "ACTIVE", "PROCESSING"];

/**
 * Record that the money arrived. Confirming twice is harmless.
 * `late` also accepts a payment that timed out or was rejected by mistake.
 */
export async function merchantConfirm(
  id: string,
  opts: { late?: boolean; creditId?: string } = {}
): Promise<PaymentDto> {
  const result = getDb().transaction((): { payment: PaymentDto; changed: boolean } => {
    const row = getRow(id);
    if (!row) throw new Error("Payment not found");
    if (row.status === "SUCCESS") return { payment: toDto(row), changed: false };

    if (!OPEN.includes(row.status)) {
      if (!opts.late) {
        throw new PaymentStateError(
          `This payment is ${row.status.toLowerCase()}. If the money did arrive, mark it as paid from Payments.`,
          row.status
        );
      }
      // The goods and points went back when it closed; the sale did happen, so take them again.
      retakeStock(id);
      retakePoints(id);
      audit(id, "late_confirm", `was ${row.status}`);
    }

    if (opts.creditId) claimCredit(opts.creditId, id, row.amount_paise);
    snapshotGst(id, row.amount_paise);
    setStatus(id, "SUCCESS", null, new Date().toISOString());
    earnForPayment(id);
    return { payment: getPayment(id)!, changed: true };
  })();

  if (result.changed) announce(result.payment);
  return result.payment;
}

/** Close an unpaid payment and give back the stock and points it held. */
function closeUnpaid(id: string, to: PaymentStatus, reason: string): PaymentDto {
  const payment = getDb().transaction((): PaymentDto => {
    const row = getRow(id);
    if (!row) throw new Error("Payment not found");
    if (!OPEN.includes(row.status)) {
      throw new PaymentStateError(`This payment is already ${row.status.toLowerCase()}.`, row.status);
    }
    setStatus(id, to, reason);
    restoreStock(id);
    refundPoints(id);
    return getPayment(id)!;
  })();
  announce(payment);
  if (to === "EXPIRED") {
    pushAlert({
      kind: "payment_expired",
      severity: "warning",
      title: `${formatInr(payment.amountPaise)} was not confirmed in time`,
      body: "If the money arrived after the QR closed, use Mark as paid on the Payments page.",
      paymentId: payment.id,
    });
  }
  return payment;
}

export class CashTenderError extends Error {
  readonly code = "cash_tender";
}

/**
 * Cash or card at the counter.
 * Choosing cash only marks the sale, so a bank credit cannot confirm it.
 * Cash is paid when the cashier enters what the customer gave.
 */
export async function settleInPerson(
  id: string,
  method: "cash" | "card_counter" | "upi",
  tenderedPaise?: number
): Promise<PaymentDto> {
  const row = getRow(id);
  if (!row) throw new Error("Payment not found");
  if (!OPEN.includes(row.status)) {
    throw new PaymentStateError(`This payment is already ${row.status.toLowerCase()}.`, row.status);
  }

  if (method === "upi") {
    getDb()
      .prepare(
        `UPDATE payments SET method = 'upi', cash_tendered_paise = NULL, change_paise = NULL, updated_at = ? WHERE id = ?`
      )
      .run(new Date().toISOString(), id);
    return getPayment(id)!;
  }

  if (method === "cash" && tenderedPaise == null) {
    getDb()
      .prepare(`UPDATE payments SET method = 'cash', updated_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), id);
    return getPayment(id)!;
  }

  if (method === "cash") {
    if (tenderedPaise == null || !Number.isInteger(tenderedPaise) || tenderedPaise < 0) {
      throw new CashTenderError("Enter the cash the customer gave.");
    }
    if (tenderedPaise < row.amount_paise) {
      throw new CashTenderError("The customer gave less than the bill.");
    }
    const changePaise = tenderedPaise - row.amount_paise;
    getDb()
      .prepare(
        `UPDATE payments SET method = 'cash', cash_tendered_paise = ?, change_paise = ?, updated_at = ? WHERE id = ?`
      )
      .run(tenderedPaise, changePaise, new Date().toISOString(), id);
    return merchantConfirm(id);
  }

  getDb().prepare(`UPDATE payments SET method = ?, updated_at = ? WHERE id = ?`).run(method, new Date().toISOString(), id);
  return merchantConfirm(id);
}

export async function merchantReject(id: string, reason?: string): Promise<PaymentDto> {
  return closeUnpaid(id, "FAILED", reason ?? "Rejected by merchant");
}

export async function cancelPayment(id: string): Promise<PaymentDto> {
  return closeUnpaid(id, "CANCELLED", "Cancelled");
}

export function expireDuePayments(): number {
  const due = getDb()
    .prepare(
      `SELECT id FROM payments
       WHERE status IN ('INITIATED','ACTIVE','PROCESSING') AND expires_at <= ?`
    )
    .all(new Date().toISOString()) as { id: string }[];
  for (const { id } of due) closeUnpaid(id, "EXPIRED", "Payment timed out");
  return due.length;
}

/** Sales count on the day the money was confirmed; unpaid ones on the day they were started. */
export const REPORT_DATE_SQL =
  "CASE WHEN status = 'SUCCESS' THEN COALESCE(confirmed_at, created_at) ELSE created_at END";

export function getTally(fromIso: string, toIso: string, shopId?: string | null): TallyReport {
  const shopSql = shopId ? " AND shop_id = ?" : "";
  const params: unknown[] = [fromIso, toIso];
  if (shopId) params.push(shopId);
  const rows = getDb()
    .prepare(
      `SELECT status, COUNT(*) as cnt, COALESCE(SUM(CASE WHEN status = 'SUCCESS' THEN amount_paise ELSE 0 END), 0) as sales
       FROM payments
       WHERE ${REPORT_DATE_SQL} >= ? AND ${REPORT_DATE_SQL} <= ?${shopSql}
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
    cashSalesPaise: 0,
    upiSalesPaise: 0,
    cardSalesPaise: 0,
    cashCount: 0,
    upiCount: 0,
    cardCount: 0,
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
  const byMethod = getDb()
    .prepare(
      `SELECT COALESCE(method, 'upi') as method, COUNT(*) as cnt,
              COALESCE(SUM(amount_paise), 0) as sales
       FROM payments
       WHERE status = 'SUCCESS' AND ${REPORT_DATE_SQL} >= ? AND ${REPORT_DATE_SQL} <= ?${shopSql}
       GROUP BY COALESCE(method, 'upi')`
    )
    .all(...params) as { method: string; cnt: number; sales: number }[];
  for (const r of byMethod) {
    if (r.method === "cash") {
      tally.cashCount = r.cnt;
      tally.cashSalesPaise = r.sales;
    } else if (r.method === "card_counter") {
      tally.cardCount = r.cnt;
      tally.cardSalesPaise = r.sales;
    } else {
      tally.upiCount += r.cnt;
      tally.upiSalesPaise += r.sales;
    }
  }
  return tally;
}
