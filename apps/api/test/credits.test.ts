import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { listAlerts } from "../src/services/alerts.js";
import { updateAutoConfirmSettings } from "../src/services/auto-confirm-settings.js";
import { confirmPayment, getPendingWithAssists, recordCredit, type CreditInput } from "../src/services/credits.js";
import { createPayment, expireDuePayments, getPayment, merchantConfirm, merchantReject } from "../src/services/payments.js";
import { getDb } from "../src/db/schema.js";
import { freshDb, minutesAgo, setPayment } from "./helpers.js";

const AMOUNT = 24000;
let n = 0;
const rrn = () => String(500000000000 + ++n);

const pay = (amountPaise = AMOUNT) => createPayment({ amountPaise, confirmDuplicate: true });
const credit = (extra: Partial<CreditInput> = {}) =>
  recordCredit({ amountPaise: AMOUNT, source: "phone:test", trusted: true, utr: rrn(), ...extra });
const status = (id: string) => getPayment(id)!.status;
const alertKinds = () => listAlerts().map((a) => a.kind);

describe("auto-confirm", () => {
  beforeEach(() => {
    freshDb();
    updateAutoConfirmSettings({ autoConfirm: true });
  });

  it("confirms the only payment a credit can belong to", async () => {
    const p = await pay();
    const other = await pay(AMOUNT + 1);
    const { credit: c } = await credit();
    assert.equal(status(p.id), "SUCCESS");
    assert.equal(status(other.id), "ACTIVE");
    assert.deepEqual([c.outcome, c.paymentId], ["confirmed", p.id]);
    assert.ok(alertKinds().includes("auto_confirmed"));
  });

  it("is off until the merchant turns it on, and still suggests the match", async () => {
    updateAutoConfirmSettings({ autoConfirm: false });
    const p = await pay();
    await credit();
    assert.equal(status(p.id), "ACTIVE");
    const [row] = getPendingWithAssists().payments;
    assert.equal(row!.assist.recommendConfirm, true);
  });

  it("leaves two open payments for the same amount to the merchant", async () => {
    const a = await pay();
    const b = await pay();
    const { credit: c } = await credit();
    assert.deepEqual([status(a.id), status(b.id)], ["ACTIVE", "ACTIVE"]);
    assert.equal(c.outcome, "review");
    assert.ok(alertKinds().includes("credit_review"));
    for (const row of getPendingWithAssists().payments) assert.equal(row.assist.recommendConfirm, false);
  });

  it("confirms the second payment once the first is settled by its own credit", async () => {
    const a = await pay();
    const b = await pay();
    const { credit: c } = await credit();
    await confirmPayment(a.id, c.id);
    assert.equal(status(b.id), "ACTIVE");
    await credit();
    assert.equal(status(b.id), "SUCCESS");
  });

  it("does not credit a new payment with money that may be for one that just expired", async () => {
    const old = await pay();
    setPayment(old.id, { created_at: minutesAgo(8), expires_at: minutesAgo(3) });
    expireDuePayments();
    const p = await pay();
    await credit();
    assert.equal(status(p.id), "ACTIVE");
  });

  it("warns when money arrives after a payment closed", async () => {
    for (const close of [
      (id: string) => (setPayment(id, { created_at: minutesAgo(8), expires_at: minutesAgo(3) }), expireDuePayments()),
      (id: string) => merchantReject(id),
    ]) {
      freshDb();
      updateAutoConfirmSettings({ autoConfirm: true });
      const p = await pay();
      await close(p.id);
      const before = status(p.id);
      await credit();
      assert.equal(status(p.id), before);
      assert.ok(alertKinds().includes("credit_late"));
    }
  });

  it("does not use money that arrived before the payment existed", async () => {
    const p = await pay();
    await credit({ observedAt: new Date(new Date(p.createdAt).getTime() - 30_000).toISOString() });
    assert.equal(status(p.id), "ACTIVE");
  });

  it("counts one payment once when SMS and email both report it", async () => {
    const utr = rrn();
    const a = await pay();
    await credit({ utr });
    const b = await pay();
    const again = await credit({ utr, source: "gmail" });
    assert.equal(again.repeated, true);
    assert.deepEqual([status(a.id), status(b.id)], ["SUCCESS", "ACTIVE"]);
  });

  it("does not trust a second alert without its own reference", async () => {
    for (const [first, second] of [[null, rrn()], [rrn(), null], [null, null]]) {
      freshDb();
      updateAutoConfirmSettings({ autoConfirm: true });
      const a = await pay();
      await credit({ utr: first });
      assert.equal(status(a.id), "SUCCESS");
      const b = await pay();
      const { credit: c } = await credit({ utr: second, source: "gmail" });
      assert.equal(status(b.id), "ACTIVE", `first ${first}, second ${second}`);
      assert.equal(c.outcome, "review");
    }
  });

  it("stays quiet about a repeat alert when nothing is waiting", async () => {
    await pay();
    await credit({ utr: null });
    const { credit: c } = await credit({ utr: null, source: "gmail" });
    assert.equal(c.outcome, "duplicate");
    assert.ok(!alertKinds().includes("credit_review"));
  });

  it("does not reuse a late second alert for money that came before the payment", async () => {
    await credit({ utr: null, observedAt: minutesAgo(5) });
    const p = await pay();
    await credit({ utr: null, source: "gmail" });
    assert.equal(status(p.id), "ACTIVE");
  });

  it("still auto-confirms when a chat-app hint arrives before the bank SMS", async () => {
    const p = await pay();
    await credit({ utr: null, trusted: false });
    assert.equal(status(p.id), "ACTIVE");
    await credit();
    assert.equal(status(p.id), "SUCCESS");
  });

  it("never confirms from an untrusted or manual entry", async () => {
    const p = await pay();
    await credit({ trusted: false, source: "manual" });
    assert.equal(status(p.id), "ACTIVE");
  });

  it("links the credit when the merchant was faster", async () => {
    const p = await pay();
    await merchantConfirm(p.id);
    const { credit: c } = await credit();
    assert.deepEqual([c.outcome, c.paymentId], ["confirmed", p.id]);
    const next = await pay();
    await credit();
    assert.equal(status(next.id), "SUCCESS");
  });

  it("uses the note code when two payments have the same amount", async () => {
    const a = await pay();
    const b = await pay();
    const code = getPayment(a.id)!.payCode!;
    await credit({ payCode: code });
    assert.deepEqual([status(a.id), status(b.id)], ["SUCCESS", "ACTIVE"]);
  });

  it("does not auto-confirm when the note names a different payment", async () => {
    const a = await pay();
    const b = await pay();
    const { credit: c } = await credit({ payCode: "NXZZZZZZZ2" });
    assert.deepEqual([status(a.id), status(b.id)], ["ACTIVE", "ACTIVE"]);
    assert.equal(c.outcome, "review");
  });

  it("ignores cash sales when matching", async () => {
    const cash = await pay();
    getDb().prepare(`UPDATE payments SET method = 'cash' WHERE id = ?`).run(cash.id);
    const p = await pay();
    await credit();
    assert.equal(status(p.id), "SUCCESS");
  });

  it("settles each payment once when many alerts arrive together", async () => {
    const p = await pay();
    const results = await Promise.all(Array.from({ length: 10 }, () => credit()));
    assert.equal(results.filter((r) => r.credit.paymentId === p.id).length, 1);
    assert.equal(status(p.id), "SUCCESS");
  });
});

describe("confirming by hand with a credit", () => {
  beforeEach(() => void freshDb());

  it("refuses a credit that is used or for another amount, and leaves the payment open", async () => {
    const a = await pay();
    const b = await pay();
    const { credit: c } = await credit({ trusted: false });
    const { credit: other } = await credit({ trusted: false, amountPaise: 100 });
    await assert.rejects(confirmPayment(a.id, other.id));
    await confirmPayment(a.id, c.id);
    await assert.rejects(confirmPayment(b.id, c.id));
    assert.equal(status(b.id), "ACTIVE");
  });

  it("frees the credit again when the confirm fails", async () => {
    const p = await pay();
    await merchantReject(p.id);
    const { credit: c } = await credit({ trusted: false });
    await assert.rejects(confirmPayment(p.id, c.id));
    const next = await pay();
    await confirmPayment(next.id, c.id);
    assert.equal(status(next.id), "SUCCESS");
  });

  it("works with no credit at all", async () => {
    const p = await pay();
    await confirmPayment(p.id);
    assert.equal(status(p.id), "SUCCESS");
  });
});
