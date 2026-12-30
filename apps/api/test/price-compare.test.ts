import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { getDb } from "../src/db/schema.js";
import {
  compareItemPrice,
  parseInrPaise,
  setPriceCompareFetch,
  verdictFor,
} from "../src/services/price-compare.js";
import {
  getPriceCompareSettings,
  updatePriceCompareSettings,
} from "../src/services/price-compare-settings.js";
import { freshDb, item, testApp } from "./helpers.js";

describe("price compare", () => {
  beforeEach(() => {
    freshDb();
    setPriceCompareFetch(null);
  });

  afterEach(() => setPriceCompareFetch(null));

  it("reads rupee prices from shopping text", () => {
    assert.equal(parseInrPaise("₹45.50"), 4550);
    assert.equal(parseInrPaise("Rs. 12"), 1200);
    assert.equal(parseInrPaise(9.5), 950);
    assert.equal(parseInrPaise("no price here"), null);
  });

  it("says whether the shop is higher or lower", () => {
    assert.equal(verdictFor(600, 500), "higher");
    assert.equal(verdictFor(400, 500), "lower");
    assert.equal(verdictFor(505, 500), "same");
  });

  it("does not search until price check is on and a key is saved", async () => {
    let calls = 0;
    setPriceCompareFetch(async () => {
      calls += 1;
      return new Response("{}", { status: 500 });
    });
    const soap = item({ name: "Neem soap", unitPricePaise: 500 });
    updatePriceCompareSettings({ enabled: true, provider: "serpapi" });
    const off = await compareItemPrice(soap.id);
    assert.equal(off.state, "off");
    assert.match(off.message, /off/i);
    assert.equal(calls, 0);
    assert.equal(getPriceCompareSettings().ready, false);

    updatePriceCompareSettings({ apiKey: "serp-test-secret-key" });
    assert.equal(getPriceCompareSettings().ready, true);
    setPriceCompareFetch(async (url) => {
      calls += 1;
      const href = String(url);
      assert.match(href, /google_shopping|engine=google_shopping/);
      assert.match(href, /Neem/);
      return new Response(
        JSON.stringify({
          shopping_results: [
            { title: "Neem soap 100g", source: "BigBasket", extracted_price: 4, link: "https://example.com/a" },
            { title: "Neem soap", source: "Amazon", price: "₹4.50", link: "https://example.com/b" },
            { title: "Neem soap pack", source: "Flipkart", extracted_price: 6 },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    const live = await compareItemPrice(soap.id);
    assert.equal(live.state, "live");
    assert.equal(live.shopPricePaise, 500);
    assert.equal(live.prices.length, 3);
    assert.equal(live.prices[0]?.source, "BigBasket");
    assert.equal(live.typicalPaise, 450);
    assert.equal(live.verdict, "higher");
    assert.match(live.message, /higher/);
    assert.equal(calls, 1);
  });

  it("keeps the key off the settings response", async () => {
    const { app, call } = await testApp();
    const saved = await call("PUT", "/api/merchant/price-compare/settings", {
      enabled: true,
      provider: "brave",
      apiKey: "brave-secret-value",
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.settings.keySet, true);
    assert.equal(saved.body.settings.keyLast4, "alue");
    assert.equal(JSON.stringify(saved.body).includes("brave-secret-value"), false);
    const listed = await call("GET", "/api/merchant/price-compare/settings");
    assert.equal(JSON.stringify(listed.body).includes("brave-secret-value"), false);
    const dump = JSON.stringify(getDb().prepare("SELECT * FROM merchant_secrets").all());
    assert.equal(dump.includes("brave-secret-value"), false);
    await app.close();
  });

  it("compares through the inventory route and stays off with no key", async () => {
    const soap = item({ name: "Neem soap", unitPricePaise: 500 });
    const { app, call } = await testApp();
    const off = await call("GET", `/api/merchant/inventory/${soap.id}/price-compare`);
    assert.equal(off.status, 200);
    assert.equal(off.body.compare.state, "off");
    assert.equal(off.body.compare.prices.length, 0);

    await call("PUT", "/api/merchant/price-compare/settings", {
      enabled: true,
      provider: "serper",
      apiKey: "serper-secret",
    });
    setPriceCompareFetch(async (_url, init) => {
      assert.equal((init?.headers as Record<string, string>)["X-API-KEY"], "serper-secret");
      return new Response(
        JSON.stringify({
          shopping: [
            { title: "Neem soap", source: "JioMart", price: "₹7.00" },
            { title: "Neem soap bar", source: "DMart", price: "₹8.00" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    const live = await call("GET", `/api/merchant/inventory/${soap.id}/price-compare`);
    assert.equal(live.body.compare.state, "live");
    assert.equal(live.body.compare.verdict, "lower");
    assert.equal(live.body.compare.prices[0]?.source, "JioMart");
    assert.equal(JSON.stringify(live.body).includes("serper-secret"), false);
    await app.close();
  });
});
