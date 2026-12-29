import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { getInventoryItem } from "../src/services/inventory.js";
import { freshDb, item, testApp } from "./helpers.js";

let api: Awaited<ReturnType<typeof testApp>>;

before(async () => {
  freshDb();
});
after(async () => {
  await api.app.close();
});
beforeEach(async () => {
  freshDb();
  await api?.app.close();
  api = await testApp();
});

describe("counter sale from inventory", () => {
  it("quotes the bill for items and quantities", async () => {
    const soap = item({ name: "Soap", unitPricePaise: 500, bulkCostPaise: 2000, qty: 25 });
    const quoted = await api.call("POST", "/api/merchant/sales/quote", {
      lines: [{ itemId: soap.id, qty: 2 }],
    });
    assert.equal(quoted.status, 200);
    assert.equal(quoted.body.quote.totalPaise, 1000);
    assert.equal(quoted.body.quote.lines[0].name, "Soap");
    assert.equal(getInventoryItem(soap.id)!.qty, 25);
  });

  it("starts a UPI sale that holds stock for the item bill", async () => {
    const soap = item({ name: "Soap", unitPricePaise: 500, bulkCostPaise: 2000, qty: 25 });
    const sale = await api.call("POST", "/api/merchant/sales", {
      lines: [{ itemId: soap.id, qty: 2 }],
      confirmDuplicate: true,
    });
    assert.equal(sale.status, 201, sale.body.message);
    assert.equal(sale.body.payment.amountPaise, 1000);
    assert.equal(sale.body.payment.method, "upi");
    assert.ok(sale.body.payment.upiUri);
    assert.equal(getInventoryItem(soap.id)!.qty, 23);
  });

  it("records cash against the item bill total", async () => {
    const soap = item({ name: "Soap", unitPricePaise: 500, bulkCostPaise: 2000, qty: 25 });
    const sale = await api.call("POST", "/api/merchant/sales", {
      lines: [{ itemId: soap.id, qty: 2 }],
      method: "cash",
      confirmDuplicate: true,
    });
    assert.equal(sale.status, 201, sale.body.message);
    assert.equal(sale.body.payment.amountPaise, 1000);
    assert.equal(sale.body.payment.method, "cash");
    assert.equal(sale.body.payment.upiUri, "");
    const paid = await api.call("POST", `/api/payments/${sale.body.payment.id}/pay-in-person`, {
      method: "cash",
      tenderedPaise: 2000,
    });
    assert.equal(paid.status, 200);
    assert.equal(paid.body.payment.status, "SUCCESS");
    assert.equal(paid.body.payment.cashTenderedPaise, 2000);
    assert.equal(paid.body.payment.changePaise, 1000);
    assert.equal(getInventoryItem(soap.id)!.qty, 23);
  });
});
