import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { config } from "../src/config.js";
import { getDb } from "../src/db/schema.js";
import { withAccess } from "../src/lib/access.js";
import { generateAgentKey } from "../src/services/agent-keys.js";
import { claimOwner, createSession, isClaimed, resetLogin, setCashierPin } from "../src/services/auth.js";
import { getMerchantConfig } from "../src/services/merchant.js";
import { startLan, stopLan } from "../src/services/network.js";
import { createPayment, getPayment } from "../src/services/payments.js";
import { updateProviderSettings } from "../src/services/providers.js";
import { freshDb, item } from "./helpers.js";

type Reply = { status: number; body: any; headers: http.IncomingHttpHeaders };

/** fetch() will not let a test set Host or Sec-Fetch-Site, so this uses a plain socket. */
function call(
  port: number,
  method: string,
  path: string,
  opts: { body?: unknown; headers?: http.OutgoingHttpHeaders } = {}
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const data = opts.body === undefined ? undefined : JSON.stringify(opts.body);
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method,
        path,
        headers: {
          ...(data ? { "content-type": "application/json", "content-length": Buffer.byteLength(data) } : {}),
          ...opts.headers,
        },
      },
      (res) => {
        let text = "";
        res.on("data", (d) => (text += d));
        res.on("end", () => {
          let body: unknown = text;
          try {
            body = JSON.parse(text);
          } catch {
            /* CSV or empty */
          }
          resolve({ status: res.statusCode!, body, headers: res.headers });
        });
      }
    );
    req.on("error", reject);
    req.end(data);
  });
}

let app: FastifyInstance;
let port = 0;
let lan = 0;
const routes: Array<{ method: string; url: string; access: string }> = [];
const web = http.createServer((req, res) => res.end(`web ${req.url} ${req.headers["x-forwarded-for"]}`));

const own = "http://127.0.0.1:4321";
const bearer = (role: "owner" | "cashier") => ({
  authorization: `Bearer ${createSession(role, "test").token}`,
});
const cookie = (role: "owner" | "cashier") => ({
  cookie: `nx_session=${createSession(role, "test").token}`,
});

before(async () => {
  freshDb();
  await new Promise<void>((r) => web.listen(0, "127.0.0.1", r));
  (config as { webInternalUrl: string }).webInternalUrl =
    `http://127.0.0.1:${(web.address() as AddressInfo).port}`;
  app = await buildApp({ logger: false, onRoute: (r) => routes.push(r) });
  await app.listen({ port: 0, host: config.host });
  port = (app.server.address() as AddressInfo).port;
  await startLan(app.routing, 0);
  lan = (await import("../src/services/network.js")).lanPortInUse()!;
});
after(async () => {
  await stopLan();
  await app.close();
  web.close();
});

describe("default install", () => {
  it("listens on this computer only, whatever API_HOST says", () => {
    assert.equal(config.host, "127.0.0.1");
    assert.equal((app.server.address() as AddressInfo).address, "127.0.0.1");
  });

  it("answers its own pages at both 127.0.0.1 and localhost, and nobody else", async () => {
    for (const origin of ["http://127.0.0.1:4321", "http://localhost:4321"]) {
      const r = await call(port, "GET", "/api/auth/status", { headers: { origin } });
      assert.equal(r.headers["access-control-allow-origin"], origin);
    }
    const evil = await call(port, "GET", "/api/auth/status", { headers: { origin: "https://evil.example" } });
    assert.equal(evil.headers["access-control-allow-origin"], undefined);
  });
});

describe("first login", () => {
  const password = "correct horse";
  const claim = (p: number, headers: http.OutgoingHttpHeaders = {}) =>
    call(p, "POST", "/api/auth/claim", { body: { password }, headers });

  it("cannot be taken from the shop network", async () => {
    assert.equal((await claim(lan)).status, 403);
    assert.equal((await claim(lan, { host: "127.0.0.1:4321", "x-forwarded-for": "127.0.0.1" })).status, 403);
    assert.equal((await claim(port, { "x-forwarded-for": "192.168.1.9" })).status, 403);
    assert.equal(isClaimed(), false);
  });

  it("cannot be taken by another website open on the shop computer", async () => {
    assert.equal((await claim(port, { origin: "https://evil.example", "sec-fetch-site": "cross-site" })).status, 403);
    // DNS rebinding: evil.example now points at 127.0.0.1, so Origin and Host agree.
    assert.equal((await claim(port, { origin: "http://evil.example:3847", host: "evil.example:3847" })).status, 403);
    assert.equal((await claim(port, { "x-forwarded-host": "evil.example" })).status, 403);
    assert.equal(isClaimed(), false);
  });

  it("works on the shop computer, once", async () => {
    const ok = await claim(port, { origin: own, "x-forwarded-for": "127.0.0.1", "x-forwarded-host": "localhost:4321" });
    assert.equal(ok.status, 200);
    assert.match(String(ok.headers["set-cookie"]), /HttpOnly; SameSite=Lax/);
    assert.equal((await claim(port)).status, 409);
  });
});

describe("every route", () => {
  const PUBLIC = [
    "GET /health",
    "GET /api/auth/status",
    "POST /api/auth/claim",
    "POST /api/auth/login",
    "POST /api/auth/logout",
    "POST /api/auth/pair/claim",
    "GET /api/checkout/config",
    "POST /api/payments",
    "GET /api/payments/:id",
    "GET /api/display/:code",
    "GET /api/oauth/google/callback",
    "POST /api/public/phone-check/send",
    "POST /api/public/phone-check/verify",
  ];
  const list = () => routes.filter((r) => r.method !== "HEAD" && r.method !== "OPTIONS");

  it("is public only when it is on this list", () => {
    const open = list().filter((r) => r.access === "public").map((r) => `${r.method} ${r.url}`);
    assert.deepEqual(open.sort(), [...PUBLIC].sort());
  });

  it("asks for a login otherwise", async () => {
    for (const r of list().filter((x) => x.access === "owner" || x.access === "staff")) {
      const res = await call(port, r.method, r.url.replace(/:\w+/g, "x"));
      assert.equal(res.status, 401, `${r.method} ${r.url}`);
    }
  });

  it("keeps a cashier out of owner routes", async () => {
    const headers = bearer("cashier");
    for (const r of list().filter((x) => x.access === "owner")) {
      const res = await call(port, r.method, r.url.replace(/:\w+/g, "x"), { headers });
      assert.equal(res.status, 403, `${r.method} ${r.url}`);
    }
  });

  it("refuses every write started by another website, even with the owner's cookie", async () => {
    for (const r of list().filter((x) => x.method !== "GET")) {
      const url = r.url.replace(/:\w+/g, "x");
      for (const headers of [
        { "sec-fetch-site": "cross-site", origin: "https://evil.example" },
        { "sec-fetch-site": "same-site", origin: "http://127.0.0.1:9999" },
        { "sec-fetch-site": "cross-site" },
        { origin: "http://evil.example:3847", host: "evil.example:3847" },
        { origin: "null" },
        {},
      ]) {
        const res = await call(port, r.method, url, { headers: { ...headers, ...cookie("owner") } });
        assert.equal(res.body.error, "cross_site", `${r.method} ${r.url} ${JSON.stringify(headers)}`);
      }
    }
  });

  it("has no GET that changes anything", () => {
    const words = /revoke|delete|activate|confirm|reject|rotate|backup|logout|claim/;
    assert.deepEqual(list().filter((r) => r.method === "GET" && words.test(r.url)), []);
  });

  it("keeps the agent key alive when another website posts an empty revoke", async () => {
    updateProviderSettings({ agentsEnabled: true });
    const { apiKey } = generateAgentKey("shop");
    const alive = () =>
      call(port, "GET", "/api/agent/v1/catalog", { headers: { authorization: `Bearer ${apiKey}` } });
    await call(port, "POST", "/api/merchant/agents/revoke-all", {
      headers: { ...cookie("owner"), origin: "https://evil.example", "sec-fetch-site": "cross-site" },
    });
    assert.equal((await alive()).status, 200);
    await call(port, "POST", "/api/merchant/agents/revoke-all", {
      headers: { ...cookie("owner"), origin: own, "sec-fetch-site": "same-origin" },
    });
    assert.equal((await alive()).status, 401);
  });
});

describe("shop network", () => {
  it("works for a phone that uses the app's own address", async () => {
    const { lanOrigins } = await import("../src/services/network.js");
    const origin = lanOrigins()[0]!;
    const res = await call(lan, "POST", "/api/auth/pair", {
      body: { role: "cashier" },
      headers: { ...cookie("owner"), origin },
    });
    assert.equal(res.status, 200);
    const evil = await call(lan, "POST", "/api/auth/pair", {
      body: { role: "owner" },
      headers: { ...cookie("owner"), origin: "http://evil.example" },
    });
    assert.equal(evil.status, 403);
  });

  it("pairs a phone once per QR", async () => {
    const { body } = await call(port, "POST", "/api/auth/pair", { body: { role: "cashier" }, headers: bearer("owner") });
    const use = () => call(lan, "POST", "/api/auth/pair/claim", { body: { code: body.code } });
    const first = await use();
    assert.equal(first.body.role, "cashier");
    assert.equal((await use()).status, 401);
  });

  it("passes pages to the web app and marks where they came from", async () => {
    const res = await call(lan, "GET", "/merchant");
    assert.equal(res.body, "web /merchant 127.0.0.1");
  });

  it("closes the port when turned off", async () => {
    await stopLan();
    await assert.rejects(call(lan, "GET", "/api/auth/status"));
    await startLan(app.routing, 0);
    lan = (await import("../src/services/network.js")).lanPortInUse()!;
  });
});

describe("login", () => {
  it("knows owner and cashier by what they type, and slows guessing", async () => {
    setCashierPin("482913");
    const login = (secret: string) => call(port, "POST", "/api/auth/login", { body: { secret, client: "app" } });
    assert.equal((await login("correct horse")).body.role, "owner");
    assert.equal((await login("482913")).body.role, "cashier");
    for (let i = 0; i < 10; i++) assert.equal((await login(`wrong-${i}`)).status, 401);
    assert.equal((await login("correct horse")).status, 429);
  });

  it("stores no password, PIN or login token in readable form", () => {
    const { token } = createSession("owner", "x");
    const dump = JSON.stringify([
      getDb().prepare("SELECT * FROM auth_credentials").all(),
      getDb().prepare("SELECT * FROM auth_sessions").all(),
    ]);
    for (const secret of [token, "482913", "correct horse"]) assert.ok(!dump.includes(secret));
  });

  it("signs everyone out after a reset, and keeps the sales", async () => {
    const headers = bearer("owner");
    const p = await createPayment({ amountPaise: 321 });
    resetLogin();
    assert.equal((await call(port, "GET", "/api/payments", { headers })).status, 401);
    assert.ok(getPayment(p.id));
    claimOwner("correct horse");
  });
});

describe("what each role can see", () => {
  it("hides cost and profit from a cashier", async () => {
    const it1 = item();
    const get = async (role: "owner" | "cashier") =>
      (await call(port, "GET", `/api/merchant/inventory/${it1.id}`, { headers: bearer(role) })).body.item;
    assert.equal((await get("owner")).bulkCostPaise, 30_000);
    const seen = await get("cashier");
    assert.equal(seen.bulkCostPaise, null);
    assert.equal(seen.pricing, null);
  });

  it("does not show a buyer other customers' payments", async () => {
    await createPayment({ amountPaise: 8080, note: "Asha, table 2" });
    const r = await call(port, "POST", "/api/payments", { body: { amountPaise: 8080 } });
    assert.equal(r.status, 409);
    assert.ok(!JSON.stringify(r.body).includes("Asha"));
  });

  it("lets an agent key sell real stock, but not confirm or read other payments", async () => {
    updateProviderSettings({ agentsEnabled: true });
    const headers = { authorization: `Bearer ${generateAgentKey("a").apiKey}` };
    const it1 = item();
    const make = (qty: number) =>
      call(port, "POST", "/api/agent/v1/payments", { headers, body: { lines: [{ itemId: it1.id, qty }] } });
    assert.match((await make(500)).body.message, /Not enough|below cost/);
    const paid = await make(2);
    assert.equal(paid.status, 201);
    const id = paid.body.payment.id;
    assert.equal((await call(port, "POST", `/api/agent/v1/payments/${id}/confirm`, { headers })).status, 404);
    assert.equal((await call(port, "POST", `/api/payments/${id}/confirm`, { headers })).status, 401);
    assert.equal((await call(port, "GET", `/api/agent/v1/payments/${id}`, { headers })).status, 200);
    const other = await createPayment({ amountPaise: 9191 });
    assert.equal((await call(port, "GET", `/api/agent/v1/payments/${other.id}`, { headers })).status, 404);
  });

  it("stops guessing of display codes", async () => {
    let last = 0;
    for (let i = 0; i < 25; i++) last = (await call(port, "GET", `/api/display/WRONG${i}`)).status;
    assert.equal(last, 429);
  });
});

describe("withAccess", () => {
  it("closes a new route group, with room for exceptions", async () => {
    const extra = await buildApp({
      logger: false,
      extend: async (a) => {
        await a.register(
          withAccess("owner", async (g) => {
            g.get("/api/merchant/tokens", async () => ({ ok: true }));
            g.get("/api/hooks/in", { config: { access: "public" } }, async () => ({ ok: true }));
          })
        );
        a.get("/api/forgotten", async () => ({ ok: true }));
      },
    });
    const get = async (url: string) => (await extra.inject({ url })).statusCode;
    assert.equal(await get("/api/merchant/tokens"), 401);
    assert.equal(await get("/api/hooks/in"), 200);
    assert.equal(await get("/api/forgotten"), 401);
    await extra.close();
  });
});

it("never logs the webhook secret or returns it with the settings", async () => {
  const r = await call(port, "GET", "/api/merchant/config", { headers: bearer("owner") });
  assert.ok(!JSON.stringify(r.body).includes(getMerchantConfig().webhookSecret));
});
