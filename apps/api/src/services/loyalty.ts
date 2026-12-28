import { nanoid } from "nanoid";
import { getDb } from "../db/schema.js";
import {
  DEFAULT_LOYALTY_RULES,
  applyRedeem,
  earnPoints,
  pointsNeededForDiscount,
  stampProgress,
  tierFromLifetimeSpend,
  type LoyaltyRules,
  type LoyaltyTier,
} from "../lib/loyalty-math.js";
import {
  generateNextBestOffer,
  type NextBestOffer,
} from "../lib/loyalty-offers.js";

export interface LoyaltyRulesDto extends LoyaltyRules {
  updatedAt: string;
}

export interface LoyaltyCustomerDto {
  id: string;
  phone: string;
  name: string | null;
  points: number;
  lifetimeSpendPaise: number;
  visitCount: number;
  lastPurchaseAt: string | null;
  tier: LoyaltyTier;
  stamp: { visits: number; required: number; rewardReady: boolean };
  daysSinceLastPurchase: number | null;
  createdAt: string;
  updatedAt: string;
}

interface CustomerRow {
  id: string;
  phone: string;
  name: string | null;
  points: number;
  lifetime_spend_paise: number;
  visit_count: number;
  last_purchase_at: string | null;
  tier: string;
  created_at: string;
  updated_at: string;
}

function rulesFromRow(row: {
  points_per_rupee: number;
  paise_per_point_redeem: number;
  silver_threshold_paise: number;
  gold_threshold_paise: number;
  stamp_visits_required: number;
  stamp_reward_paise: number;
  updated_at: string;
}): LoyaltyRulesDto {
  return {
    pointsPerRupee: row.points_per_rupee,
    paisePerPointRedeem: row.paise_per_point_redeem,
    silverThresholdPaise: row.silver_threshold_paise,
    goldThresholdPaise: row.gold_threshold_paise,
    stampVisitsRequired: row.stamp_visits_required,
    stampRewardPaise: row.stamp_reward_paise,
    updatedAt: row.updated_at,
  };
}

export function getLoyaltyRules(): LoyaltyRulesDto {
  const row = getDb().prepare("SELECT * FROM loyalty_rules WHERE id = 1").get() as
    | Parameters<typeof rulesFromRow>[0]
    | undefined;
  if (!row) {
    return { ...DEFAULT_LOYALTY_RULES, updatedAt: new Date().toISOString() };
  }
  return rulesFromRow(row);
}

export function updateLoyaltyRules(
  input: Partial<LoyaltyRules>
): LoyaltyRulesDto {
  const current = getLoyaltyRules();
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `UPDATE loyalty_rules SET
        points_per_rupee = ?, paise_per_point_redeem = ?,
        silver_threshold_paise = ?, gold_threshold_paise = ?,
        stamp_visits_required = ?, stamp_reward_paise = ?, updated_at = ?
       WHERE id = 1`
    )
    .run(
      input.pointsPerRupee ?? current.pointsPerRupee,
      input.paisePerPointRedeem ?? current.paisePerPointRedeem,
      input.silverThresholdPaise ?? current.silverThresholdPaise,
      input.goldThresholdPaise ?? current.goldThresholdPaise,
      input.stampVisitsRequired ?? current.stampVisitsRequired,
      input.stampRewardPaise ?? current.stampRewardPaise,
      now
    );
  return getLoyaltyRules();
}

function toCustomer(row: CustomerRow): LoyaltyCustomerDto {
  const rules = getLoyaltyRules();
  const last = row.last_purchase_at;
  const daysSinceLastPurchase = last
    ? Math.floor((Date.now() - new Date(last).getTime()) / (24 * 60 * 60 * 1000))
    : null;
  return {
    id: row.id,
    phone: row.phone,
    name: row.name,
    points: row.points,
    lifetimeSpendPaise: row.lifetime_spend_paise,
    visitCount: row.visit_count,
    lastPurchaseAt: row.last_purchase_at,
    tier: (row.tier as LoyaltyTier) || "none",
    stamp: stampProgress(row.visit_count, rules),
    daysSinceLastPurchase,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listCustomers(opts?: {
  q?: string;
  limit?: number;
}): LoyaltyCustomerDto[] {
  const limit = Math.min(500, Math.max(1, Math.trunc(opts?.limit ?? 100) || 100));
  const q = opts?.q?.trim();
  let rows: CustomerRow[];
  if (q) {
    rows = getDb()
      .prepare(
        `SELECT * FROM loyalty_customers
         WHERE deleted_at IS NULL AND (phone LIKE ? OR IFNULL(name,'') LIKE ?)
         ORDER BY CASE WHEN last_purchase_at IS NULL THEN 1 ELSE 0 END,
                  last_purchase_at DESC, created_at DESC
         LIMIT ?`
      )
      .all(`%${q}%`, `%${q}%`, limit) as CustomerRow[];
  } else {
    rows = getDb()
      .prepare(
        `SELECT * FROM loyalty_customers WHERE deleted_at IS NULL
         ORDER BY CASE WHEN last_purchase_at IS NULL THEN 1 ELSE 0 END,
                  last_purchase_at DESC, created_at DESC LIMIT ?`
      )
      .all(limit) as CustomerRow[];
  }
  return rows.map(toCustomer);
}

export function getCustomer(id: string): LoyaltyCustomerDto | null {
  const row = getDb()
    .prepare(`SELECT * FROM loyalty_customers WHERE id = ? AND deleted_at IS NULL`)
    .get(id) as CustomerRow | undefined;
  return row ? toCustomer(row) : null;
}

export function findCustomerByPhone(phone: string): LoyaltyCustomerDto | null {
  const normalized = phone.replace(/\s+/g, "").trim();
  const row = getDb()
    .prepare(
      `SELECT * FROM loyalty_customers WHERE phone = ? AND deleted_at IS NULL`
    )
    .get(normalized) as CustomerRow | undefined;
  return row ? toCustomer(row) : null;
}

export function enrollCustomer(input: {
  phone: string;
  name?: string | null;
}): LoyaltyCustomerDto {
  const phone = input.phone.replace(/\s+/g, "").trim();
  if (!/^\+?\d{8,15}$/.test(phone)) throw new Error("Invalid phone");
  const existing = findCustomerByPhone(phone);
  if (existing) {
    if (input.name && input.name !== existing.name) {
      const now = new Date().toISOString();
      getDb()
        .prepare(
          `UPDATE loyalty_customers SET name = ?, updated_at = ? WHERE id = ?`
        )
        .run(input.name, now, existing.id);
      return getCustomer(existing.id)!;
    }
    return existing;
  }
  const id = `lc_${nanoid(10)}`;
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO loyalty_customers (
        id, phone, name, points, lifetime_spend_paise, visit_count,
        last_purchase_at, tier, created_at, updated_at, deleted_at
      ) VALUES (?, ?, ?, 0, 0, 0, NULL, 'none', ?, ?, NULL)`
    )
    .run(id, phone, input.name ?? null, now, now);
  return getCustomer(id)!;
}

function ledger(
  customerId: string,
  kind: string,
  pointsDelta: number,
  opts: { paymentId?: string; amountPaise?: number; note?: string; offerKey?: string } = {}
) {
  getDb()
    .prepare(
      `INSERT INTO loyalty_ledger (id, customer_id, payment_id, kind, points_delta, amount_paise, note, created_at, offer_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      `ll_${nanoid(10)}`,
      customerId,
      opts.paymentId ?? null,
      kind,
      pointsDelta,
      opts.amountPaise ?? null,
      opts.note ?? null,
      new Date().toISOString(),
      opts.offerKey ?? null
    );
}

function addPoints(customerId: string, delta: number) {
  getDb()
    .prepare("UPDATE loyalty_customers SET points = MAX(0, points + ?), updated_at = ? WHERE id = ?")
    .run(delta, new Date().toISOString(), customerId);
}

/** A UPI QR cannot ask for ₹0, so points never cover the whole bill. */
const MIN_PAYABLE_PAISE = 100;

/** What redeeming would do to a bill. Changes nothing. */
export function quoteRedeem(customerId: string, billPaise: number, pointsToRedeem: number) {
  const customer = getCustomer(customerId);
  if (!customer) throw new Error("Customer not found");
  const rules = getLoyaltyRules();
  const most =
    rules.paisePerPointRedeem > 0
      ? Math.max(0, Math.floor((billPaise - MIN_PAYABLE_PAISE) / rules.paisePerPointRedeem))
      : 0;
  return applyRedeem({
    amountPaise: billPaise,
    pointsToRedeem: Math.min(pointsToRedeem, most),
    availablePoints: customer.points,
    rules,
  });
}

/** Take redeemed points while the QR is open, so they cannot be spent twice. */
export function holdPoints(
  customerId: string,
  paymentId: string,
  points: number,
  discountPaise: number
) {
  const held = getDb()
    .prepare(
      "UPDATE loyalty_customers SET points = points - ?, updated_at = ? WHERE id = ? AND points >= ?"
    )
    .run(points, new Date().toISOString(), customerId, points);
  if (held.changes === 0) throw new Error("This customer no longer has that many points");
  ledger(customerId, "redeem", -points, { paymentId, amountPaise: discountPaise });
}

function paymentLoyalty(paymentId: string) {
  return getDb()
    .prepare("SELECT customer_id, points_redeemed, amount_paise FROM payments WHERE id = ?")
    .get(paymentId) as {
    customer_id: string | null;
    points_redeemed: number;
    amount_paise: number;
  };
}

export function refundPoints(paymentId: string) {
  const p = paymentLoyalty(paymentId);
  if (!p.customer_id || p.points_redeemed <= 0) return;
  addPoints(p.customer_id, p.points_redeemed);
  ledger(p.customer_id, "redeem_refund", p.points_redeemed, { paymentId, note: "sale not paid" });
}

export function retakePoints(paymentId: string) {
  const p = paymentLoyalty(paymentId);
  if (!p.customer_id || p.points_redeemed <= 0) return;
  addPoints(p.customer_id, -p.points_redeemed);
  ledger(p.customer_id, "redeem", -p.points_redeemed, { paymentId, note: "paid late" });
}

function recordVisit(customerId: string, paidPaise: number, paymentId?: string) {
  const customer = getCustomer(customerId);
  if (!customer) return { earned: 0, stampPoints: 0 };
  const rules = getLoyaltyRules();
  const earned = earnPoints(paidPaise, rules);
  const visits = customer.visitCount + 1;
  const stampPoints = stampProgress(visits, rules).rewardReady
    ? pointsNeededForDiscount(rules.stampRewardPaise, rules)
    : 0;
  const lifetime = customer.lifetimeSpendPaise + paidPaise;
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `UPDATE loyalty_customers SET
        points = points + ?, lifetime_spend_paise = ?, visit_count = ?,
        last_purchase_at = ?, tier = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(
      earned + stampPoints,
      lifetime,
      visits,
      now,
      tierFromLifetimeSpend(lifetime, rules),
      now,
      customerId
    );
  if (earned > 0) ledger(customerId, "earn", earned, { paymentId, amountPaise: paidPaise });
  if (stampPoints > 0) {
    ledger(customerId, "stamp_reward", stampPoints, {
      paymentId,
      amountPaise: rules.stampRewardPaise,
      note: `visit ${visits}`,
    });
  }
  return { earned, stampPoints };
}

/** Called once, when a payment is confirmed. */
export function earnForPayment(paymentId: string) {
  const p = paymentLoyalty(paymentId);
  if (p.customer_id) recordVisit(p.customer_id, p.amount_paise, paymentId);
}

/** A purchase paid outside NXPayment, such as cash. UPI sales earn when they are confirmed. */
export function recordPurchase(opts: {
  customerId: string;
  amountPaise: number;
  pointsToRedeem?: number;
}) {
  return getDb().transaction(() => {
    const redeem = applyRedeem({
      amountPaise: opts.amountPaise,
      pointsToRedeem: opts.pointsToRedeem ?? 0,
      availablePoints: requireCustomer(opts.customerId).points,
      rules: getLoyaltyRules(),
    });
    if (redeem.pointsRedeemed > 0) {
      addPoints(opts.customerId, -redeem.pointsRedeemed);
      ledger(opts.customerId, "redeem", -redeem.pointsRedeemed, { amountPaise: redeem.discountPaise });
    }
    const { earned, stampPoints } = recordVisit(opts.customerId, redeem.payablePaise);
    return {
      customer: requireCustomer(opts.customerId),
      earned,
      stampPoints,
      redeemed: redeem.pointsRedeemed,
      discountPaise: redeem.discountPaise,
      payablePaise: redeem.payablePaise,
    };
  })();
}

function requireCustomer(id: string): LoyaltyCustomerDto {
  const customer = getCustomer(id);
  if (!customer) throw new Error("Customer not found");
  return customer;
}

export interface LoyaltyNudge {
  id: string;
  kind: "quiet_high_spender" | "frequent_buyer" | "near_tier" | "stamp_close";
  title: string;
  reason: string;
  customerId: string;
  phone: string;
  /** Text the merchant can copy and send. */
  message: string;
}

export function loyaltyNudges(): LoyaltyNudge[] {
  const rules = getLoyaltyRules();
  const out: LoyaltyNudge[] = [];

  for (const c of listCustomers({ limit: 200 })) {
    const who = c.name || c.phone;
    const hello = `Hi${c.name ? ` ${c.name}` : ""}`;
    const add = (kind: LoyaltyNudge["kind"], title: string, reason: string, message: string) =>
      out.push({ id: `${kind}_${c.id}`, kind, title, reason, customerId: c.id, phone: c.phone, message });

    if (
      c.lifetimeSpendPaise >= rules.silverThresholdPaise / 2 &&
      c.daysSinceLastPurchase != null &&
      c.daysSinceLastPurchase >= 21
    ) {
      add(
        "quiet_high_spender",
        `${who} has gone quiet`,
        `Spent ₹${Math.round(c.lifetimeSpendPaise / 100)} so far. Last visit ${c.daysSinceLastPurchase} days ago.`,
        `${hello}, we miss you at the shop. You have ${c.points} points waiting.`
      );
    }
    if (c.visitCount >= 5 && (c.daysSinceLastPurchase ?? 999) <= 14) {
      add(
        "frequent_buyer",
        `Thank ${who}`,
        `${c.visitCount} visits.`,
        `${hello}, thank you for shopping with us so often.`
      );
    }
    const next = c.tier === "bronze" ? "silver" : c.tier === "silver" ? "gold" : null;
    if (next) {
      const threshold = next === "silver" ? rules.silverThresholdPaise : rules.goldThresholdPaise;
      const remaining = threshold - c.lifetimeSpendPaise;
      if (remaining > 0 && remaining <= threshold * 0.15) {
        add(
          "near_tier",
          `${who} is close to ${next}`,
          `₹${Math.ceil(remaining / 100)} more to reach it.`,
          `${hello}, you are ₹${Math.ceil(remaining / 100)} away from ${next} membership.`
        );
      }
    }
    if (c.stamp.required > 1 && c.stamp.required - c.stamp.visits === 1) {
      add(
        "stamp_close",
        `${who} is one visit from a reward`,
        `${c.stamp.visits} of ${c.stamp.required} visits.`,
        `${hello}, one more visit and you earn a reward.`
      );
    }
  }
  return out.slice(0, 20);
}

/** Welcome points come once. Other offers come at most once between two purchases. */
const offerKey = (offerId: string, visits: number) =>
  offerId.startsWith("offer_welcome") ? offerId : `${offerId}:${visits}`;

/** The current offer, or null when it was already given. */
export function getNextBestOffer(customerId: string): NextBestOffer | null {
  const c = getCustomer(customerId);
  if (!c) return null;
  const rules = getLoyaltyRules();
  const offer = generateNextBestOffer(
    {
      id: c.id,
      points: c.points,
      lifetimeSpendPaise: c.lifetimeSpendPaise,
      visitCount: c.visitCount,
      daysSinceLastPurchase: c.daysSinceLastPurchase,
      tier: c.tier,
      stamp: c.stamp,
    },
    rules
  );
  const given = getDb()
    .prepare("SELECT 1 FROM loyalty_ledger WHERE customer_id = ? AND offer_key = ?")
    .get(customerId, offerKey(offer.id, c.visitCount));
  return given ? null : offer;
}

/** Give the current offer as points. The amount always comes from the server's own offer. */
export function acceptNextBestOffer(opts: { customerId: string; offerId: string }) {
  return getDb().transaction(() => {
    const customer = requireCustomer(opts.customerId);
    const offer = getNextBestOffer(opts.customerId);
    if (!offer || offer.id !== opts.offerId) {
      throw new Error("This offer was already given or has changed.");
    }
    const points =
      offer.kind === "points_bonus"
        ? offer.pointsBonus
        : pointsNeededForDiscount(offer.discountPaise, getLoyaltyRules());
    if (points <= 0) throw new Error("Set what a point is worth before giving this offer.");
    addPoints(opts.customerId, points);
    ledger(opts.customerId, "offer", points, {
      note: offer.title,
      offerKey: offerKey(offer.id, customer.visitCount),
    });
    return { customer: requireCustomer(opts.customerId), offer, pointsAdded: points };
  })();
}
