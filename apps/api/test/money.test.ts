import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { before, describe, it } from "node:test";
import { buildUpiUri } from "@nxpayment/shared";
import { getDb } from "../src/db/schema.js";
import { findClaimants, soleOpenClaimant } from "../src/lib/credit-matcher.js";
import { computeGst, splitGross } from "../src/lib/money-gst.js";
import { getPendingWithAssists, recordObservedCredit } from "../src/services/credits.js";
import { updateGstSettings } from "../src/services/gst-settings.js";
import { getInventoryItem, updateInventoryItem } from "../src/services/inventory.js";
import {
  acceptNextBestOffer,
  enrollCustomer,
  getCustomer,
  getNextBestOffer,
  recordPurchase,
  updateLoyaltyRules,
} from "../src/services/loyalty.js";
import { updateMerchantConfig } from "../src/services/merchant.js";
import {
  SameAmountInProgressError,
  createPayment,
  expireDuePayments,
  getPayment,
  merchantConfirm,
  merchantReject,
} from "../src/services/payments.js";
import { exportCsv, getReportTotals, resolvePeriod } from "../src/services/reports.js";
import { createSale, quickSale } from "../src/services/sales.js";
import { createShop } from "../src/services/shops.js";
import { freshDb, item, timeOut } from "./helpers.js";

const stock = (id: string) => getInventoryItem(id)!.qty;
const gstRow = (id: string) =>
  getDb()
    .prepare("SELECT amount_paise a, taxable_paise t, cgst_paise c, sgst_paise s FROM payments WHERE id = ?")
    .get(id) as { a: number; t: number; c: number; s: number };

describe("payments", () => {
  before(() => void freshDb());

  it("lets only one of several simultaneous same-amount payments start", async () => {
    const r = await Promise.allSettled([1, 2, 3].map(() => createPayment({ amountPaise: 777 })));
    assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  });

  it("returns one payment for simultaneous requests with the same key", async () => {
    const make = () => createPayment({ amountPaise: 778, idempotencyKey: "same-key-1" });
    const [a, b] = await Promise.all([make(), make()]);
    assert.equal(a.id, b.id);
  });

  it("refuses a reused key with another amount", async () => {
    await assert.rejects(
      createPayment({ amountPaise: 999_999, idempotencyKey: "same-key-1" }),
      /already used for a different amount/
    );
  });

  it("does not mix up shops that are paid on different UPI IDs", async () => {
    const other = createShop({ name: "Shop B", vpaOverride: "shopb@upi" });
    await createPayment({ amountPaise: 6161 });
    assert.equal((await createPayment({ amountPaise: 6161, shopId: other.id })).receivingVpa, "shopb@upi");
    await assert.rejects(createPayment({ amountPaise: 6161 }), SameAmountInProgressError);
  });

  it("confirms once however often it is tapped", async () => {
    const c = enrollCustomer({ phone: "9000000001" });
    const sale = await quickSale({ inventoryItemId: item().id, customerId: c.id });
    await Promise.all([merchantConfirm(sale.payment.id), merchantConfirm(sale.payment.id)]);
    await merchantConfirm(sale.payment.id);
    assert.equal(getCustomer(c.id)!.visitCount, 1);
  });

  it("can record money that arrived after the QR timed out, but only on purpose", async () => {
    const it1 = item();
    const { payment } = await quickSale({ inventoryItemId: it1.id, qty: 3 });
    timeOut(payment.id);
    expireDuePayments();
    assert.equal(stock(it1.id), 10);
    await assert.rejects(merchantConfirm(payment.id), /mark it as paid/);
    assert.equal((await merchantConfirm(payment.id, { late: true })).status, "SUCCESS");
    assert.equal(stock(it1.id), 7);
  });

  it("does not wait for a slow webhook", async () => {
    const hook = http.createServer((_q, res) => setTimeout(() => res.end(), 1500)).listen(0);
    updateMerchantConfig({ webhookUrl: `http://127.0.0.1:${(hook.address() as AddressInfo).port}/` });
    const p = await createPayment({ amountPaise: 4343 });
    const start = Date.now();
    await merchantConfirm(p.id);
    assert.ok(Date.now() - start < 500);
    updateMerchantConfig({ webhookUrl: null });
    hook.close();
    hook.closeAllConnections();
  });

  it("refuses to send customers' money to the example UPI ID", async () => {
    updateMerchantConfig({ primaryVpa: "merchant@upi" });
    await assert.rejects(createPayment({ amountPaise: 1111 }), /Add your own UPI ID/);
    updateMerchantConfig({ primaryVpa: "test-shop@upi" });
  });

  it("puts the shop name from Setup in the QR, with real spaces", async () => {
    getDb().prepare("DELETE FROM shops WHERE id <> 'shop_default' AND id NOT IN (SELECT shop_id FROM payments)").run();
    const uri = buildUpiUri({ pa: "a@upi", pn: "Sharma & Sons", amRupees: "1.00", tn: "Table 4" });
    assert.equal(uri, "upi://pay?pa=a@upi&pn=Sharma%20%26%20Sons&am=1.00&cu=INR&tn=Table%204");
  });
});

describe("shop name", () => {
  before(() => void freshDb());
  it("follows Setup when there is one shop", async () => {
    updateMerchantConfig({ displayName: "Sharma Store" });
    assert.equal((await createPayment({ amountPaise: 4444 })).receivingName, "Sharma Store");
  });
});

describe("stock", () => {
  before(() => void freshDb());

  it("comes back when a sale is rejected, times out, or never starts", async () => {
    const it1 = item();
    const a = await quickSale({ inventoryItemId: it1.id, qty: 4 });
    assert.equal(stock(it1.id), 6);
    await assert.rejects(quickSale({ inventoryItemId: it1.id, qty: 4 }), SameAmountInProgressError);
    assert.equal(stock(it1.id), 6);
    await merchantReject(a.payment.id);
    assert.equal(stock(it1.id), 10);
    const b = await quickSale({ inventoryItemId: it1.id, qty: 4 });
    timeOut(b.payment.id);
    expireDuePayments();
    expireDuePayments();
    assert.equal(stock(it1.id), 10);
  });

  it("never sells the last piece twice", async () => {
    const it1 = item({ qty: 1 });
    const sell = () => quickSale({ inventoryItemId: it1.id, confirmDuplicate: true });
    const r = await Promise.allSettled([sell(), sell(), sell()]);
    assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
    assert.equal(stock(it1.id), 0);
  });

  it("undoes the whole basket when one item is short", async () => {
    const [a, b] = [item(), item({ qty: 1 })];
    await assert.rejects(
      createSale({ lines: [{ itemId: a.id, qty: 2 }, { itemId: b.id, qty: 2 }] }),
      /Not enough/
    );
    assert.equal(stock(a.id), 10);
  });

  it("keeps weights exact", async () => {
    const w = item({ saleMode: "weight", weightUnit: "kg", qty: undefined, qtyDisplay: 0.07 });
    assert.equal(w.qty, 70);
    await quickSale({ inventoryItemId: w.id, weightDisplay: 0.07 });
    assert.equal(stock(w.id), 0);
  });

  it("refuses negative stock, part pieces and expired goods", async () => {
    assert.throws(() => item({ qty: -5 }), /negative/);
    const it1 = item();
    assert.throws(() => updateInventoryItem(it1.id, { qty: -1 }), /negative/);
    await assert.rejects(quickSale({ inventoryItemId: it1.id, qty: 1.5 }), /whole pieces/);
    const old = item({ expiryDate: "2020-01-01" });
    await assert.rejects(quickSale({ inventoryItemId: old.id }), /expired/);
  });
});

describe("loyalty", () => {
  before(() => {
    freshDb();
    updateLoyaltyRules({ pointsPerRupee: 1, paisePerPointRedeem: 100, stampVisitsRequired: 3 });
  });

  it("takes points off the QR amount and gives them back if unpaid", async () => {
    const c = enrollCustomer({ phone: "9000000002" });
    recordPurchase({ customerId: c.id, amountPaise: 50_000 });
    const it1 = item({ unitPricePaise: 7000 });
    const sale = await quickSale({ inventoryItemId: it1.id, customerId: c.id, pointsToRedeem: 20 });
    assert.equal(sale.payment.amountPaise, 5000);
    assert.equal(getCustomer(c.id)!.points, 480);
    await merchantReject(sale.payment.id);
    assert.equal(getCustomer(c.id)!.points, 500);
    assert.equal(getCustomer(c.id)!.visitCount, 1);

    const again = await quickSale({ inventoryItemId: it1.id, customerId: c.id, pointsToRedeem: 20 });
    await merchantConfirm(again.payment.id);
    assert.equal(getCustomer(c.id)!.points, 480 + 50);
  });

  it("never makes a ₹0 QR", async () => {
    const c = enrollCustomer({ phone: "9000000003" });
    recordPurchase({ customerId: c.id, amountPaise: 90_000 });
    const s = await quickSale({ inventoryItemId: item().id, customerId: c.id, pointsToRedeem: 900 });
    assert.ok(s.payment.amountPaise >= 100);
  });

  it("gives the stamp reward as points", () => {
    const c = enrollCustomer({ phone: "9000000004" });
    updateLoyaltyRules({ stampRewardPaise: 5000 });
    for (let i = 0; i < 3; i++) recordPurchase({ customerId: c.id, amountPaise: 1000 });
    assert.equal(getCustomer(c.id)!.points, 30 + 50);
  });

  it("gives an offer once", () => {
    const c = enrollCustomer({ phone: "9000000005" });
    const offer = getNextBestOffer(c.id)!;
    acceptNextBestOffer({ customerId: c.id, offerId: offer.id });
    assert.throws(() => acceptNextBestOffer({ customerId: c.id, offerId: offer.id }), /already given/);
    assert.equal(getCustomer(c.id)!.points, offer.pointsBonus);
  });
});

describe("bank credit matching", () => {
  before(() => void freshDb());
  const assistFor = (id: string) =>
    getPendingWithAssists().payments.find((p) => p.payment.id === id)!.assist;

  it("ignores other amounts, old money and used credits", async () => {
    await recordObservedCredit({ amountPaise: 10_000, observedAt: new Date(Date.now() - 3_600_000).toISOString() });
    await recordObservedCredit({ amountPaise: 9_900 });
    const p = await createPayment({ amountPaise: 10_000 });
    assert.equal(assistFor(p.id).creditId, null);
    assert.equal(assistFor(p.id).recommendConfirm, false);

    const credit = await recordObservedCredit({ amountPaise: 10_000, utr: "999922223333" });
    assert.equal(assistFor(p.id).creditId, credit.id);
    await merchantConfirm(p.id, { creditId: credit.id });

    const next = await createPayment({ amountPaise: 10_000 });
    assert.equal(assistFor(next.id).creditId, null);
    await assert.rejects(merchantConfirm(next.id, { creditId: credit.id }), /another sale/);
    assert.equal(getPayment(next.id)!.status, "ACTIVE");
  });

  it("refuses the same bank reference twice", async () => {
    await recordObservedCredit({ amountPaise: 100, utr: "111122223333" });
    await assert.rejects(
      () => recordObservedCredit({ amountPaise: 100, utr: " 111122223333 " }),
      /already logged/
    );
  });

  it("does not recommend either of two open payments of one amount", () => {
    const at = "2026-11-15T10:00:00.000Z";
    const open = (id: string) => ({
      id,
      amountPaise: 500,
      status: "ACTIVE",
      createdAt: at,
      expiresAt: at,
      payCode: null,
    });
    const credit = { id: "c", amountPaise: 500, observedAt: at, utr: null, payCode: null };
    const claimants = findClaimants(credit, [open("a"), open("b")]);
    assert.equal(claimants.length, 2);
    assert.equal(soleOpenClaimant(credit, claimants), null);
  });
});

describe("GST and reports", () => {
  before(() => void freshDb());

  it("charges the customer the GST that the report counts", async () => {
    updateGstSettings({ ratePercent: 18, priceMode: "exclusive", splitMode: "cgst_sgst" });
    const { payment } = await quickSale({ inventoryItemId: item({ unitPricePaise: 10_000 }).id });
    await merchantConfirm(payment.id);
    assert.deepEqual(gstRow(payment.id), { a: 11_800, t: 10_000, c: 900, s: 900 });
    updateGstSettings({ priceMode: "inclusive" });
  });

  it("always splits CGST and SGST equally and adds back up", () => {
    for (const rate of [0, 0.25, 5, 12, 18, 28]) {
      for (let a = 1; a < 3000; a += 7) {
        const g = splitGross(a, rate, "cgst_sgst");
        assert.equal(g.cgstPaise, g.sgstPaise);
        assert.equal(g.taxablePaise + g.totalTaxPaise, a);
        const ex = computeGst({ amountPaise: a, ratePercent: rate, splitMode: "cgst_sgst", priceMode: "exclusive" });
        assert.equal(ex.taxablePaise, a);
      }
    }
  });

  it("counts a sale on the Indian day it was confirmed", async () => {
    const p = await createPayment({ amountPaise: 12_345 });
    await merchantConfirm(p.id);
    getDb()
      .prepare("UPDATE payments SET created_at = '2026-03-31T18:20:00.000Z', confirmed_at = '2026-03-31T18:40:00.000Z' WHERE id = ?")
      .run(p.id);
    const count = (period: "daily" | "monthly" | "financial_year", date: string) =>
      getReportTotals({ ...resolvePeriod({ period, date }), period, shopId: null }).totalSalesPaise;
    assert.equal(count("daily", "2026-04-01"), 12_345);
    assert.equal(count("daily", "2026-03-31"), 0);
    assert.equal(count("monthly", "2026-04-20"), 12_345);
    assert.equal(count("financial_year", "2026-03-31"), 0);
  });

  it("keeps spreadsheet formulas in notes as text", async () => {
    await createPayment({ amountPaise: 4242, note: '=HYPERLINK("http://evil")' });
    assert.match(exportCsv({ from: "2020", to: "2100" }), /"'=HYPERLINK/);
  });
});
