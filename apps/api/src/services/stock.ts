import { getDb } from "../db/schema.js";
import { basePerDisplay, roundBase, type WeightUnit } from "../lib/weight.js";

/**
 * Stock is held when the QR is shown, so the same piece cannot be sold twice, and goes
 * back when the payment is rejected, cancelled or times out.
 */
interface LineRow {
  id: string;
  inventory_item_id: string | null;
  qty: number;
  weight_unit: string | null;
  stock_qty: number | null;
}

/** Sales made before v6 have no stock_qty; work it out from the line. */
const lineStock = (l: LineRow) =>
  l.stock_qty ?? roundBase(l.qty * (l.weight_unit ? basePerDisplay(l.weight_unit as WeightUnit) : 1));

function lines(paymentId: string, restored: boolean): LineRow[] {
  return getDb()
    .prepare(
      `SELECT id, inventory_item_id, qty, weight_unit, stock_qty FROM sale_lines
       WHERE payment_id = ? AND inventory_item_id IS NOT NULL
         AND stock_restored_at IS ${restored ? "NOT NULL" : "NULL"}`
    )
    .all(paymentId) as LineRow[];
}

function change(itemId: string, delta: number) {
  getDb()
    .prepare(
      `UPDATE inventory_items SET qty = ROUND(MAX(0, qty + ?), 3), updated_at = ? WHERE id = ?`
    )
    .run(delta, new Date().toISOString(), itemId);
}

export function restoreStock(paymentId: string) {
  const now = new Date().toISOString();
  for (const l of lines(paymentId, false)) {
    change(l.inventory_item_id!, lineStock(l));
    getDb().prepare("UPDATE sale_lines SET stock_restored_at = ? WHERE id = ?").run(now, l.id);
  }
}

/** The goods left the shop even if the count has since dropped, so this stops at zero. */
export function retakeStock(paymentId: string) {
  for (const l of lines(paymentId, true)) {
    change(l.inventory_item_id!, -lineStock(l));
    getDb().prepare("UPDATE sale_lines SET stock_restored_at = NULL WHERE id = ?").run(l.id);
  }
}
