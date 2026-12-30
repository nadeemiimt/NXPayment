import { getDb } from "../db/schema.js";
import { deleteSecret, getSecret, secretStatus, setSecret } from "./secret-store.js";

export interface PriceCompareSettingsDto {
  enabled: boolean;
  keySet: boolean;
  keyLast4: string | null;
  /** True only when the shop turned price check on and saved a Gemini key. */
  ready: boolean;
}

interface PriceCompareSettingsRow {
  enabled: number;
}

function ensureRow(): PriceCompareSettingsRow {
  const db = getDb();
  let row = db.prepare("SELECT enabled FROM price_compare_settings WHERE id = 1").get() as
    | PriceCompareSettingsRow
    | undefined;
  if (!row) {
    db.prepare(
      `INSERT INTO price_compare_settings (id, enabled, provider, updated_at)
       VALUES (1, 0, 'gemini', ?)`
    ).run(new Date().toISOString());
    row = db.prepare("SELECT enabled FROM price_compare_settings WHERE id = 1").get() as PriceCompareSettingsRow;
  }
  return row;
}

export function getPriceCompareSettings(): PriceCompareSettingsDto {
  const row = ensureRow();
  const key = secretStatus("PRICE_COMPARE_API_KEY");
  const enabled = row.enabled === 1;
  return {
    enabled,
    keySet: key.set,
    keyLast4: key.last4,
    ready: enabled && key.set,
  };
}

/** The key stays on the server. Callers that ask Gemini use this, never a route response. */
export function priceCompareApiKey(): string | null {
  return getSecret("PRICE_COMPARE_API_KEY");
}

export function updatePriceCompareSettings(input: {
  enabled?: boolean;
  apiKey?: string | null;
}): PriceCompareSettingsDto {
  const current = ensureRow();
  if (input.apiKey !== undefined) {
    const key = input.apiKey?.trim() ?? "";
    if (key) setSecret("PRICE_COMPARE_API_KEY", key);
    else deleteSecret("PRICE_COMPARE_API_KEY");
  }
  const enabled = input.enabled ?? current.enabled === 1;
  getDb()
    .prepare(`UPDATE price_compare_settings SET enabled = ?, provider = 'gemini', updated_at = ? WHERE id = 1`)
    .run(enabled ? 1 : 0, new Date().toISOString());
  return getPriceCompareSettings();
}
