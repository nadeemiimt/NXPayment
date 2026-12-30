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

function geminiBody(prices: Array<{ source: string; title: string; priceRupees: number }>) {
  return JSON.stringify({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ prices }) }] } }],
  });
}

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

  it("does not search until price check is on and a Gemini key is saved", async () => {
    let calls = 0;
    setPriceCompareFetch(async () => {
      calls += 1;
      return new Response("{}", { status: 500 });
    });
    const soap = item({ name: "Neem soap", unitPricePaise: 500 });
    updatePriceCompareSettings({ enabled: true });
    const off = await compareItemPrice(soap.id);
    assert.equal(off.state, "off");
    assert.match(off.message, /off/i);
    assert.match(off.message, /Gemini key/);
    assert.equal(calls, 0);
    assert.equal(getPriceCompareSettings().ready, false);

    updatePriceCompareSettings({ apiKey: "gemini-test-secret-key" });
    assert.equal(getPriceCompareSettings().ready, true);
    setPriceCompareFetch(async (url, init) => {
      calls += 1;
      const href = String(url);
      assert.match(href, /generativelanguage\.googleapis\.com|\/models\/gemini-2\.5-flash:generateContent/);
      assert.equal(href.includes("gemini-test-secret-key"), false);
      assert.equal((init?.headers as Record<string, string>)["x-goog-api-key"], "gemini-test-secret-key");
      const body = JSON.parse(String(init?.body));
      assert.deepEqual(body.tools, [{ google_search: {} }]);
      assert.match(JSON.stringify(body), /Neem/);
      assert.equal(body.toolConfig?.retrievalConfig?.latLng?.latitude, 12.97);
      return new Response(
        geminiBody([
          { source: "BigBasket", title: "Neem soap 100g", priceRupees: 4 },
          { source: "Amazon", title: "Neem soap", priceRupees: 4.5 },
          { source: "Flipkart", title: "Neem soap pack", priceRupees: 6 },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    const live = await compareItemPrice(soap.id, { latitude: 12.97, longitude: 77.59 });
    assert.equal(live.state, "live");
    assert.equal(live.locationUsed, true);
    assert.equal(live.shopPricePaise, 500);
    assert.equal(live.prices.length, 3);
    assert.equal(live.prices[0]?.source, "BigBasket");
    assert.equal(live.typicalPaise, 450);
    assert.equal(live.verdict, "higher");
    assert.match(live.message, /higher/);
    assert.equal(live.message.includes("Location was not used"), false);
    assert.equal(calls, 1);
  });

  it("compares by item name when location is missing", async () => {
    const soap = item({ name: "Neem soap", unitPricePaise: 500 });
    updatePriceCompareSettings({ enabled: true, apiKey: "gemini-test-secret-key" });
    setPriceCompareFetch(async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.toolConfig, undefined);
      assert.match(JSON.stringify(body), /location was not available/i);
      return new Response(
        geminiBody([
          { source: "JioMart", title: "Neem soap", priceRupees: 7 },
          { source: "DMart", title: "Neem soap bar", priceRupees: 8 },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    const live = await compareItemPrice(soap.id);
    assert.equal(live.state, "live");
    assert.equal(live.locationUsed, false);
    assert.equal(live.verdict, "lower");
    assert.match(live.message, /Location was not used/);
    assert.equal(live.prices[0]?.source, "JioMart");
  });

  it("keeps the key off the settings response", async () => {
    const { app, call } = await testApp();
    const saved = await call("PUT", "/api/merchant/price-compare/settings", {
      enabled: true,
      apiKey: "gemini-secret-value",
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.settings.keySet, true);
    assert.equal(saved.body.settings.keyLast4, "alue");
    assert.equal(JSON.stringify(saved.body).includes("gemini-secret-value"), false);
    const listed = await call("GET", "/api/merchant/price-compare/settings");
    assert.equal(JSON.stringify(listed.body).includes("gemini-secret-value"), false);
    const dump = JSON.stringify(getDb().prepare("SELECT * FROM merchant_secrets").all());
    assert.equal(dump.includes("gemini-secret-value"), false);
    await app.close();
  });

  it("compares through the inventory route and stays off with no key", async () => {
    const soap = item({ name: "Neem soap", unitPricePaise: 500 });
    const { app, call } = await testApp();
    const off = await call("POST", `/api/merchant/inventory/${soap.id}/price-compare`, {});
    assert.equal(off.status, 200);
    assert.equal(off.body.compare.state, "off");
    assert.equal(off.body.compare.prices.length, 0);
    assert.match(off.body.compare.message, /Gemini key/);

    await call("PUT", "/api/merchant/price-compare/settings", {
      enabled: true,
      apiKey: "gemini-secret",
    });
    setPriceCompareFetch(async (_url, init) => {
      assert.equal((init?.headers as Record<string, string>)["x-goog-api-key"], "gemini-secret");
      return new Response(
        geminiBody([
          { source: "JioMart", title: "Neem soap", priceRupees: 7 },
          { source: "DMart", title: "Neem soap bar", priceRupees: 8 },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    const live = await call("POST", `/api/merchant/inventory/${soap.id}/price-compare`, {
      latitude: 19.07,
      longitude: 72.87,
    });
    assert.equal(live.body.compare.state, "live");
    assert.equal(live.body.compare.locationUsed, true);
    assert.equal(live.body.compare.verdict, "lower");
    assert.equal(live.body.compare.prices[0]?.source, "JioMart");
    assert.equal(JSON.stringify(live.body).includes("gemini-secret"), false);
    await app.close();
  });
});
