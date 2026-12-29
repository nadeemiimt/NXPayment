import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { getDb, resetDbForTests } from "../src/db/schema.js";
import { buildInsights } from "../src/services/insights.js";
import { clearInsightsCache, setInsightsFetch, shopSnapshot } from "../src/services/insights-llm.js";
import { getInsightsSettings, updateInsightsSettings } from "../src/services/insights-settings.js";
import { freshDb, testApp } from "./helpers.js";

function addPaid(createdAt: Date, amountPaise: number) {
  const at = createdAt.toISOString();
  getDb()
    .prepare(
      `INSERT INTO payments (id, amount_paise, status, receiving_vpa, receiving_name, upi_uri,
         created_at, updated_at, expires_at, confirmed_at)
       VALUES (?, ?, 'SUCCESS', 'shop@okaxis', 'Shop', 'upi://pay', ?, ?, ?, ?)`
    )
    .run(`${at}-${amountPaise}`, amountPaise, at, at, at, at);
}

/** 13:30 UTC is 7 pm in India. */
const at7pmIndia = (daysAgo: number, minute: number) => {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  d.setUTCHours(13, 30 + minute, 0, 0);
  return d;
};

describe("insights", () => {
  beforeEach(() => {
    resetDbForTests(":memory:");
    clearInsightsCache();
    setInsightsFetch(null);
  });

  afterEach(() => setInsightsFetch(null));

  it("gives no advice from a handful of sales", async () => {
    for (let i = 0; i < 6; i++) addPaid(at7pmIndia(1, i), 10_000 + i);
    const r = await buildInsights({});
    assert.deepEqual(r.patterns.map((p) => p.id), ["no_data"]);
    assert.deepEqual(r.recommendations, []);
    assert.equal(r.ai.state, "off");
    assert.equal(r.settings.ready, false);
  });

  it("finds the busiest hour in India time once there is enough data", async () => {
    for (let day = 1; day <= 8; day++)
      for (let i = 0; i < 3; i++) addPaid(at7pmIndia(day, i), 10_000 + day * 10 + i);
    const r = await buildInsights({});
    assert.match(r.patterns.find((p) => p.id === "peak_hour")!.detail, /between 7 pm and 8 pm/);
    assert.match(r.recommendations[0]!.title, /7 pm/);
  });

  it("does not call a model until insights are on and a key is saved", async () => {
    let calls = 0;
    setInsightsFetch(async () => {
      calls += 1;
      return new Response("{}", { status: 500 });
    });
    updateInsightsSettings({ enabled: true, provider: "openai" });
    const off = await buildInsights({});
    assert.equal(off.ai.state, "off");
    assert.equal(calls, 0);

    updateInsightsSettings({ apiKey: "sk-test-secret-key" });
    assert.equal(getInsightsSettings().ready, true);
    setInsightsFetch(async (_url, init) => {
      calls += 1;
      const body = String(init?.body ?? "");
      assert.match(body, /salesPaise/);
      assert.doesNotMatch(body, /shop@okaxis|sk-test-secret-key|upi:\/\//);
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  insights: [{ kind: "focus", title: "Restock soap", detail: "Soap is down to 2." }],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    const live = await buildInsights({ refresh: true });
    assert.equal(live.ai.state, "live");
    assert.equal(live.ai.items[0]?.title, "Restock soap");
    assert.equal(calls, 1);
  });

  it("keeps the key off the settings response", async () => {
    freshDb();
    const { app, call } = await testApp();
    const saved = await call("PUT", "/api/merchant/insights/settings", {
      enabled: true,
      provider: "groq",
      apiKey: "gsk-secret-value",
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.settings.keySet, true);
    assert.equal(saved.body.settings.keyLast4, "alue");
    assert.equal(JSON.stringify(saved.body).includes("gsk-secret-value"), false);
    const listed = await call("GET", "/api/merchant/insights/settings");
    assert.equal(JSON.stringify(listed.body).includes("gsk-secret-value"), false);
    await app.close();
  });

  it("summarises this shop's stock without payment addresses", () => {
    getDb()
      .prepare(
        `INSERT INTO inventory_items (id, shop_id, name, qty, unit_price_paise, bulk_qty, bulk_cost_paise, created_at, updated_at)
         VALUES ('inv1', 'shop_default', 'Soap', 2, 500, 10, 20000, ?, ?)`
      )
      .run(new Date().toISOString(), new Date().toISOString());
    const snap = shopSnapshot({
      from: new Date(Date.now() - 86_400_000).toISOString(),
      to: new Date().toISOString(),
      shopId: "shop_default",
    });
    assert.equal(snap.inventory.lowStock[0]?.name, "Soap");
    assert.equal(JSON.stringify(snap).includes("vpa"), false);
  });
});
