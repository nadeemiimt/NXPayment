import { getDb } from "../db/schema.js";
import { encryptSecret, last4, tryDecryptSecret } from "../lib/secrets.js";

/** Secrets a merchant can save. The same names work as environment variables. */
export type SecretKey =
  | "GMAIL_CLIENT_ID"
  | "GMAIL_CLIENT_SECRET"
  | "GMAIL_REFRESH_TOKEN"
  | "WHATSAPP_TOKEN"
  | "WHATSAPP_PHONE_ID"
  | "WHATSAPP_TEMPLATE_NAME"
  | "WHATSAPP_TEMPLATE_LANG"
  | "WEBHOOK_SECRET"
  | "PRICE_COMPARE_API_KEY";

export interface SecretStatus {
  set: boolean;
  last4: string | null;
  source: "saved" | "env" | "none";
}

interface SecretRow {
  value_enc: string;
  last4: string | null;
}

function readRow(key: SecretKey): SecretRow | undefined {
  return getDb().prepare(`SELECT value_enc, last4 FROM merchant_secrets WHERE key = ?`).get(key) as
    | SecretRow
    | undefined;
}

/** Saved value first, then the environment. Never log or return this from a route. */
export function getSecret(key: SecretKey): string | null {
  return tryDecryptSecret(readRow(key)?.value_enc) || process.env[key]?.trim() || null;
}

/** A saved value exists but neither the current key nor the old admin token can read it. */
export function secretUnreadable(key: SecretKey): boolean {
  const row = readRow(key);
  if (!row) return false;
  return tryDecryptSecret(row.value_enc) == null && !process.env[key]?.trim();
}

export function setSecret(key: SecretKey, value: string): void {
  const plain = value.trim();
  if (!plain) throw new Error(`${key} is empty`);
  getDb()
    .prepare(
      `INSERT INTO merchant_secrets (key, value_enc, last4, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value_enc = excluded.value_enc, last4 = excluded.last4, updated_at = excluded.updated_at`
    )
    .run(key, encryptSecret(plain), last4(plain), new Date().toISOString());
}

export function deleteSecret(...keys: SecretKey[]): void {
  const stmt = getDb().prepare(`DELETE FROM merchant_secrets WHERE key = ?`);
  for (const key of keys) stmt.run(key);
}

export function secretStatus(key: SecretKey): SecretStatus {
  const saved = tryDecryptSecret(readRow(key)?.value_enc);
  if (saved) return { set: true, last4: last4(saved) || null, source: "saved" };
  const env = process.env[key]?.trim();
  if (env) return { set: true, last4: last4(env) || null, source: "env" };
  return { set: false, last4: null, source: "none" };
}
