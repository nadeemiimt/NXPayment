import { getDb } from "../db/schema.js";
import { istDate, istHour, istWeekday } from "../lib/ist.js";
import { daysUntilExpiry } from "../lib/margin.js";
import { liveInsights, type LiveInsightsDto } from "./insights-llm.js";
import { getInsightsSettings } from "./insights-settings.js";

export interface InsightPattern {
  id: string;
  title: string;
  detail: string;
  metric?: string;
}

export interface InsightRecommendation {
  id: string;
  kind: "focus" | "deprioritize";
  title: string;
  reason: string;
}

export interface InsightsDto {
  from: string;
  to: string;
  shopId: string | null;
  patterns: InsightPattern[];
  recommendations: InsightRecommendation[];
  settings: {
    enabled: boolean;
    provider: string;
    model: string;
    keySet: boolean;
    keyLast4: string | null;
    ready: boolean;
  };
  ai: {
    state: "off" | "live" | "error";
    message: string;
    generatedAt: string | null;
    items: Array<{ id: string; kind: "focus" | "watch"; title: string; detail: string }>;
  };
}

interface PaymentLite {
  amount_paise: number;
  status: string;
  created_at: string;
}

function shopClause(shopId: string | null | undefined): { sql: string; params: string[] } {
  if (shopId) return { sql: " AND shop_id = ?", params: [shopId] };
  return { sql: "", params: [] };
}

/** With less than this, "your busiest hour" is only the hour someone tried the app. */
const MIN_PAYMENTS = 20;
const MIN_DAYS = 7;

const daysWithSales = (rows: PaymentLite[]) => new Set(rows.map((r) => istDate(new Date(r.created_at)))).size;
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

function addPaymentPatterns(
  rows: PaymentLite[],
  patterns: InsightPattern[],
  recommendations: InsightRecommendation[]
) {
  const total = rows.length;
  const paid = rows.filter((r) => r.status === "SUCCESS");
  const expired = rows.filter((r) => r.status === "EXPIRED").length;

  const hours = new Map<number, number>();
  for (const r of paid) hours.set(istHour(r.created_at), (hours.get(istHour(r.created_at)) ?? 0) + 1);
  const byCount = [...hours.entries()].sort((a, b) => b[1] - a[1]);
  const peak = byCount[0];
  const slow = byCount[byCount.length - 1];
  if (peak) {
    patterns.push({
      id: "peak_hour",
      title: "Busiest hour",
      detail: `Most sales start between ${hourLabel(peak[0])} and ${hourLabel((peak[0] + 1) % 24)}.`,
      metric: `${peak[1]} sales`,
    });
    recommendations.push({
      id: "focus_peak",
      kind: "focus",
      title: `Have help at the counter around ${hourLabel(peak[0])}`,
      reason: `${peak[1]} of your ${paid.length} sales came in that hour.`,
    });
  }
  if (peak && slow && slow[1] < peak[1]) {
    patterns.push({
      id: "slow_hour",
      title: "Quietest hour with sales",
      detail: `Few sales start around ${hourLabel(slow[0])}. A good time to count stock.`,
      metric: `${slow[1]} sales`,
    });
  }

  const isWeekend = (r: PaymentLite) => [0, 6].includes(istWeekday(r.created_at));
  const perDay = (list: PaymentLite[]) => (list.length ? list.length / daysWithSales(list) : 0);
  const weekend = perDay(paid.filter(isWeekend));
  const weekday = perDay(paid.filter((r) => !isWeekend(r)));
  if (weekend && weekday) {
    patterns.push({
      id: "weekday_weekend",
      title: "Weekdays and weekends",
      detail: `On days with sales: ${weekday.toFixed(1)} a day on weekdays, ${weekend.toFixed(1)} on weekends.`,
    });
    if (weekend > weekday * 1.3) {
      recommendations.push({
        id: "focus_weekend",
        kind: "focus",
        title: "Stock up before the weekend",
        reason: "Weekend days bring clearly more sales than weekdays.",
      });
    }
  }

  const amounts = new Map<number, number>();
  for (const r of paid) amounts.set(r.amount_paise, (amounts.get(r.amount_paise) ?? 0) + 1);
  const common = [...amounts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (common && common[1] >= 3) {
    patterns.push({
      id: "same_amount",
      title: "Most common amount",
      detail: `₹${(common[0] / 100).toFixed(2)} was paid ${common[1]} times. Two open payments of one amount look the same in your bank messages, so finish one first or add a note.`,
      metric: `${common[1]}×`,
    });
  }

  const timeoutRate = expired / total;
  patterns.push({
    id: "timeout_rate",
    title: "Ran out of time",
    detail: `${expired} of ${total} payments were not confirmed in time.`,
    metric: `${(timeoutRate * 100).toFixed(1)}%`,
  });
  if (timeoutRate >= 0.15) {
    recommendations.push({
      id: "focus_timeouts",
      kind: "focus",
      title: "Let fewer payments run out of time",
      reason: "Show the QR only when the customer is ready to pay, and confirm as soon as the money arrives.",
    });
  }
}

export async function buildInsights(opts: {
  from?: string;
  to?: string;
  shopId?: string | null;
  refresh?: boolean;
}): Promise<InsightsDto> {
  const to = opts.to ?? new Date().toISOString();
  const from =
    opts.from ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const shop = shopClause(opts.shopId);

  const rows = getDb()
    .prepare(
      `SELECT amount_paise, status, created_at FROM payments
       WHERE created_at >= ? AND created_at <= ?${shop.sql}`
    )
    .all(from, to, ...shop.params) as PaymentLite[];

  const patterns: InsightPattern[] = [];
  const recommendations: InsightRecommendation[] = [];

  const enoughData = rows.length >= MIN_PAYMENTS && daysWithSales(rows) >= MIN_DAYS;
  if (!enoughData) {
    patterns.push({
      id: "no_data",
      title: "Not enough payments yet",
      detail: `Patterns appear after about ${MIN_PAYMENTS} payments over ${MIN_DAYS} different days. A few sales say little about a shop.`,
      metric: `${rows.length} so far`,
    });
  } else {
    addPaymentPatterns(rows, patterns, recommendations);
  }

  // Pharmacy near-expiry (inventory flag for insights)
  const pharmacyShop = opts.shopId
    ? (getDb()
        .prepare(
          `SELECT business_type FROM shops WHERE id = ? AND deleted_at IS NULL`
        )
        .get(opts.shopId) as { business_type: string } | undefined)
    : (getDb()
        .prepare(
          `SELECT business_type FROM shops WHERE is_active = 1 AND deleted_at IS NULL LIMIT 1`
        )
        .get() as { business_type: string } | undefined);

  if (pharmacyShop?.business_type === "pharmacy") {
    const invSql = opts.shopId
      ? `SELECT name, expiry_date, qty FROM inventory_items
         WHERE deleted_at IS NULL AND shop_id = ? AND expiry_date IS NOT NULL AND expiry_date != ''`
      : `SELECT name, expiry_date, qty FROM inventory_items
         WHERE deleted_at IS NULL AND expiry_date IS NOT NULL AND expiry_date != ''`;
    const invRows = (
      opts.shopId
        ? getDb().prepare(invSql).all(opts.shopId)
        : getDb().prepare(invSql).all()
    ) as Array<{ name: string; expiry_date: string; qty: number }>;

    const near = invRows
      .map((r) => ({
        name: r.name,
        days: daysUntilExpiry(r.expiry_date),
        qty: r.qty,
      }))
      .filter((r) => r.days != null && r.days <= 60)
      .sort((a, b) => (a.days ?? 999) - (b.days ?? 999));

    if (near.length > 0) {
      const top = near.slice(0, 5);
      patterns.push({
        id: "pharmacy_near_expiry",
        title: "Expires within 60 days",
        detail: top
          .map(
            (t) =>
              `${t.name} (${t.days! < 0 ? "expired" : `${t.days}d`}${t.qty ? `, qty ${t.qty}` : ""})`
          )
          .join("; "),
        metric: `${near.length} items`,
      });
      recommendations.push({
        id: "focus_expiry_push",
        kind: "focus",
        title: "Sell items that expire soon first",
        reason: "They expire within 60 days. A small discount costs less than throwing them away.",
      });
      if (near.some((n) => (n.days ?? 0) < 0)) {
        recommendations.push({
          id: "deprioritize_expired",
          kind: "deprioritize",
          title: "Take expired items off the shelf",
          reason: "NXPayment refuses to sell them. Return or destroy them.",
        });
      }
    }
  }

  // Cap recommendations
  const focus = recommendations.filter((r) => r.kind === "focus").slice(0, 3);
  const deprioritize = recommendations.filter((r) => r.kind === "deprioritize").slice(0, 3);
  const trimmed = [...focus, ...deprioritize];

  const settings = getInsightsSettings();
  const ai: LiveInsightsDto = await liveInsights({
    from,
    to,
    shopId: opts.shopId,
    refresh: opts.refresh,
  });

  return {
    from,
    to,
    shopId: opts.shopId ?? null,
    patterns,
    recommendations: trimmed.slice(0, 6),
    settings,
    ai,
  };
}
