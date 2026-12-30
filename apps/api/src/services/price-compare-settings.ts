import { getDb } from "../db/schema.js";
import { deleteSecret, getSecret, secretStatus, setSecret } from "./secret-store.js";

export const PRICE_SEARCH_PROVIDERS = ["serpapi", "serper", "brave"] as const;
export type PriceSearchProvider = (typeof PRICE_SEARCH_PROVIDERS)[number];

export interface PriceCompareSettingsDto {
  enabled: boolean;
  provider: PriceSearchProvider;
  keySet: boolean;
  keyLast4: string | null;
  /** True only when the shop turned price check on and saved a key. */
  ready: boolean;
}

interface PriceCompareSettingsRow {
  enabled: number;
  provider: string;
}

const isProvider = (value: string): value is PriceSearchProvider =>
  (PRICE_SEARCH_PROVIDERS as readonly string[]).includes(value);

function ensureRow(): PriceCompareSettingsRow {
  const db = getDb();
  let row = db.prepare("SELECT enabled, provider FROM price_compare_settings WHERE id = 1").get() as
    | PriceCompareSettingsRow
    | undefined;
  if (!row) {
    db.prepare(
      `INSERT INTO price_compare_settings (id, enabled, provider, updated_at)
       VALUES (1, 0, 'serpapi', ?)`
    ).run(new Date().toISOString());
    row = db.prepare("SELECT enabled, provider FROM price_compare_settings WHERE id = 1").get() as PriceCompareSettingsRow;
  }
  return row;
}

export function getPriceCompareSettings(): PriceCompareSettingsDto {
  const row = ensureRow();
  const provider = isProvider(row.provider) ? row.provider : "serpapi";
  const key = secretStatus("PRICE_SEARCH_API_KEY");
  const enabled = row.enabled === 1;
  return {
    enabled,
    provider,
    keySet: key.set,
    keyLast4: key.last4,
    ready: enabled && key.set,
  };
}

/** The key stays on the server. Callers that search the web use this, never a route response. */
export function priceSearchApiKey(): string | null {
  return getSecret("PRICE_SEARCH_API_KEY");
}

export function updatePriceCompareSettings(input: {
  enabled?: boolean;
  provider?: string;
  apiKey?: string | null;
}): PriceCompareSettingsDto {
  const current = ensureRow();
  const provider = input.provider == null ? current.provider : input.provider;
  if (!isProvider(provider)) {
    throw Object.assign(new Error("Choose SerpAPI, Serper, or Brave."), { statusCode: 400 });
  }
  if (input.apiKey !== undefined) {
    const key = input.apiKey?.trim() ?? "";
    if (key) setSecret("PRICE_SEARCH_API_KEY", key);
    else deleteSecret("PRICE_SEARCH_API_KEY");
  }
  const enabled = input.enabled ?? current.enabled === 1;
  getDb()
    .prepare(`UPDATE price_compare_settings SET enabled = ?, provider = ?, updated_at = ? WHERE id = 1`)
    .run(enabled ? 1 : 0, provider, new Date().toISOString());
  return getPriceCompareSettings();
}
