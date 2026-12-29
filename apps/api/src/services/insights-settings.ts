import { getDb } from "../db/schema.js";
import { deleteSecret, getSecret, secretStatus, setSecret } from "./secret-store.js";

export const INSIGHTS_PROVIDERS = ["openai", "gemini", "groq"] as const;
export type InsightsProvider = (typeof INSIGHTS_PROVIDERS)[number];

export const DEFAULT_INSIGHTS_MODEL: Record<InsightsProvider, string> = {
  openai: "gpt-4o-mini",
  gemini: "gemini-2.5-flash",
  groq: "llama-3.3-70b-versatile",
};

export interface InsightsSettingsDto {
  enabled: boolean;
  provider: InsightsProvider;
  model: string;
  keySet: boolean;
  keyLast4: string | null;
  /** True only when the shop turned insights on and saved a key. */
  ready: boolean;
}

interface InsightsSettingsRow {
  enabled: number;
  provider: string;
  model: string | null;
}

const isProvider = (value: string): value is InsightsProvider =>
  (INSIGHTS_PROVIDERS as readonly string[]).includes(value);

function ensureRow(): InsightsSettingsRow {
  const db = getDb();
  let row = db.prepare("SELECT enabled, provider, model FROM insights_settings WHERE id = 1").get() as
    | InsightsSettingsRow
    | undefined;
  if (!row) {
    db.prepare(
      `INSERT INTO insights_settings (id, enabled, provider, model, updated_at)
       VALUES (1, 0, 'openai', NULL, ?)`
    ).run(new Date().toISOString());
    row = db.prepare("SELECT enabled, provider, model FROM insights_settings WHERE id = 1").get() as InsightsSettingsRow;
  }
  return row;
}

export function getInsightsSettings(): InsightsSettingsDto {
  const row = ensureRow();
  const provider = isProvider(row.provider) ? row.provider : "openai";
  const key = secretStatus("INSIGHTS_API_KEY");
  const enabled = row.enabled === 1;
  return {
    enabled,
    provider,
    model: row.model?.trim() || DEFAULT_INSIGHTS_MODEL[provider],
    keySet: key.set,
    keyLast4: key.last4,
    ready: enabled && key.set,
  };
}

/** The key stays on the server. Callers that talk to a model use this, never a route response. */
export function insightsApiKey(): string | null {
  return getSecret("INSIGHTS_API_KEY");
}

export function updateInsightsSettings(input: {
  enabled?: boolean;
  provider?: string;
  model?: string | null;
  apiKey?: string | null;
}): InsightsSettingsDto {
  const current = ensureRow();
  const provider = input.provider == null ? current.provider : input.provider;
  if (!isProvider(provider)) {
    throw Object.assign(new Error("Choose OpenAI, Gemini, or Groq."), { statusCode: 400 });
  }
  if (input.apiKey !== undefined) {
    const key = input.apiKey?.trim() ?? "";
    if (key) setSecret("INSIGHTS_API_KEY", key);
    else deleteSecret("INSIGHTS_API_KEY");
  }
  const enabled = input.enabled ?? current.enabled === 1;
  const model =
    input.model === undefined ? current.model : input.model?.trim() ? input.model.trim() : null;
  getDb()
    .prepare(
      `UPDATE insights_settings SET enabled = ?, provider = ?, model = ?, updated_at = ? WHERE id = 1`
    )
    .run(enabled ? 1 : 0, provider, model, new Date().toISOString());
  return getInsightsSettings();
}
