import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import Database from "better-sqlite3";
import { buildApp } from "../src/app.js";
import { getDb, resetDbForTests, SCHEMA_VERSION } from "../src/db/schema.js";
import { getMerchantConfig } from "../src/services/merchant.js";
import { getActiveShop } from "../src/services/shops.js";

/** Databases written by older versions of the app, dumped as SQL. */
const fixtures = path.join(import.meta.dirname, "fixtures");

type Row = Record<string, unknown>;
function snapshot(db: Database.Database): Record<string, Row[]> {
  const names = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all() as { name: string }[];
  return Object.fromEntries(
    names.map(({ name }) => [name, db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all() as Row[]])
  );
}

describe("upgrading an older database", () => {
  for (const file of fs.readdirSync(fixtures).filter((f) => f.endsWith(".sql") && !f.startsWith("db-from-"))) {
    it(`keeps every row of ${file}`, async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nxp-old-"));
      const dbPath = path.join(dir, "shop.sqlite");
      const old = new Database(dbPath);
      old.exec(fs.readFileSync(path.join(fixtures, file), "utf8"));
      const before = snapshot(old);
      old.close();

      resetDbForTests(dbPath);
      const after = snapshot(getDb());
      assert.ok(before.payments!.length >= 3);
      for (const [table, rows] of Object.entries(before)) {
        if (table === "app_meta") continue;
        assert.equal(after[table]!.length, rows.length, table);
        rows.forEach((row, i) => {
          for (const [col, value] of Object.entries(row)) {
            if (col === "webhook_secret") continue;
            // A single shop takes the name given in Setup.
            if (table === "shops" && (col === "name" || col === "updated_at")) continue;
            // Payments with no shop are attached to the default shop so reports still count them.
            if (table === "payments" && col === "shop_id" && (value == null || value === "")) continue;
            assert.deepEqual(after[table]![i]![col], value, `${table}.${col}`);
          }
        });
      }
      assert.equal(getDb().pragma("integrity_check", { simple: true }), "ok");
      assert.deepEqual(getDb().pragma("foreign_key_check"), []);
      assert.ok(!getMerchantConfig().webhookSecret.includes("webhook-secret"));

      const copy = new Database(`${dbPath}.before-v${SCHEMA_VERSION}`, { readonly: true });
      assert.deepEqual(snapshot(copy), before);
      copy.close();

      const app = await buildApp({ logger: false });
      const status = await app.inject({ url: "/api/auth/status" });
      assert.equal(status.json().canClaim, true);
      const claim = await app.inject({
        method: "POST",
        url: "/api/auth/claim",
        payload: { password: "correct horse" },
      });
      assert.equal(claim.statusCode, 200);
      const cookie = String(claim.headers["set-cookie"]).split(";")[0]!;
      const seen = await app.inject({ url: "/api/payments", headers: { cookie, "sec-fetch-site": "same-origin" } });
      assert.equal(seen.json().payments.length, before.payments!.length);

      const shopNames = getDb().prepare("SELECT name FROM shops WHERE deleted_at IS NULL").all() as Row[];
      if (shopNames.length === 1) assert.equal(shopNames[0]!.name, getMerchantConfig().displayName);

      const vpa = getMerchantConfig().primaryVpa;
      const sale = await app.inject({
        method: "POST",
        url: "/api/payments",
        headers: { origin: "http://127.0.0.1:4321" },
        payload: { amountPaise: 31_337, confirmDuplicate: true },
      });
      if (vpa === "merchant@upi") assert.equal(sale.json().error, "upi_id_missing");
      else {
        const { payment } = sale.json();
        assert.equal(payment.receivingName, getActiveShop()!.name);
        assert.equal(Date.parse(payment.expiresAt) - Date.parse(payment.createdAt), 5 * 60_000);
      }
      await app.close();

      resetDbForTests(dbPath);
      assert.equal((getDb().prepare("SELECT COUNT(*) c FROM auth_credentials").get() as { c: number }).c, 1);
    });
  }
});
