import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { getDb, resetDbForTests } from "../src/db/schema.js";
import { buildInsights } from "../src/services/insights.js";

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
  beforeEach(() => resetDbForTests(":memory:"));

  it("gives no advice from a handful of sales", () => {
    for (let i = 0; i < 6; i++) addPaid(at7pmIndia(1, i), 10_000 + i);
    const r = buildInsights({});
    assert.deepEqual(r.patterns.map((p) => p.id), ["no_data"]);
    assert.deepEqual(r.recommendations, []);
  });

  it("finds the busiest hour in India time once there is enough data", () => {
    for (let day = 1; day <= 8; day++)
      for (let i = 0; i < 3; i++) addPaid(at7pmIndia(day, i), 10_000 + day * 10 + i);
    const r = buildInsights({});
    assert.match(r.patterns.find((p) => p.id === "peak_hour")!.detail, /between 7 pm and 8 pm/);
    assert.match(r.recommendations[0]!.title, /7 pm/);
  });
});
