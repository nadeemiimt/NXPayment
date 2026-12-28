import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { freshDb, testApp } from "./helpers.js";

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

const newPayment = async (amountPaise: number) =>
  (await api.call("POST", "/api/payments", { amountPaise, confirmDuplicate: true })).body.payment as {
    id: string;
    amountPaise: number;
  };

describe("cash tender and change", () => {
  it("records exact cash with no change", async () => {
    const p = await newPayment(6700);
    const paid = await api.call("POST", `/api/payments/${p.id}/pay-in-person`, {
      method: "cash",
      tenderedPaise: 6700,
    });
    assert.equal(paid.status, 200);
    assert.deepEqual(
      [paid.body.payment.status, paid.body.payment.method, paid.body.payment.cashTenderedPaise, paid.body.payment.changePaise],
      ["SUCCESS", "cash", 6700, 0]
    );
  });

  it("records change when the customer gives more than the bill", async () => {
    const p = await newPayment(6700);
    const paid = await api.call("POST", `/api/payments/${p.id}/pay-in-person`, {
      method: "cash",
      tenderedPaise: 10000,
    });
    assert.equal(paid.status, 200);
    assert.equal(paid.body.payment.cashTenderedPaise, 10000);
    assert.equal(paid.body.payment.changePaise, 3300);
    const receipt = await api.call("GET", `/api/merchant/payments/${p.id}/receipt`);
    const text = JSON.stringify(receipt.body);
    assert.match(text, /Bill/);
    assert.match(text, /Cash given/);
    assert.match(text, /Change/);
    assert.equal(receipt.body.receipt.amountPaise, 6700);
    assert.equal(receipt.body.receipt.cashTenderedPaise, 10000);
    assert.equal(receipt.body.receipt.changePaise, 3300);
  });

  it("refuses cash that is less than the bill", async () => {
    const p = await newPayment(6700);
    const refused = await api.call("POST", `/api/payments/${p.id}/pay-in-person`, {
      method: "cash",
      tenderedPaise: 5000,
    });
    assert.equal(refused.status, 400);
    assert.match(refused.body.message, /less than the bill/);
    const still = await api.call("GET", `/api/payments/${p.id}`);
    assert.equal(still.body.payment.status, "ACTIVE");
  });

  it("counts cash sales apart from UPI", async () => {
    const cash = await newPayment(2000);
    await api.call("POST", `/api/payments/${cash.id}/pay-in-person`, { method: "cash", tenderedPaise: 2000 });
    const upi = await newPayment(3000);
    await api.call("POST", `/api/payments/${upi.id}/confirm`);
    const { tally } = (await api.call("GET", "/api/reports/tally")).body;
    assert.equal(tally.cashSalesPaise, 2000);
    assert.equal(tally.upiSalesPaise, 3000);
    assert.equal(tally.cashCount, 1);
    assert.equal(tally.upiCount, 1);
    const reports = await api.call("GET", "/api/merchant/reports?period=daily");
    assert.equal(reports.body.totals.cashSalesPaise, 2000);
    assert.equal(reports.body.totals.upiSalesPaise, 3000);
  });

  it("lets a cashier take cash, and keeps reports owner-only", async () => {
    await api.call("PUT", "/api/auth/cashier-pin", { pin: "482913" });
    const login = await api.call("POST", "/api/auth/login", { secret: "482913", client: "app" }, { auth: false });
    assert.equal(login.status, 200);
    const headers = { authorization: `Bearer ${login.body.token}` };
    const p = await newPayment(4500);
    const paid = await api.call(
      "POST",
      `/api/payments/${p.id}/pay-in-person`,
      { method: "cash", tenderedPaise: 5000 },
      { headers }
    );
    assert.equal(paid.status, 200);
    assert.equal(paid.body.payment.changePaise, 500);
    assert.equal((await api.call("GET", "/api/reports/tally", undefined, { headers })).status, 403);
  });
});
