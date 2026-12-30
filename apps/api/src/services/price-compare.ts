import { config } from "../config.js";
import { getInventoryItem } from "./inventory.js";
import { getPriceCompareSettings, priceCompareApiKey } from "./price-compare-settings.js";

export interface PublicPrice {
  source: string;
  title: string;
  pricePaise: number;
  url: string | null;
}

export type PriceVerdict = "higher" | "lower" | "same";

export interface PriceCompareLocation {
  latitude: number;
  longitude: number;
}

export interface PriceCompareDto {
  state: "off" | "live" | "error";
  message: string;
  itemId: string;
  itemName: string;
  shopPricePaise: number | null;
  unitLabel: string;
  query: string;
  locationUsed: boolean;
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
  "Web price check is off. Turn it on and save a Gemini key to compare this item with public prices.";

const MAX_PRICES = 5;
const LOCATION_UNUSED = "Location was not used.";

/** Pull an Indian rupee amount out of a price string or a model field. */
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

export function parseLocation(input: {
  latitude?: unknown;
  longitude?: unknown;
}): PriceCompareLocation | null {
  const latitude = Number(input.latitude);
  const longitude = Number(input.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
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

function promptFor(query: string, unitLabel: string, location: PriceCompareLocation | null): string {
  const place = location
    ? `The shop is near latitude ${location.latitude.toFixed(5)}, longitude ${location.longitude.toFixed(5)}. Prefer public prices from shops and websites near that place.`
    : "The device location was not available. Look up public prices for this product by name only.";
  return [
    "You look up current public selling prices for a shop in India.",
    "Use Google Search through this Gemini request. Do not invent prices.",
    "Do not scrape websites yourself beyond the search tool.",
    place,
    `Product: ${query}. Price is per ${unitLabel}, in Indian rupees.`,
    'Reply with JSON only: {"prices":[{"source":"shop or site name","title":"listing name","priceRupees":12.5}]}',
    "Give 3 to 5 current public prices for the same or a similar product.",
  ].join("\n");
}

export function parseGeminiPrices(raw: string, query: string): PublicPrice[] {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Gemini did not return public prices.");
  let parsed: {
    prices?: Array<{ source?: string; title?: string; priceRupees?: unknown; price?: unknown }>;
  };
  try {
    parsed = JSON.parse(raw.slice(start, end + 1)) as typeof parsed;
  } catch {
    throw new Error("Gemini did not return public prices.");
  }
  return takePrices(
    (parsed.prices ?? []).flatMap((row) => {
      const pricePaise = parseInrPaise(row.priceRupees) ?? parseInrPaise(row.price);
      if (pricePaise == null) return [];
      return [
        {
          source: sourceName(row.source, "Web"),
          title: sourceName(row.title, query),
          pricePaise,
          url: null,
        },
      ];
    })
  );
}

async function askGemini(
  key: string,
  query: string,
  unitLabel: string,
  location: PriceCompareLocation | null
): Promise<PublicPrice[]> {
  const url = `${config.geminiApiUrl}/models/${encodeURIComponent(config.geminiModel)}:generateContent`;
  const res = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: promptFor(query, unitLabel, location) }] }],
      tools: [{ google_search: {} }],
      ...(location
        ? {
            toolConfig: {
              retrievalConfig: {
                latLng: { latitude: location.latitude, longitude: location.longitude },
              },
            },
          }
        : {}),
      generationConfig: { temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Gemini answered ${res.status}.`);
  const body = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  return parseGeminiPrices(text, query);
}

function withLocationNote(message: string, locationUsed: boolean): string {
  return locationUsed ? message : `${message} ${LOCATION_UNUSED}`;
}

export async function compareItemPrice(
  itemId: string,
  locationInput: { latitude?: unknown; longitude?: unknown } = {}
): Promise<PriceCompareDto> {
  const item = getInventoryItem(itemId);
  if (!item) throw Object.assign(new Error("Item not found"), { statusCode: 404 });

  const settings = getPriceCompareSettings();
  const unitLabel = unitLabelFor(item);
  const query = searchQueryFor(item);
  const location = parseLocation(locationInput);
  const locationUsed = location != null;
  const base = {
    itemId: item.id,
    itemName: item.name,
    shopPricePaise: item.unitPricePaise,
    unitLabel,
    query,
    locationUsed,
    prices: [] as PublicPrice[],
    typicalPaise: null as number | null,
    verdict: null as PriceVerdict | null,
    settings,
  };

  const key = priceCompareApiKey();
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
    const prices = await askGemini(key, query, unitLabel, location);
    if (prices.length === 0) {
      return {
        ...base,
        state: "live",
        message: withLocationNote("No public prices were found for this item.", locationUsed),
      };
    }
    const typicalPaise = medianPaise(prices.map((p) => p.pricePaise));
    const verdict = typicalPaise == null ? null : verdictFor(item.unitPricePaise, typicalPaise);
    return {
      ...base,
      state: "live",
      message: withLocationNote(
        verdict ? verdictMessage(verdict) : "Public prices for a similar product.",
        locationUsed
      ),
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
