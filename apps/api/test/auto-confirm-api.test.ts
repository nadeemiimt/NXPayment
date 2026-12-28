import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, it } from "node:test";
// @ts-expect-error plain JavaScript, shared with Playwright
import { GOOGLE_CLIENT, MAILBOX, WHATSAPP } from "../../../e2e/mock-providers.mjs";
import { getDb } from "../src/db/schema.js";
import { autoConfirmRoutes } from "../src/routes/auto-confirm.js";
import { verifiedCallerRoutes } from "../src/routes/verified-callers.js";
import { checkGmail } from "../src/services/gmail.js";
import { getPayment } from "../src/services/payments.js";
import { freshDb, testApp, useMockProviders, type MockProviders } from "./helpers.js";
import Fastify from "fastify";

const BANK_SMS = "Rs.240.00 credited to HDFC Bank A/c XX12 from VPA rahul@okaxis (UPI 529112345678)";

let api: Awaited<ReturnType<typeof testApp>>;
let mock: MockProviders;
let dbFile: string;

before(async () => {
  freshDb();
  mock = await useMockProviders();
});
after(async () => {
  await api.app.close();
  await mock.close();
});
beforeEach(async () => {
  dbFile = freshDb().file;
  await api?.app.close();
  api = await testApp();
});

const newPayment = async (amountPaise = 24000) =>
  (await api.call("POST", "/api/payments", { amountPaise, confirmDuplicate: true })).body.payment.id as string;
const turnOn = () => api.call("PUT", "/api/merchant/matching", { autoConfirm: true });

describe("route protection", () => {
  it("keeps every merchant route in one group and lists the rest", async () => {
    const collect = async (plugin: typeof autoConfirmRoutes) => {
      const app = Fastify();
      const urls: string[] = [];
      app.addHook("onRoute", (r) => void (r.method !== "HEAD" && urls.push(`${r.method} ${r.url}`)));
      await app.register(plugin);
      await app.ready();
      return urls;
    };
    for (const route of await collect(autoConfirmRoutes)) assert.match(route, / \/api\/merchant\//);
    assert.deepEqual(await collect(verifiedCallerRoutes), [
      "GET /api/oauth/google/callback",
      "POST /api/public/phone-check/send",
      "POST /api/public/phone-check/verify",
    ]);
  });
});

describe("phone signed in through Devices", () => {
  const send = (token: string, extra = {}) =>
    api.call(
      "POST",
      "/api/merchant/sms",
      {
        app: "com.google.android.apps.messaging",
        sender: "VM-HDFCBK",
        text: BANK_SMS,
        postedAt: Date.now(),
        sentAt: Date.now(),
        ...extra,
      },
      { headers: { authorization: `Bearer ${token}` } }
    );

  it("confirms a payment from a bank SMS, and stops when that device is logged out", async () => {
    await turnOn();
    const { createSession } = await import("../src/services/auth.js");
    const phone = createSession("owner", "Counter phone");
    const id = await newPayment();

    assert.equal((await send(phone.token)).body.status, "confirmed");
    assert.equal(getPayment(id)?.status, "SUCCESS");
    assert.equal((await send(phone.token)).body.status, "repeated");

    const listed = await api.call("GET", "/api/merchant/matching");
    assert.ok(listed.body.phones.some((p: { name: string; lastSeenAt: string }) => p.lastSeenAt && p.name === "Counter phone"));
    assert.ok(!JSON.stringify(listed.body).includes(phone.token));
    assert.ok(!fs.readFileSync(dbFile).includes(phone.token));

    await api.call("DELETE", `/api/auth/devices/${phone.session.id}`);
    assert.equal((await send(phone.token)).status, 401);
  });

  it("refuses a phone that is not logged in", async () => {
    const id = await newPayment();
    await turnOn();
    assert.equal((await api.call("POST", "/api/merchant/sms", {}, { auth: false })).status, 401);
    assert.equal(getPayment(id)?.status, "ACTIVE");
  });

  it("ignores a customer texting a fake bank message", async () => {
    await turnOn();
    const id = await newPayment();
    const token = api.token();
    assert.equal((await send(token, { sender: "+919876543210" })).body.status, "ignored");
    const chat = { app: "com.google.android.apps.nbu.paisa.user", sender: "Rahul", text: "Paid you ₹240" };
    assert.equal((await send(token, chat)).body.status, "recorded");
    assert.equal(getPayment(id)?.status, "ACTIVE");
  });

  it("corrects a phone clock that is wrong", async () => {
    await turnOn();
    const id = await newPayment();
    const wrong = Date.now() - 3 * 60 * 60 * 1000;
    assert.equal((await send(api.token(), { postedAt: wrong, sentAt: wrong })).body.status, "confirmed");
    assert.equal(getPayment(id)?.status, "SUCCESS");
  });
});

describe("Gmail", () => {
  async function connect() {
    await api.call("PUT", "/api/merchant/gmail/app", {
      json: JSON.stringify({ web: { client_id: GOOGLE_CLIENT.id, client_secret: GOOGLE_CLIENT.secret } }),
    });
    const { url } = (await api.call("POST", "/api/merchant/gmail/connect", undefined, { origin: "http://localhost:4321" })).body;
    const consent = await fetch(url, { redirect: "manual" });
    const back = new URL(consent.headers.get("location")!);
    return { back, finish: () => api.call("GET", back.pathname + back.search) };
  }

  it("connects, reads a bank email and confirms the payment", async () => {
    await turnOn();
    const { finish } = await connect();
    const done = await finish();
    assert.equal(done.status, 302);
    assert.equal(done.headers.location, "http://localhost:4321/merchant/onboarding?gmail=connected#auto-confirm");

    const id = await newPayment(35000);
    mock.addMail({ from: "a@evil.example", body: "Rs.350.00 credited to your account" });
    mock.addMail({ from: "HDFC <alerts@hdfcbank.net>", body: "Rs.350.00 credited to your account", auth: "mx.google.com; dmarc=fail header.from=hdfcbank.net" });
    await checkGmail();
    assert.equal(getPayment(id)?.status, "ACTIVE");

    mock.addMail({ from: "HDFC <alerts@hdfcbank.net>", html: "<p>Dear Customer,</p><p>Rs.350.00 is credited to your account by VPA asha@ybl. Ref 612345678901</p>" });
    await Promise.all([checkGmail(), checkGmail()]);
    assert.equal(getPayment(id)?.status, "SUCCESS");

    const { gmail } = (await api.call("GET", "/api/merchant/matching")).body;
    assert.deepEqual([gmail.connected, gmail.email, gmail.error], [true, MAILBOX, null]);
  });

  it("accepts each sign-in state once, and none we did not issue", async () => {
    const { finish } = await connect();
    assert.equal((await api.call("GET", "/api/oauth/google/callback?code=x&state=made-up")).status, 400);
    assert.equal((await api.call("GET", "/api/oauth/google/callback?code=x")).status, 400);
    assert.equal((await finish()).status, 302);
    assert.equal((await finish()).status, 400);

    const second = await connect();
    getDb().prepare(`UPDATE oauth_states SET expires_at = '2020-01-01T00:00:00.000Z'`).run();
    assert.equal((await second.finish()).status, 400);
  });

  it("asks to connect again when Google ends the access", async () => {
    await (await connect()).finish();
    mock.endAccess();
    await checkGmail();
    await checkGmail();
    const { gmail } = (await api.call("GET", "/api/merchant/matching")).body;
    assert.match(gmail.error, /Connect Gmail again/);
    const { alerts } = (await api.call("GET", "/api/merchant/alerts")).body;
    assert.equal(alerts.filter((a: { kind: string }) => a.kind === "gmail_disconnected").length, 1);
  });

  it("keeps secrets out of responses, logs and plain storage", async () => {
    const { back, finish } = await connect();
    await finish();
    await api.call("PUT", "/api/merchant/whatsapp", WHATSAPP);
    const status = JSON.stringify((await api.call("GET", "/api/merchant/matching")).body);
    const stored = Buffer.concat(["", "-wal"].map((s) => (fs.existsSync(dbFile + s) ? fs.readFileSync(dbFile + s) : Buffer.alloc(0))));
    const logs = api.logs.join("");
    const secrets = [GOOGLE_CLIENT.secret, GOOGLE_CLIENT.id, WHATSAPP.token, "mock-refresh-", back.searchParams.get("code")!, back.searchParams.get("state")!];
    for (const secret of secrets) {
      assert.ok(!status.includes(secret), "in a response");
      assert.ok(!logs.includes(secret), "in the logs");
      assert.ok(!stored.includes(secret), "in the database file");
    }
    assert.equal(fs.statSync(`${dbFile}.key`).mode & 0o777, 0o600);
  });

  it("forgets the mailbox when the Google client changes", async () => {
    await (await connect()).finish();
    const res = await api.call("PUT", "/api/merchant/gmail/app", { clientId: "another-client-id", clientSecret: "another-secret" });
    assert.equal(res.body.gmail.connected, false);
  });
});

describe("WhatsApp", () => {
  const PHONE = "98765 43210";
  const lastCode = () => mock.sent.at(-1)!.template.components[0].parameters[0].text as string;

  it("rejects credentials that Meta rejects, and saves nothing", async () => {
    const res = await api.call("PUT", "/api/merchant/whatsapp", { token: "wrong-token", phoneId: WHATSAPP.phoneId });
    assert.equal(res.status, 502);
    assert.equal((await api.call("GET", "/api/merchant/matching")).body.whatsapp.connected, false);
  });

  it("offers a share link without an account, and sends the QR with one", async () => {
    const id = await newPayment();
    const link = (await api.call("POST", `/api/merchant/payments/${id}/whatsapp`, { phone: PHONE })).body;
    assert.equal(link.sent, false);
    assert.match(link.shareUrl, /^https:\/\/wa\.me\/919876543210\?text=/);

    await api.call("PUT", "/api/merchant/whatsapp", WHATSAPP);
    const sent = (await api.call("POST", `/api/merchant/payments/${id}/whatsapp`, { phone: PHONE })).body;
    assert.equal(sent.sent, true);
    assert.equal(mock.sent.at(-1)!.to, "919876543210");
    assert.match(mock.sent.at(-1)!.image.caption, /240\.00/);

    await api.call("POST", `/api/payments/${id}/confirm`, {});
    assert.equal((await api.call("POST", `/api/merchant/payments/${id}/whatsapp`, { phone: PHONE })).status, 409);
  });

  it("makes the server require a verified number before checkout", async () => {
    const early = await api.call("PUT", "/api/merchant/matching", { phoneCheck: true });
    assert.equal(early.status, 400);
    assert.equal((await api.call("POST", "/api/public/phone-check/send", { phone: PHONE })).status, 404);

    await api.call("PUT", "/api/merchant/whatsapp", WHATSAPP);
    await api.call("PUT", "/api/merchant/matching", { phoneCheck: true });
    assert.equal((await api.call("GET", "/api/checkout/config")).body.phoneCheckRequired, true);
    assert.equal((await api.call("POST", "/api/payments", { amountPaise: 100 }, { auth: false })).status, 403);

    const sent = await api.call("POST", "/api/public/phone-check/send", { phone: PHONE });
    assert.deepEqual(Object.keys(sent.body), ["challengeId"]);
    const { challengeId } = sent.body;
    const code = lastCode();
    const verify = (guess: string) => api.call("POST", "/api/public/phone-check/verify", { challengeId, code: guess });
    assert.equal((await verify(code === "000000" ? "111111" : "000000")).status, 400);
    const { phonePass } = (await verify(code)).body;
    assert.equal((await verify(code)).status, 400);

    assert.equal((await api.call("POST", "/api/payments", { amountPaise: 100, phonePass }, { auth: false })).status, 201);
    assert.equal((await api.call("POST", "/api/payments", { amountPaise: 200, phonePass }, { auth: false })).status, 403);

    // If WhatsApp is disconnected, checkout must not be locked.
    await api.call("DELETE", "/api/merchant/whatsapp");
    assert.equal((await api.call("POST", "/api/payments", { amountPaise: 300 }, { auth: false })).status, 201);
  });

  it("gives the pass back when the same-amount warning stops the payment", async () => {
    await newPayment(500);
    await api.call("PUT", "/api/merchant/whatsapp", WHATSAPP);
    await api.call("PUT", "/api/merchant/matching", { phoneCheck: true });
    const { challengeId } = (await api.call("POST", "/api/public/phone-check/send", { phone: PHONE })).body;
    const { phonePass } = (await api.call("POST", "/api/public/phone-check/verify", { challengeId, code: lastCode() })).body;
    assert.equal((await api.call("POST", "/api/payments", { amountPaise: 500, phonePass }, { auth: false })).status, 409);
    assert.equal(
      (await api.call("POST", "/api/payments", { amountPaise: 500, phonePass, confirmDuplicate: true }, { auth: false })).status,
      201
    );
  });

  it("limits codes per number and guesses per code", async () => {
    await api.call("PUT", "/api/merchant/whatsapp", WHATSAPP);
    await api.call("PUT", "/api/merchant/matching", { phoneCheck: true });
    const { challengeId } = (await api.call("POST", "/api/public/phone-check/send", { phone: PHONE })).body;
    const code = lastCode();
    for (let i = 0; i < 5; i++) await api.call("POST", "/api/public/phone-check/verify", { challengeId, code: "x" });
    assert.equal((await api.call("POST", "/api/public/phone-check/verify", { challengeId, code })).status, 400);

    await api.call("POST", "/api/public/phone-check/send", { phone: PHONE });
    await api.call("POST", "/api/public/phone-check/send", { phone: PHONE });
    assert.equal((await api.call("POST", "/api/public/phone-check/send", { phone: PHONE })).status, 429);
  });
});

describe("counter sale and alerts", () => {
  it("marks a checkout paid in cash on the same confirm path", async () => {
    const id = await newPayment(15000);
    const paid = await api.call("POST", `/api/payments/${id}/pay-in-person`, { method: "cash", tenderedPaise: 15000 });
    assert.equal(paid.status, 200);
    assert.deepEqual([paid.body.payment.status, paid.body.payment.method], ["SUCCESS", "cash"]);
    const receipt = await api.call("GET", `/api/merchant/payments/${id}/receipt`);
    assert.match(JSON.stringify(receipt.body), /Paid by cash/);
    const { tally } = (await api.call("GET", "/api/reports/tally")).body;
    assert.equal(tally.totalSalesPaise, 15000);
    assert.equal((await api.call("POST", `/api/payments/${id}/pay-in-person`, { method: "cash", tenderedPaise: 15000 })).status, 409);
  });

  it("flags a burst of matching amounts, then clears the alert", async () => {
    for (let i = 0; i < 5; i++) await newPayment(88800);
    const { alerts, toReview } = (await api.call("GET", "/api/merchant/alerts")).body;
    assert.ok(toReview >= 1);
    assert.equal(alerts[0].kind, "high_risk");
    const one = await api.call("POST", "/api/merchant/alerts/dismiss", { id: alerts[0].id });
    assert.equal(one.body.toReview, toReview - 1);
    assert.equal((await api.call("POST", "/api/merchant/alerts/dismiss", {})).body.alerts.length, 0);
  });

  it("explains a bad request in one line", async () => {
    const res = await api.call("PUT", "/api/merchant/matching", { trustedSenders: ["bad sender!"] });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /trustedSenders/);
  });
});

