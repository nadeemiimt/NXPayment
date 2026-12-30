import { config } from "../config.js";
import { getInventoryItem } from "./inventory.js";
import {
  getPriceCompareSettings,
  priceSearchApiKey,
  type PriceSearchProvider,
} from "./price-compare-settings.js";

export interface PublicPrice {
  source: string;
  title: string;
  pricePaise: number;
  url: string | null;
}

export type PriceVerdict = "higher" | "lower" | "same";

export interface PriceCompareDto {
  state: "off" | "live" | "error";
  message: string;
  itemId: string;
  itemName: string;
  shopPricePaise: number | null;
  unitLabel: string;
  query: string;
  prices: PublicPrice[];
  typicalPaise: number | null;
  verdict: PriceVerdict | null;
  settings: ReturnType<typeof getPriceCompareSettings>;
}

type FetchLike = typeof fetch;

let fetchImpl: FetchLike = fetch;

export function setPriceCompareFetch(fn: FetchLike | null): void {
  fetchImpl = fn ?? fetch;
}

const OFF_MESSAGE =
  "Web price check is off. Turn it on and save a search provider and key to compare this item with public prices.";

const MAX_PRICES = 5;

/** Pull an Indian rupee amount out of a price string or a search snippet. */
export function parseInrPaise(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw * 100);
  }
  if (typeof raw !== "string") return null;
  const text = raw.replace(/,/g, "").trim();
  const match =
    /(?:₹|rs\.?|inr)\s*(\d+(?:\.\d{1,2})?)/i.exec(text) ??
    /^(\d+(?:\.\d{1,2})?)$/.exec(text);
  if (!match) return null;
  const rupees = Number(match[1]);
  if (!Number.isFinite(rupees) || rupees <= 0) return null;
  return Math.round(rupees * 100);
}

export function searchQueryFor(item: {
  name: string;
  sku: string | null;
  packSize: string | null;
}): string {
  return [item.name, item.packSize, item.sku].filter((part) => part && String(part).trim()).join(" ");
}

export function unitLabelFor(item: { saleMode: string; weightUnit: string | null }): string {
  return item.saleMode === "weight" ? item.weightUnit || "unit" : "piece";
}

function medianPaise(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

export function verdictFor(shopPaise: number, typicalPaise: number): PriceVerdict {
  const gap = Math.abs(shopPaise - typicalPaise);
  if (gap <= 1 || gap / typicalPaise <= 0.02) return "same";
  return shopPaise > typicalPaise ? "higher" : "lower";
}

function verdictMessage(verdict: PriceVerdict): string {
  if (verdict === "higher") return "Your price is higher than these public prices.";
  if (verdict === "lower") return "Your price is lower than these public prices.";
  return "Your price is about the same as these public prices.";
}

function takePrices(rows: PublicPrice[]): PublicPrice[] {
  const seen = new Set<string>();
  const out: PublicPrice[] = [];
  for (const row of rows) {
    if (row.pricePaise <= 0) continue;
    const key = `${row.source}|${row.pricePaise}|${row.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
    if (out.length >= MAX_PRICES) break;
  }
  return out;
}

function sourceName(value: unknown, fallback: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  return text.slice(0, 80) || fallback;
}

async function readJson(res: Response): Promise<unknown> {
  if (!res.ok) throw new Error(`The search provider answered ${res.status}.`);
  return res.json();
}

async function searchSerpapi(key: string, query: string): Promise<PublicPrice[]> {
  const url = new URL(config.serpapiUrl);
  url.searchParams.set("engine", "google_shopping");
  url.searchParams.set("q", query);
  url.searchParams.set("api_key", key);
  url.searchParams.set("gl", "in");
  url.searchParams.set("hl", "en");
  url.searchParams.set("num", "10");
  const body = (await readJson(
    await fetchImpl(url, { signal: AbortSignal.timeout(15_000) })
  )) as {
    shopping_results?: Array<{
      title?: string;
      source?: string;
      price?: string;
      extracted_price?: number;
      link?: string;
    }>;
  };
  return takePrices(
    (body.shopping_results ?? []).flatMap((row) => {
      const pricePaise = parseInrPaise(row.extracted_price) ?? parseInrPaise(row.price);
      if (pricePaise == null) return [];
      return [
        {
          source: sourceName(row.source, "Google Shopping"),
          title: sourceName(row.title, query),
          pricePaise,
          url: typeof row.link === "string" ? row.link : null,
        },
      ];
    })
  );
}

async function searchSerper(key: string, query: string): Promise<PublicPrice[]> {
  const body = (await readJson(
    await fetchImpl(config.serperUrl, {
      method: "POST",
      headers: { "X-API-KEY": key, "Content-Type": "application/json" },
      body: JSON.stringify({ q: query, gl: "in", hl: "en" }),
      signal: AbortSignal.timeout(15_000),
    })
  )) as {
    shopping?: Array<{ title?: string; source?: string; price?: string; link?: string }>;
  };
  return takePrices(
    (body.shopping ?? []).flatMap((row) => {
      const pricePaise = parseInrPaise(row.price);
      if (pricePaise == null) return [];
      return [
        {
          source: sourceName(row.source, "Google Shopping"),
          title: sourceName(row.title, query),
          pricePaise,
          url: typeof row.link === "string" ? row.link : null,
        },
      ];
    })
  );
}

async function searchBrave(key: string, query: string): Promise<PublicPrice[]> {
  const url = new URL(config.braveSearchUrl);
  url.searchParams.set("q", `${query} price`);
  url.searchParams.set("country", "IN");
  url.searchParams.set("search_lang", "en");
  url.searchParams.set("count", "10");
  const body = (await readJson(
    await fetchImpl(url, {
      headers: { Accept: "application/json", "X-Subscription-Token": key },
      signal: AbortSignal.timeout(15_000),
    })
  )) as {
    web?: {
      results?: Array<{
        title?: string;
        description?: string;
        url?: string;
        profile?: { name?: string };
        meta_url?: { hostname?: string };
      }>;
    };
  };
  return takePrices(
    (body.web?.results ?? []).flatMap((row) => {
      const pricePaise = parseInrPaise(`${row.title ?? ""} ${row.description ?? ""}`);
      if (pricePaise == null) return [];
      const host = row.meta_url?.hostname || (row.url ? safeHost(row.url) : "");
      return [
        {
          source: sourceName(row.profile?.name || host, "Web"),
          title: sourceName(row.title, query),
          pricePaise,
          url: typeof row.url === "string" ? row.url : null,
        },
      ];
    })
  );
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

async function searchPublicPrices(
  provider: PriceSearchProvider,
  key: string,
  query: string
): Promise<PublicPrice[]> {
  if (provider === "serper") return searchSerper(key, query);
  if (provider === "brave") return searchBrave(key, query);
  return searchSerpapi(key, query);
}

export async function compareItemPrice(itemId: string): Promise<PriceCompareDto> {
  const item = getInventoryItem(itemId);
  if (!item) throw Object.assign(new Error("Item not found"), { statusCode: 404 });

  const settings = getPriceCompareSettings();
  const unitLabel = unitLabelFor(item);
  const query = searchQueryFor(item);
  const base = {
    itemId: item.id,
    itemName: item.name,
    shopPricePaise: item.unitPricePaise,
    unitLabel,
    query,
    prices: [] as PublicPrice[],
    typicalPaise: null as number | null,
    verdict: null as PriceVerdict | null,
    settings,
  };

  const key = priceSearchApiKey();
  if (!settings.enabled || !key) {
    return { ...base, state: "off", message: OFF_MESSAGE };
  }

  if (item.unitPricePaise == null) {
    return {
      ...base,
      state: "error",
      message: "This item has no selling price to compare.",
    };
  }

  try {
    const prices = await searchPublicPrices(settings.provider, key, query);
    if (prices.length === 0) {
      return {
        ...base,
        state: "live",
        message: "No public prices were found for this item.",
      };
    }
    const typicalPaise = medianPaise(prices.map((p) => p.pricePaise));
    const verdict = typicalPaise == null ? null : verdictFor(item.unitPricePaise, typicalPaise);
    return {
      ...base,
      state: "live",
      message: verdict ? verdictMessage(verdict) : "Public prices for a similar product.",
      prices,
      typicalPaise,
      verdict,
    };
  } catch (err) {
    return {
      ...base,
      state: "error",
      message: err instanceof Error ? err.message : "Could not look up public prices.",
    };
  }
}
