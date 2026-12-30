import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { config } from "../src/config.js";
import { getDb, resetDbForTests } from "../src/db/schema.js";
import { buildApp } from "../src/app.js";
import { claimOwner, createSession, isClaimed, resolveSession } from "../src/services/auth.js";
import { createInventoryItem } from "../src/services/inventory.js";
import { getActiveShop } from "../src/services/shops.js";

// @ts-expect-error plain JavaScript, shared with the Playwright tests
import { startMockProviders } from "../../../e2e/mock-providers.mjs";

for (const key of [
  "GMAIL_CLIENT_ID",
  "GMAIL_CLIENT_SECRET",
  "GMAIL_REFRESH_TOKEN",
  "WHATSAPP_TOKEN",
  "WHATSAPP_PHONE_ID",
  "WEBHOOK_SECRET",
  "ADMIN_TOKEN",
  "SECRETS_KEY",
  "PRICE_COMPARE_API_KEY",
]) {
  delete process.env[key];
}

const settings = config as { -readonly [K in keyof typeof config]: (typeof config)[K] };
settings.webhookUrl = "";
settings.webhookSecret = "";
settings.legacyAdminToken = "";
settings.secretsKey = "";
export { settings };

export function freshDb(fixture?: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nxp-"));
  const file = path.join(dir, "shop.sqlite");
  if (fixture) {
    const db = new Database(file);
    db.exec(fs.readFileSync(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
    db.close();
  }
  return { dir, file, db: resetDbForTests(file) };
}

export interface MockProviders {
  base: string;
  sent: any[];
  addMail(mail: { from: string; body?: string; html?: string; auth?: string; at?: number }): void;
  endAccess(): void;
  close(): Promise<void>;
}

export async function useMockProviders(): Promise<MockProviders> {
  const mock = await startMockProviders();
  settings.googleAuthUrl = mock.env.GOOGLE_AUTH_URL;
  settings.googleTokenUrl = mock.env.GOOGLE_TOKEN_URL;
  settings.gmailApiUrl = mock.env.GMAIL_API_URL;
  settings.metaGraphUrl = mock.env.META_GRAPH_URL;
  return mock;
}

const OWNER_PASSWORD = "test-password-1";

/** The real app, with an owner login created on the first call after each fresh database. */
export async function testApp() {
  const logs: string[] = [];
  const app = await buildApp({
    logger: { level: "info", stream: { write: (line: string) => void logs.push(line) } },
  });
  let token = "";

  function authToken() {
    if (!isClaimed()) claimOwner(OWNER_PASSWORD);
    if (token && resolveSession(token)) return token;
    token = createSession("owner", "Shop computer").token;
    return token;
  }

  async function call(
    method: "GET" | "POST" | "PUT" | "DELETE",
    url: string,
    body?: unknown,
    extra?: { headers?: Record<string, string>; auth?: boolean } | Record<string, string>
  ) {
    const opts =
      extra && ("headers" in extra || "auth" in extra)
        ? (extra as { headers?: Record<string, string>; auth?: boolean })
        : { headers: extra as Record<string, string> | undefined };
    const headers: Record<string, string> = {
      origin: "http://127.0.0.1:4321",
      ...(opts.auth === false ? {} : { authorization: `Bearer ${authToken()}` }),
      ...opts.headers,
    };
    const res = await app.inject({
      method,
      url,
      headers,
      ...(body === undefined ? {} : { payload: body as object }),
    });
    return { status: res.statusCode, body: res.body ? tryJson(res.body) : null, headers: res.headers };
  }

  return { app, call, logs, token: authToken };
}

function tryJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function setPayment(id: string, fields: Record<string, string>) {
  const sets = Object.keys(fields)
    .map((k) => `${k} = @${k}`)
    .join(", ");
  getDb()
    .prepare(`UPDATE payments SET ${sets} WHERE id = @id`)
    .run({ id, ...fields });
}

export const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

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
  getDb().prepare("UPDATE payments SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(paymentId);
}
