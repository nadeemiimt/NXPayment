import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getDb, resetDbForTests } from "../src/db/schema.js";
import { createInventoryItem } from "../src/services/inventory.js";
import { getActiveShop } from "../src/services/shops.js";

export function freshDb(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nxp-"));
  resetDbForTests(path.join(dir, "shop.sqlite"));
  return dir;
}

let price = 5000;
/** Every item gets its own price, so sales in different tests never look like the same amount. */
export function item(over: Partial<Parameters<typeof createInventoryItem>[0]> = {}) {
  price += 100;
  return createInventoryItem({
    shopId: getActiveShop()!.id,
    name: "Soap",
    qty: 10,
    unitPricePaise: price,
    bulkQty: 10,
    bulkCostPaise: 30_000,
    ...over,
  });
}

/** Run a payment's clock out. */
export function timeOut(paymentId: string) {
  getDb()
    .prepare("UPDATE payments SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?")
    .run(paymentId);
}
