import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import ExcelJS from "exceljs";
import { createSession, setCashierPin } from "../src/services/auth.js";
import { findInventoryByBarcode, listInventory } from "../src/services/inventory.js";
import { getActiveShop } from "../src/services/shops.js";
import { freshDb, item, testApp } from "./helpers.js";

async function xlsxBase64(rows: string[][]): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Items");
  for (const row of rows) sheet.addRow(row);
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  return buffer.toString("base64");
}

describe("inventory intake", () => {
  let call: Awaited<ReturnType<typeof testApp>>["call"];
  let close: () => Promise<void>;

  before(async () => {
    freshDb();
    const app = await testApp();
    call = app.call;
    close = () => app.app.close();
  });

  after(async () => {
    await close();
  });

  it("finds an item by barcode and by an older SKU", async () => {
    const shopId = getActiveShop()!.id;
    const created = item({ name: "Atta 1kg", barcode: "8901234567890", sku: "ATTA-1" });
    const byBarcode = await call("GET", `/api/merchant/inventory/lookup?barcode=8901234567890`);
    assert.equal(byBarcode.status, 200);
    assert.equal(byBarcode.body.item.id, created.id);

    const skuOnly = item({ name: "Old soap", sku: "SOAP-OLD" });
    assert.equal(findInventoryByBarcode(shopId, "SOAP-OLD")?.id, skuOnly.id);

    const missing = await call("GET", `/api/merchant/inventory/lookup?barcode=000111`);
    assert.equal(missing.status, 200);
    assert.equal(missing.body.item, null);
  });

  it("refuses a second item with the same barcode", async () => {
    item({ name: "First", barcode: "DUP-1" });
    const again = await call("POST", "/api/merchant/inventory", {
      shopId: getActiveShop()!.id,
      name: "Second",
      barcode: "DUP-1",
      unitPricePaise: 100,
      bulkQty: 1,
      bulkCostPaise: 50,
    });
    assert.equal(again.status, 400);
    assert.match(again.body.message, /already/);
  });

  it("previews an Excel file, rejects a bad row, and saves the good ones", async () => {
    const shopId = getActiveShop()!.id;
    item({ name: "Rice 1kg", barcode: "RICE-1", qty: 4, unitPricePaise: 8000, bulkCostPaise: 5000 });

    const contentBase64 = await xlsxBase64([
      ["name", "barcode", "price", "cost", "stock", "unit"],
      ["Rice 1kg", "RICE-1", "85", "50", "10", "piece"],
      ["Toor dal", "DAL-1", "140", "90", "6", "kg"],
      ["No barcode", "", "10", "5", "1", "piece"],
    ]);

    const preview = await call("POST", "/api/merchant/inventory/import/preview", {
      filename: "stock.xlsx",
      contentBase64,
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.body.addCount, 1);
    assert.equal(preview.body.updateCount, 1);
    assert.equal(preview.body.errorCount, 1);
    assert.match(preview.body.rows[2].error, /Barcode is required/);

    const before = listInventory(shopId).total;
    const saved = await call("POST", "/api/merchant/inventory/import", {
      filename: "stock.xlsx",
      contentBase64,
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.added, 1);
    assert.equal(saved.body.updated, 1);
    assert.equal(saved.body.skipped, 1);
    assert.equal(listInventory(shopId).total, before + 1);

    const rice = findInventoryByBarcode(shopId, "RICE-1")!;
    assert.equal(rice.qty, 10);
    assert.equal(rice.unitPricePaise, 8500);
    const dal = findInventoryByBarcode(shopId, "DAL-1")!;
    assert.equal(dal.name, "Toor dal");
    assert.equal(dal.saleMode, "weight");
    assert.equal(dal.weightUnit, "kg");
    assert.equal(dal.qtyDisplay, 6);
  });

  it("reads a CSV the same way", async () => {
    const csv = "name,barcode,price,stock\nSalt,SALT-1,20,12\n,MISSING,1,1\n";
    const preview = await call("POST", "/api/merchant/inventory/import/preview", {
      filename: "stock.csv",
      contentBase64: Buffer.from(csv).toString("base64"),
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.body.addCount, 1);
    assert.equal(preview.body.errorCount, 1);
    assert.match(preview.body.rows[1].error, /Name is required/);
  });

  it("lets a cashier look up a barcode but not import", async () => {
    setCashierPin("482913");
    const token = createSession("cashier", "phone").token;
    item({ name: "Cashier soap", barcode: "CASH-1" });
    const lookup = await call(
      "GET",
      "/api/merchant/inventory/lookup?barcode=CASH-1",
      undefined,
      { headers: { authorization: `Bearer ${token}` } }
    );
    assert.equal(lookup.status, 200);
    assert.equal(lookup.body.item.name, "Cashier soap");
    assert.equal(lookup.body.item.bulkCostPaise, null);

    const preview = await call(
      "POST",
      "/api/merchant/inventory/import/preview",
      { filename: "stock.csv", contentBase64: Buffer.from("name,barcode\nA,1\n").toString("base64") },
      { headers: { authorization: `Bearer ${token}` } }
    );
    assert.equal(preview.status, 403);
  });
});
