import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, describe, it } from "node:test";
import { getDb, resetDbForTests, type Db } from "../src/db/schema.js";
import { getAutoConfirmSettings } from "../src/services/auto-confirm-settings.js";
import { listCredits } from "../src/services/credits.js";
import { getMerchantConfig } from "../src/services/merchant.js";
import { getTally } from "../src/services/payments.js";
import { tryDecryptSecret } from "../src/lib/secrets.js";
import { deleteSecret, getSecret } from "../src/services/secret-store.js";
import { freshDb, settings } from "./helpers.js";

const all = (db: Db, sql: string) => db.prepare(sql).all() as Array<Record<string, unknown>>;
const rawFile = (file: string) =>
  Buffer.concat(["", "-wal"].map((s) => (fs.existsSync(file + s) ? fs.readFileSync(file + s) : Buffer.alloc(0))));

function snapshot(db: Db) {
  const tables = all(db, `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`);
  return Object.fromEntries(tables.map((t) => [t.name, all(db, `SELECT * FROM ${t.name}`)]));
}

const defaults = { secretsKey: settings.secretsKey, legacyAdminToken: settings.legacyAdminToken };
afterEach(() => void Object.assign(settings, defaults));

describe("database from the older auto-confirm branches", () => {
  const open = () => {
    settings.secretsKey = "fixture-secrets-key";
    settings.legacyAdminToken = "fixture-admin-token";
    return freshDb("db-from-old-branches.sql");
  };

  it("keeps payments, credits, alerts and settings", () => {
    const { db } = open();
    assert.deepEqual(
      all(db, `SELECT amount_paise, status, method, provider_id, shop_id FROM payments ORDER BY amount_paise`),
      [
        { amount_paise: 4500, status: "ACTIVE", method: "upi", provider_id: "upi_direct", shop_id: "shop_default" },
        { amount_paise: 9900, status: "SUCCESS", method: "cash", provider_id: "till_desk", shop_id: "shop_default" },
        { amount_paise: 12300, status: "SUCCESS", method: "upi", provider_id: "upi_direct", shop_id: "shop_default" },
      ]
    );
    const credits = listCredits();
    assert.deepEqual(credits.map((c) => [c.amountPaise, c.outcome, !!c.paymentId]).sort(), [
      [12300, "confirmed", true],
      [5500, "recorded", false],
    ]);
    assert.equal(all(db, `SELECT * FROM merchant_alerts`).length, 3);
    assert.equal(
      (db.prepare(`SELECT COUNT(*) AS c FROM payments WHERE method = 'cash'`).get() as { c: number }).c,
      1
    );
    assert.equal(getMerchantConfig().primaryVpa, "oldshop@upi");
    assert.deepEqual(getAutoConfirmSettings(), {
      autoConfirm: true,
      trustedSenders: [],
      onePaymentAtATime: true,
      hideNxChrome: true,
      phoneCheck: false,
    });
    const sales = getTally("2000-01-01", "2100-01-01", "shop_default").totalSalesPaise;
    assert.equal(sales, 12300 + 9900);
  });

  it("moves every saved secret and leaves no readable copy in the file", () => {
    const { file } = open();
    const expected = {
      GMAIL_CLIENT_ID: "1234567890-abcd.apps.googleusercontent.com",
      GMAIL_CLIENT_SECRET: "fixture-google-secret",
      GMAIL_REFRESH_TOKEN: "fixture-refresh-token",
      WHATSAPP_TOKEN: "fixture-whatsapp-token",
      WHATSAPP_PHONE_ID: "109876543210",
      WEBHOOK_SECRET: "fixture-webhook-secret",
    } as const;
    for (const [key, value] of Object.entries(expected)) {
      assert.equal(getSecret(key as keyof typeof expected), value);
    }
    assert.equal(getMerchantConfig().webhookSecret, "fixture-webhook-secret");
    const raw = rawFile(file);
    for (const value of Object.values(expected)) assert.ok(!raw.includes(value), value);
    assert.ok(!raw.includes("Dry-run OTP"));
  });

  it("changes nothing more on the next start, and keeps later choices", () => {
    const { file, db } = open();
    const before = snapshot(db);
    assert.deepEqual(snapshot(resetDbForTests(file)), before);
    deleteSecret("GMAIL_REFRESH_TOKEN");
    resetDbForTests(file);
    assert.equal(getSecret("GMAIL_REFRESH_TOKEN"), null);
  });

  it("still starts when the old key is gone, and keeps the locked values", () => {
    settings.legacyAdminToken = "a-different-admin-token";
    const { db, file } = freshDb("db-from-old-branches.sql");
    assert.equal(getSecret("WHATSAPP_TOKEN"), null);
    assert.equal(getSecret("GMAIL_CLIENT_SECRET"), null);
    assert.ok(all(db, `SELECT gmail_client_secret_enc AS e FROM merchant_oauth_app`)[0]!.e);

    settings.secretsKey = "fixture-secrets-key";
    resetDbForTests(file);
    assert.equal(getSecret("WHATSAPP_TOKEN"), "fixture-whatsapp-token");
    assert.equal(getSecret("GMAIL_CLIENT_SECRET"), "fixture-google-secret");
  });
});

describe("database from main", () => {
  it("keeps everything, and adds the new settings switched off", () => {
    settings.legacyAdminToken = "fixture-admin-token";
    settings.secretsKey = "";
    const { db, file } = freshDb("db-from-main.sql");
    assert.deepEqual(all(db, `SELECT amount_paise, status, method FROM payments ORDER BY amount_paise`), [
      { amount_paise: 8800, status: "ACTIVE", method: "upi" },
      { amount_paise: 77700, status: "SUCCESS", method: "upi" },
    ]);
    assert.equal(all(db, `SELECT * FROM inventory_items`).length, 1);
    assert.equal(listCredits().filter((c) => c.paymentId).length, 1);
    const online = () =>
      tryDecryptSecret(
        (
          getDb().prepare(`SELECT online_connection_enc AS enc FROM storage_settings WHERE id = 1`).get() as {
            enc: string;
          }
        ).enc
      );
    const savedOnline = online();
    assert.ok(savedOnline);
    assert.equal(getMerchantConfig().webhookSecret, "fixture-webhook-secret");
    assert.deepEqual(Object.values(getAutoConfirmSettings()), [false, [], false, false, false]);

    const before = snapshot(db);
    assert.deepEqual(snapshot(resetDbForTests(file)), before);

    // The saved connection must survive a later change of the old admin token.
    settings.legacyAdminToken = "a-new-admin-token";
    resetDbForTests(file);
    assert.equal(online(), savedOnline);
    const keyFile = `${file}.key`;
    assert.equal(fs.statSync(keyFile).mode & 0o777, 0o600);
  });
});
