import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, describe, it } from "node:test";
import { sideEffectBreaker } from "../src/services/webhooks.js";
import { expireDuePayments } from "../src/services/payments.js";
import { setSecret } from "../src/services/secret-store.js";
import { freshDb, minutesAgo, setPayment, testApp } from "./helpers.js";

describe("payments over HTTP", () => {
  let api: Awaited<ReturnType<typeof testApp>>;
  before(async () => {
    freshDb();
    api = await testApp();
  });
  beforeEach(() => void freshDb());
  after(() => api.app.close());

  const create = async (amountPaise: number, extra = {}) => {
    const res = await api.call("POST", "/api/payments", { amountPaise, ...extra });
    assert.equal(res.status, 201);
    return res.body.payment as { id: string; status: string; upiUri: string };
  };
  const act = (id: string, action: string, body: object = {}) =>
    api.call("POST", `/api/payments/${id}/${action}`, body);

  it("create, confirm, paid", async () => {
    const p = await create(101);
    assert.equal(p.status, "ACTIVE");
    assert.match(p.upiUri, /^upi:\/\/pay\?.*am=1\.01/);
    const done = await act(p.id, "confirm");
    assert.equal(done.body.payment.status, "SUCCESS");
    assert.ok(done.body.payment.confirmedAt);
    assert.equal((await act(p.id, "confirm")).body.payment.status, "SUCCESS");
  });

  it("confirms without a request body, as the phone app does", async () => {
    const p = await create(199);
    const res = await api.app.inject({
      method: "POST",
      url: `/api/payments/${p.id}/confirm`,
      headers: { authorization: `Bearer ${api.token()}`, origin: "http://127.0.0.1:4321" },
    });
    assert.equal(res.statusCode, 200);
  });

  it("reject and time out", async () => {
    const p = await create(102);
    assert.equal((await act(p.id, "reject", { reason: "No money" })).body.payment.status, "FAILED");

    const q = await create(103);
    setPayment(q.id, { expires_at: minutesAgo(1) });
    assert.equal(expireDuePayments(), 1);
    assert.equal((await api.call("GET", `/api/payments/${q.id}`)).body.payment.status, "EXPIRED");
  });

  it("warns before a second payment for the same amount", async () => {
    await create(777);
    const res = await api.call("POST", "/api/payments", { amountPaise: 777 });
    assert.equal(res.status, 409);
    assert.equal(res.body.error, "same_amount_in_progress");
    assert.equal(res.body.requireConfirmDuplicate, true);
    await create(777, { confirmDuplicate: true });
  });

  it("one payment at a time, when the merchant wants it", async () => {
    await create(100);
    await create(200);
    await api.call("PUT", "/api/merchant/matching", { onePaymentAtATime: true });
    const res = await api.call("POST", "/api/payments", { amountPaise: 300 });
    assert.deepEqual([res.status, res.body.error], [409, "payment_in_progress"]);
    assert.equal(res.body.existing.length, 2);
    await create(300, { confirmDuplicate: true });
  });

  it("returns the same payment for the same idempotency key", async () => {
    const a = await create(104, { idempotencyKey: "idem-key-01" });
    const b = await create(104, { idempotencyKey: "idem-key-01" });
    assert.equal(a.id, b.id);
  });

  it("tallies paid, rejected and total sales", async () => {
    await act((await create(500)).id, "confirm");
    await act((await create(501)).id, "reject");
    const { tally } = (await api.call("GET", "/api/reports/tally?shopId=all")).body;
    assert.deepEqual([tally.successCount, tally.failedCount, tally.totalSalesPaise], [1, 1, 500]);
  });

  it("signs webhooks with the saved secret", async () => {
    setSecret("WEBHOOK_SECRET", "test-webhook-secret");
    const received: Array<{ headers: http.IncomingHttpHeaders; body: string }> = [];
    const server = http.createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      received.push({ headers: req.headers, body });
      res.end("ok");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      const { port } = server.address() as AddressInfo;
      await api.call("PUT", "/api/merchant/config", { webhookUrl: `http://127.0.0.1:${port}/hook` });
      sideEffectBreaker.reset();
      const p = await create(106);
      await act(p.id, "confirm");
      for (let i = 0; i < 20 && received.length === 0; i++) await new Promise((r) => setTimeout(r, 25));
      assert.equal(received.length, 1);
      const [hit] = received;
      assert.equal(hit!.headers["x-nxpayment-event"], "payment.success");
      assert.equal(
        hit!.headers["x-nxpayment-signature"],
        createHmac("sha256", "test-webhook-secret").update(hit!.body).digest("hex")
      );
      assert.equal(JSON.parse(hit!.body).payment.id, p.id);
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});
