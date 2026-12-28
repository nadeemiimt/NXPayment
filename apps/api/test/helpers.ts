import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import Fastify from "fastify";
// @ts-expect-error plain JavaScript, shared with the Playwright tests
import { startMockProviders } from "../../../e2e/mock-providers.mjs";
import { config } from "../src/config.js";
import { getDb, resetDbForTests } from "../src/db/schema.js";
import { merchantRoutes } from "../src/routes/merchant.js";
import { autoConfirmRoutes } from "../src/routes/auto-confirm.js";
import { paymentRoutes } from "../src/routes/payments.js";
import { verifiedCallerRoutes } from "../src/routes/verified-callers.js";

for (const key of [
  "GMAIL_CLIENT_ID",
  "GMAIL_CLIENT_SECRET",
  "GMAIL_REFRESH_TOKEN",
  "WHATSAPP_TOKEN",
  "WHATSAPP_PHONE_ID",
]) {
  delete process.env[key];
}

const settings = config as { -readonly [K in keyof typeof config]: (typeof config)[K] };
settings.webhookUrl = "";

export { settings };

export function freshDb(fixture?: string) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "nxp-test-")), "nxpayment.sqlite");
  if (fixture) {
    const db = new Database(file);
    db.exec(fs.readFileSync(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
    db.close();
  }
  return { file, db: resetDbForTests(file) };
}

export interface MockProviders {
  base: string;
  sent: Array<Record<string, any>>;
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

/** The restored routes on a real Fastify app. `logs` collects everything it would have logged. */
export async function testApp() {
  const logs: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void logs.push(line) } } });
  await app.register(paymentRoutes);
  await app.register(merchantRoutes);
  await app.register(autoConfirmRoutes);
  await app.register(verifiedCallerRoutes);
  await app.ready();

  async function call(method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: unknown, headers = {}) {
    const res = await app.inject({ method, url, headers, ...(body === undefined ? {} : { payload: body as object }) });
    return { status: res.statusCode, body: res.body ? tryJson(res.body) : null, headers: res.headers };
  }
  return { app, call, logs };
}

function tryJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function setPayment(id: string, fields: Record<string, string>) {
  const sets = Object.keys(fields).map((k) => `${k} = @${k}`).join(", ");
  getDb().prepare(`UPDATE payments SET ${sets} WHERE id = @id`).run({ id, ...fields });
}

export const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
