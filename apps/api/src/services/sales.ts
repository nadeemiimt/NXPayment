import { nanoid } from "nanoid";
import type { PaymentDto } from "@nxpayment/shared";
import { getDb } from "../db/schema.js";
import { istDate } from "../lib/ist.js";
import { checkMargin, type MarginCheckResult } from "../lib/margin.js";
import { addTax } from "../lib/money-gst.js";
import {
  computeWeightSaleAmount,
  formatWeightLabel,
  toBaseQty,
  type WeightUnit,
} from "../lib/weight.js";
import { getGstSettings } from "./gst-settings.js";
import { deductStock, getInventoryItem, type InventoryItemDto } from "./inventory.js";
import { holdPoints, quoteRedeem } from "./loyalty.js";
import { createPayment } from "./payments.js";
import { getActiveShop, getShop } from "./shops.js";

export class MarginGuardError extends Error {
  constructor(public readonly margin: MarginCheckResult) {
    super(margin.message ?? "Margin guard blocked sale");
    this.name = "MarginGuardError";
  }
}

export interface SaleLineDto {
  id: string;
  paymentId: string;
  inventoryItemId: string | null;
  label: string;
  saleMode: "unit" | "weight";
  qty: number;
  weightUnit: WeightUnit | null;
  ratePaise: number;
  amountPaise: number;
  createdAt: string;
}

interface PlannedLine {
  item: InventoryItemDto;
  label: string;
  qty: number;
  stockQty: number;
  ratePaise: number;
  amountPaise: number;
  costPaise: number;
}

/** Price one line and refuse what must not be sold. `qty` is pieces, or weight in the item's unit. */
export function planLine(itemId: string, qty: number): PlannedLine {
  const item = getInventoryItem(itemId);
  if (!item) throw new Error("Item not found");
  if (item.unitPricePaise == null) throw new Error(`${item.name} has no sell price`);
  if (!Number.isFinite(qty) || qty <= 0) throw new Error("Quantity must be more than zero");
  if (item.expiryDate && item.expiryDate.slice(0, 10) < istDate()) {
    throw new Error(`${item.name} expired on ${item.expiryDate.slice(0, 10)} and cannot be sold`);
  }

  const ratePaise = item.unitPricePaise;
  const cost =
    item.bulkQty && item.bulkCostPaise != null
      ? Math.round((item.bulkCostPaise / item.bulkQty) * qty)
      : 0;

  if (item.saleMode === "weight") {
    const unit = item.weightUnit ?? "kg";
    const { amountPaise } = computeWeightSaleAmount({ weightDisplay: qty, pricePerDisplayPaise: ratePaise });
    return {
      item,
      qty,
      ratePaise,
      amountPaise,
      costPaise: cost,
      stockQty: toBaseQty(qty, unit),
      label: `${item.name} ${formatWeightLabel(qty, unit)} @ Rs ${(ratePaise / 100).toFixed(2)}/${unit}`,
    };
  }
  if (!Number.isInteger(qty)) throw new Error(`${item.name} is sold in whole pieces`);
  return {
    item,
    qty,
    ratePaise,
    amountPaise: qty * ratePaise,
    costPaise: cost,
    stockQty: qty,
    label: qty === 1 ? item.name : `${item.name} × ${qty}`,
  };
}

function marginFor(line: PlannedLine): MarginCheckResult {
  const shop = getShop(line.item.shopId) ?? getActiveShop();
  return checkMargin({
    sellPaise: line.amountPaise,
    costPaise: line.costPaise,
    minMarginPercent: shop?.minMarginPercent ?? 0,
    underMarginMode: shop?.underMarginMode ?? "warn",
  });
}

export interface SaleInput {
  lines: Array<{ itemId: string; qty: number }>;
  note?: string;
  confirmDuplicate?: boolean;
  acceptMarginWarning?: boolean;
  customerId?: string;
  pointsToRedeem?: number;
  idempotencyKey?: string;
  merchantOrderId?: string;
  agentKeyId?: string;
  method?: "upi" | "cash";
}

/** What the customer pays for these lines: GST added when shelf prices leave it out. */
export function totalForLines(lines: Array<{ amountPaise: number }>): number {
  const sum = lines.reduce((s, l) => s + l.amountPaise, 0);
  const gst = getGstSettings();
  return gst.priceMode === "exclusive" ? addTax(sum, gst.ratePercent, gst.splitMode) : sum;
}

/** Price a basket without holding stock, so the counter can show the bill before payment. */
export function quoteSale(lines: Array<{ itemId: string; qty: number }>) {
  if (lines.length === 0) throw new Error("Nothing to sell");
  const planned = lines.map((l) => planLine(l.itemId, l.qty));
  const shopId = planned[0]!.item.shopId;
  if (planned.some((l) => l.item.shopId !== shopId)) {
    throw new Error("All items must come from the same shop");
  }
  const subtotalPaise = planned.reduce((s, l) => s + l.amountPaise, 0);
  const totalPaise = totalForLines(planned);
  return {
    shopId,
    lines: planned.map((l) => ({
      itemId: l.item.id,
      name: l.item.name,
      qty: l.qty,
      saleMode: l.item.saleMode,
      weightUnit: l.item.saleMode === "weight" ? l.item.weightUnit : null,
      unitPricePaise: l.ratePaise,
      linePaise: l.amountPaise,
    })),
    subtotalPaise,
    gstAddedPaise: totalPaise - subtotalPaise,
    totalPaise,
  };
}

/** Create the payment for a basket, holding its stock and any redeemed points with it. */
export async function createSale(input: SaleInput) {
  if (input.lines.length === 0) throw new Error("Nothing to sell");
  const planned = input.lines.map((l) => planLine(l.itemId, l.qty));
  const shopId = planned[0]!.item.shopId;
  if (planned.some((l) => l.item.shopId !== shopId)) {
    throw new Error("All items must come from the same shop");
  }
  for (const line of planned) {
    const margin = marginFor(line);
    if (margin.action === "block" || (margin.action === "warn" && !input.acceptMarginWarning)) {
      throw new MarginGuardError(margin);
    }
  }

  const billPaise = totalForLines(planned);
  if (billPaise <= 0) throw new Error("Sale amount must be positive");
  const redeem = input.customerId
    ? quoteRedeem(input.customerId, billPaise, input.pointsToRedeem ?? 0)
    : { pointsRedeemed: 0, discountPaise: 0, payablePaise: billPaise };

  const payment = await createPayment(
    {
      amountPaise: redeem.payablePaise,
      note: input.note ?? planned.map((l) => l.label).join(", ").slice(0, 240),
      shopId,
      confirmDuplicate: input.confirmDuplicate,
      idempotencyKey: input.idempotencyKey,
      merchantOrderId: input.merchantOrderId,
      agentKeyId: input.agentKeyId,
      customerId: input.customerId,
      pointsRedeemed: redeem.pointsRedeemed,
      discountPaise: redeem.discountPaise,
      method: input.method === "cash" ? "cash" : "upi",
    },
    (paymentId) => {
      const now = new Date().toISOString();
      const insert = getDb().prepare(
        `INSERT INTO sale_lines (
          id, payment_id, inventory_item_id, label, sale_mode, qty, weight_unit,
          rate_paise, amount_paise, created_at, stock_qty
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const l of planned) {
        deductStock(l.item.id, l.stockQty);
        insert.run(
          `sl_${nanoid(10)}`,
          paymentId,
          l.item.id,
          l.label,
          l.item.saleMode,
          l.qty,
          l.item.saleMode === "weight" ? l.item.weightUnit : null,
          l.ratePaise,
          l.amountPaise,
          now,
          l.stockQty
        );
      }
      if (input.customerId && redeem.pointsRedeemed > 0) {
        holdPoints(input.customerId, paymentId, redeem.pointsRedeemed, redeem.discountPaise);
      }
    }
  );
  return { payment, billPaise, ...redeem, margin: marginFor(planned[0]!) };
}

export interface QuickSaleResult {
  payment: PaymentDto;
  line: SaleLineDto;
  item: InventoryItemDto | null;
  margin: MarginCheckResult;
  discountPaise: number;
  pointsRedeemed: number;
}

/** One-item sale from the inventory list. */
export async function quickSale(
  input: Omit<SaleInput, "lines"> & {
    inventoryItemId: string;
    qty?: number;
    weightDisplay?: number;
  }
): Promise<QuickSaleResult> {
  const { inventoryItemId, qty, weightDisplay, ...rest } = input;
  const item = getInventoryItem(inventoryItemId);
  if (!item) throw new Error("Item not found");
  if (item.saleMode === "weight" && weightDisplay == null) throw new Error("Enter the weight");
  const sale = await createSale({
    ...rest,
    lines: [
      { itemId: inventoryItemId, qty: item.saleMode === "weight" ? weightDisplay! : (qty ?? 1) },
    ],
  });
  return {
    payment: sale.payment,
    line: listSaleLines(sale.payment.id)[0]!,
    item: getInventoryItem(inventoryItemId),
    margin: sale.margin,
    discountPaise: sale.discountPaise,
    pointsRedeemed: sale.pointsRedeemed,
  };
}

export function listSaleLines(paymentId: string): SaleLineDto[] {
  const rows = getDb()
    .prepare(`SELECT * FROM sale_lines WHERE payment_id = ? ORDER BY rowid ASC`)
    .all(paymentId) as Array<{
    id: string;
    payment_id: string;
    inventory_item_id: string | null;
    label: string;
    sale_mode: string;
    qty: number;
    weight_unit: string | null;
    rate_paise: number;
    amount_paise: number;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    paymentId: r.payment_id,
    inventoryItemId: r.inventory_item_id,
    label: r.label,
    saleMode: r.sale_mode === "weight" ? "weight" : "unit",
    qty: r.qty,
    weightUnit: r.weight_unit as WeightUnit | null,
    ratePaise: r.rate_paise,
    amountPaise: r.amount_paise,
    createdAt: r.created_at,
  }));
}
