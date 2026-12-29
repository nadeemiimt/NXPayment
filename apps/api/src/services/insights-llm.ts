import { config } from "../config.js";
import { getDb } from "../db/schema.js";
import { daysUntilExpiry } from "../lib/margin.js";
import { istHour } from "../lib/ist.js";
import {
  getInsightsSettings,
  insightsApiKey,
  type InsightsProvider,
} from "./insights-settings.js";

export interface LiveInsight {
  id: string;
  kind: "focus" | "watch";
  title: string;
  detail: string;
}

export interface LiveInsightsDto {
  state: "off" | "live" | "error";
  message: string;
  generatedAt: string | null;
  items: LiveInsight[];
}

export interface ShopSnapshot {
  shopId: string | null;
  from: string;
  to: string;
  sales: {
    payments: number;
    paid: number;
    expired: number;
    rejected: number;
    salesPaise: number;
    cashPaise: number;
    upiPaise: number;
    peakHour: string | null;
  };
  inventory: {
    items: number;
    lowStock: Array<{ name: string; qty: number }>;
    billMismatches: number;
    nearExpiry: Array<{ name: string; days: number; qty: number }>;
  };
}

type FetchLike = typeof fetch;

let fetchImpl: FetchLike = fetch;
const cache = new Map<string, { at: number; value: LiveInsightsDto }>();

export function setInsightsFetch(fn: FetchLike | null): void {
  fetchImpl = fn ?? fetch;
}

export function clearInsightsCache(): void {
  cache.clear();
}

const OFF_MESSAGE =
  "AI insights are off. Turn them on and add a provider and key to get live suggestions from this shop's sales and stock.";

export function shopSnapshot(opts: { from: string; to: string; shopId?: string | null }): ShopSnapshot {
  const shop = opts.shopId ? { sql: " AND shop_id = ?", params: [opts.shopId] } : { sql: "", params: [] as string[] };
  const payments = getDb()
    .prepare(
      `SELECT amount_paise, status, created_at, method FROM payments
       WHERE created_at >= ? AND created_at <= ?${shop.sql}`
    )
    .all(opts.from, opts.to, ...shop.params) as Array<{
    amount_paise: number;
    status: string;
    created_at: string;
    method: string | null;
  }>;

  const paid = payments.filter((p) => p.status === "SUCCESS");
  const hours = new Map<number, number>();
  for (const row of paid) hours.set(istHour(row.created_at), (hours.get(istHour(row.created_at)) ?? 0) + 1);
  const peak = [...hours.entries()].sort((a, b) => b[1] - a[1])[0];
  const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

  const invSql = opts.shopId
    ? `SELECT name, qty, expiry_date, purchase_bill_amount_paise, bulk_cost_paise
       FROM inventory_items WHERE deleted_at IS NULL AND shop_id = ?`
    : `SELECT name, qty, expiry_date, purchase_bill_amount_paise, bulk_cost_paise
       FROM inventory_items WHERE deleted_at IS NULL`;
  const items = (
    opts.shopId ? getDb().prepare(invSql).all(opts.shopId) : getDb().prepare(invSql).all()
  ) as Array<{
    name: string;
    qty: number;
    expiry_date: string | null;
    purchase_bill_amount_paise: number | null;
    bulk_cost_paise: number | null;
  }>;

  const lowStock = items
    .filter((item) => item.qty <= 5)
    .sort((a, b) => a.qty - b.qty)
    .slice(0, 8)
    .map((item) => ({ name: item.name, qty: item.qty }));

  const nearExpiry = items
    .map((item) => ({
      name: item.name,
      days: item.expiry_date ? daysUntilExpiry(item.expiry_date) : null,
      qty: item.qty,
    }))
    .filter((item): item is { name: string; days: number; qty: number } => item.days != null && item.days <= 60)
    .sort((a, b) => a.days - b.days)
    .slice(0, 8);

  return {
    shopId: opts.shopId ?? null,
    from: opts.from,
    to: opts.to,
    sales: {
      payments: payments.length,
      paid: paid.length,
      expired: payments.filter((p) => p.status === "EXPIRED").length,
      rejected: payments.filter((p) => p.status === "FAILED" || p.status === "CANCELLED").length,
      salesPaise: paid.reduce((sum, p) => sum + p.amount_paise, 0),
      cashPaise: paid.filter((p) => p.method === "cash").reduce((sum, p) => sum + p.amount_paise, 0),
      upiPaise: paid.filter((p) => p.method !== "cash").reduce((sum, p) => sum + p.amount_paise, 0),
      peakHour: peak ? hourLabel(peak[0]) : null,
    },
    inventory: {
      items: items.length,
      lowStock,
      billMismatches: items.filter(
        (item) =>
          item.purchase_bill_amount_paise != null &&
          item.bulk_cost_paise != null &&
          item.purchase_bill_amount_paise !== item.bulk_cost_paise
      ).length,
      nearExpiry,
    },
  };
}

function promptFor(snapshot: ShopSnapshot): string {
  return [
    "You advise a small shop. Use only the JSON figures below.",
    "Do not invent sales, stock, or customer names. Do not mention UPI IDs, passwords, or keys.",
    "Reply with JSON only: {\"insights\":[{\"kind\":\"focus\"|\"watch\",\"title\":\"...\",\"detail\":\"...\"}]}",
    "Give 3 to 5 short actions the owner can take today.",
    JSON.stringify(snapshot),
  ].join("\n");
}

function parseInsights(raw: string): LiveInsight[] {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The model did not return insights.");
  const parsed = JSON.parse(raw.slice(start, end + 1)) as {
    insights?: Array<{ kind?: string; title?: string; detail?: string }>;
  };
  const items = (parsed.insights ?? [])
    .filter((row) => row.title && row.detail)
    .slice(0, 5)
    .map((row, i) => ({
      id: `live_${i + 1}`,
      kind: row.kind === "watch" ? ("watch" as const) : ("focus" as const),
      title: String(row.title).slice(0, 120),
      detail: String(row.detail).slice(0, 400),
    }));
  if (items.length === 0) throw new Error("The model did not return insights.");
  return items;
}

async function callOpenAiCompatible(
  baseUrl: string,
  key: string,
  model: string,
  prompt: string
): Promise<string> {
  const res = await fetchImpl(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: "system", content: "You write short shop advice as JSON." },
        { role: "user", content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`The insights provider answered ${res.status}.`);
  const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return body.choices?.[0]?.message?.content ?? "";
}

async function callGemini(key: string, model: string, prompt: string): Promise<string> {
  const url = `${config.insightsGeminiUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`The insights provider answered ${res.status}.`);
  const body = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

async function askModel(provider: InsightsProvider, key: string, model: string, prompt: string): Promise<string> {
  if (provider === "gemini") return callGemini(key, model, prompt);
  const base = provider === "groq" ? config.insightsGroqUrl : config.insightsOpenaiUrl;
  return callOpenAiCompatible(base, key, model, prompt);
}

export async function liveInsights(opts: {
  from: string;
  to: string;
  shopId?: string | null;
  refresh?: boolean;
}): Promise<LiveInsightsDto> {
  const settings = getInsightsSettings();
  const key = insightsApiKey();
  if (!settings.enabled || !key) {
    return { state: "off", message: OFF_MESSAGE, generatedAt: null, items: [] };
  }

  const cacheKey = `${opts.shopId ?? "all"}:${opts.from}:${opts.to}`;
  const hit = cache.get(cacheKey);
  if (!opts.refresh && hit && Date.now() - hit.at < config.insightsCacheMs) return hit.value;

  try {
    const snapshot = shopSnapshot(opts);
    const raw = await askModel(settings.provider, key, settings.model, promptFor(snapshot));
    const value: LiveInsightsDto = {
      state: "live",
      message: "Live suggestions from this shop's sales and stock.",
      generatedAt: new Date().toISOString(),
      items: parseInsights(raw),
    };
    cache.set(cacheKey, { at: Date.now(), value });
    return value;
  } catch (err) {
    return {
      state: "error",
      message: err instanceof Error ? err.message : "Could not get live insights.",
      generatedAt: null,
      items: [],
    };
  }
}
