import Database from "better-sqlite3";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { migrateRestoredFeatures } from "./migrate-restored.js";

export type Db = Database.Database;

let db: Db | null = null;

export function getDb(): Db {
  if (db) return db;
  const dir = path.dirname(config.dbPath);
  fs.mkdirSync(dir, { recursive: true });
  db = new Database(config.dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  copyBeforeUpgrade(db);
  migrate(db);
  return db;
}

/** Test helper — close and reopen against a path. */
export function resetDbForTests(dbPath: string): Db {
  if (db) {
    try {
      db.close();
    } catch {
      /* ignore */
    }
  }
  db = null;
  (config as { dbPath: string }).dbPath = dbPath;
  return getDb();
}

function hasColumn(database: Db, table: string, column: string): boolean {
  const cols = database.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return cols.some((c) => c.name === column);
}

export const SCHEMA_VERSION = 10;

function hasTable(database: Db, name: string): boolean {
  return !!database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
}

/** 0 for a new file and for versions that did not record one. */
function storedVersion(database: Db): number {
  if (!hasTable(database, "app_meta")) return 0;
  const meta = database.prepare("SELECT value FROM app_meta WHERE key = 'schema_version'").get() as
    | { value: string }
    | undefined;
  return Number(meta?.value ?? 0);
}

/** Keep the untouched file next to the live one the first time a new schema version opens it. */
function copyBeforeUpgrade(database: Db) {
  if (!hasTable(database, "payments") || storedVersion(database) >= SCHEMA_VERSION) return;
  const copy = `${config.dbPath}.before-v${SCHEMA_VERSION}`;
  if (!fs.existsSync(copy)) database.prepare("VACUUM INTO ?").run(copy);
}

/** Example values from older .env files. Anyone can read them, so they protect nothing. */
const EXAMPLE_WEBHOOK_SECRETS = ["", "dev-webhook-secret", "change-me-webhook-secret", "change-me"];
export const isExampleWebhookSecret = (secret: string) => EXAMPLE_WEBHOOK_SECRETS.includes(secret);

function migrate(database: Db) {
  const from = storedVersion(database);
  database.exec(`
    CREATE TABLE IF NOT EXISTS merchant_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      primary_vpa TEXT NOT NULL,
      secondary_vpa TEXT,
      display_name TEXT NOT NULL,
      brand_name TEXT NOT NULL,
      accent_color TEXT NOT NULL,
      logo_url TEXT,
      webhook_url TEXT,
      webhook_secret TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      merchant_order_id TEXT,
      amount_paise INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL,
      note TEXT,
      receiving_vpa TEXT NOT NULL,
      receiving_name TEXT NOT NULL,
      upi_uri TEXT NOT NULL,
      idempotency_key TEXT UNIQUE,
      confirm_duplicate INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      confirmed_at TEXT,
      failure_reason TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
    CREATE INDEX IF NOT EXISTS idx_payments_amount_status ON payments(amount_paise, status);
    CREATE INDEX IF NOT EXISTS idx_payments_created ON payments(created_at);

    CREATE TABLE IF NOT EXISTS webhook_deliveries (
      id TEXT PRIMARY KEY,
      payment_id TEXT NOT NULL,
      event TEXT NOT NULL,
      payload TEXT NOT NULL,
      status TEXT NOT NULL,
      response_code INTEGER,
      error TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (payment_id) REFERENCES payments(id)
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_id TEXT,
      action TEXT NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS storage_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      mode TEXT NOT NULL DEFAULT 'local_only',
      secondary_path TEXT,
      online_primary_enabled INTEGER NOT NULL DEFAULT 0,
      online_connection_enc TEXT,
      last_backup_at TEXT,
      last_backup_error TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS gst_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      rate_percent REAL NOT NULL DEFAULT 18,
      split_mode TEXT NOT NULL DEFAULT 'cgst_sgst',
      price_mode TEXT NOT NULL DEFAULT 'inclusive',
      hsn_code TEXT,
      fy_start_month INTEGER NOT NULL DEFAULT 4,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shops (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      business_type TEXT NOT NULL DEFAULT 'retail',
      vpa_override TEXT,
      is_active INTEGER NOT NULL DEFAULT 0,
      min_margin_percent REAL NOT NULL DEFAULT 0,
      under_margin_mode TEXT NOT NULL DEFAULT 'warn',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS observed_credits (
      id TEXT PRIMARY KEY,
      amount_paise INTEGER NOT NULL,
      observed_at TEXT NOT NULL,
      utr TEXT,
      source TEXT,
      note TEXT,
      matched_payment_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY,
      shop_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      FOREIGN KEY (shop_id) REFERENCES shops(id)
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id TEXT PRIMARY KEY,
      shop_id TEXT NOT NULL,
      location_id TEXT,
      name TEXT NOT NULL,
      sku TEXT,
      qty REAL NOT NULL DEFAULT 0,
      unit_price_paise INTEGER,
      bulk_qty REAL,
      bulk_cost_paise INTEGER,
      pack_size TEXT,
      batch_no TEXT,
      expiry_date TEXT,
      sale_mode TEXT NOT NULL DEFAULT 'unit',
      weight_unit TEXT,
      purchase_bill_amount_paise INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      FOREIGN KEY (shop_id) REFERENCES shops(id),
      FOREIGN KEY (location_id) REFERENCES locations(id)
    );

    CREATE TABLE IF NOT EXISTS inventory_files (
      item_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      mime TEXT NOT NULL,
      bytes BLOB NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (item_id, kind),
      FOREIGN KEY (item_id) REFERENCES inventory_items(id)
    );

    CREATE TABLE IF NOT EXISTS sale_lines (
      id TEXT PRIMARY KEY,
      payment_id TEXT NOT NULL,
      inventory_item_id TEXT,
      label TEXT NOT NULL,
      sale_mode TEXT NOT NULL DEFAULT 'unit',
      qty REAL NOT NULL,
      weight_unit TEXT,
      rate_paise INTEGER NOT NULL,
      amount_paise INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (payment_id) REFERENCES payments(id),
      FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id)
    );

    CREATE TABLE IF NOT EXISTS staff_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      role TEXT NOT NULL DEFAULT 'owner',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS loyalty_rules (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      points_per_rupee REAL NOT NULL DEFAULT 1,
      paise_per_point_redeem INTEGER NOT NULL DEFAULT 100,
      silver_threshold_paise INTEGER NOT NULL DEFAULT 5000000,
      gold_threshold_paise INTEGER NOT NULL DEFAULT 20000000,
      stamp_visits_required INTEGER NOT NULL DEFAULT 10,
      stamp_reward_paise INTEGER NOT NULL DEFAULT 5000,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS loyalty_customers (
      id TEXT PRIMARY KEY,
      phone TEXT NOT NULL UNIQUE,
      name TEXT,
      points INTEGER NOT NULL DEFAULT 0,
      lifetime_spend_paise INTEGER NOT NULL DEFAULT 0,
      visit_count INTEGER NOT NULL DEFAULT 0,
      last_purchase_at TEXT,
      tier TEXT NOT NULL DEFAULT 'none',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS loyalty_ledger (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      payment_id TEXT,
      kind TEXT NOT NULL,
      points_delta INTEGER NOT NULL,
      amount_paise INTEGER,
      note TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (customer_id) REFERENCES loyalty_customers(id)
    );

    CREATE INDEX IF NOT EXISTS idx_loyalty_customers_phone ON loyalty_customers(phone);
    CREATE INDEX IF NOT EXISTS idx_loyalty_ledger_customer ON loyalty_ledger(customer_id);

    CREATE INDEX IF NOT EXISTS idx_inventory_shop ON inventory_items(shop_id);
    CREATE INDEX IF NOT EXISTS idx_locations_shop ON locations(shop_id);

    CREATE TABLE IF NOT EXISTS display_sessions (
      code TEXT PRIMARY KEY,
      shop_id TEXT,
      label TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (shop_id) REFERENCES shops(id)
    );

    CREATE TABLE IF NOT EXISTS receipt_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      paper_width_mm INTEGER NOT NULL DEFAULT 58,
      header_text TEXT,
      footer_text TEXT,
      thank_you_text TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS provider_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      upi_enabled INTEGER NOT NULL DEFAULT 1,
      cards_enabled INTEGER NOT NULL DEFAULT 0,
      other_enabled INTEGER NOT NULL DEFAULT 0,
      primary_provider TEXT NOT NULL DEFAULT 'upi_direct',
      backup_provider TEXT,
      agents_enabled INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_api_keys (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL DEFAULT 'default',
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS insights_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL DEFAULT 0,
      provider TEXT NOT NULL DEFAULT 'openai',
      model TEXT,
      updated_at TEXT NOT NULL
    );
  `);

  // Additive columns (migrate-on-boot)
  if (!hasColumn(database, "shops", "business_type")) {
    database.exec(`ALTER TABLE shops ADD COLUMN business_type TEXT NOT NULL DEFAULT 'retail'`);
  }
  if (!hasColumn(database, "shops", "min_margin_percent")) {
    database.exec(`ALTER TABLE shops ADD COLUMN min_margin_percent REAL NOT NULL DEFAULT 0`);
  }
  if (!hasColumn(database, "shops", "under_margin_mode")) {
    database.exec(
      `ALTER TABLE shops ADD COLUMN under_margin_mode TEXT NOT NULL DEFAULT 'warn'`
    );
  }
  if (!hasColumn(database, "inventory_items", "bulk_qty")) {
    database.exec(`ALTER TABLE inventory_items ADD COLUMN bulk_qty REAL`);
  }
  if (!hasColumn(database, "inventory_items", "bulk_cost_paise")) {
    database.exec(`ALTER TABLE inventory_items ADD COLUMN bulk_cost_paise INTEGER`);
  }
  if (!hasColumn(database, "inventory_items", "pack_size")) {
    database.exec(`ALTER TABLE inventory_items ADD COLUMN pack_size TEXT`);
  }
  if (!hasColumn(database, "inventory_items", "batch_no")) {
    database.exec(`ALTER TABLE inventory_items ADD COLUMN batch_no TEXT`);
  }
  if (!hasColumn(database, "inventory_items", "expiry_date")) {
    database.exec(`ALTER TABLE inventory_items ADD COLUMN expiry_date TEXT`);
  }
  if (!hasColumn(database, "inventory_items", "sale_mode")) {
    database.exec(
      `ALTER TABLE inventory_items ADD COLUMN sale_mode TEXT NOT NULL DEFAULT 'unit'`
    );
  }
  if (!hasColumn(database, "inventory_items", "weight_unit")) {
    database.exec(`ALTER TABLE inventory_items ADD COLUMN weight_unit TEXT`);
  }
  if (!hasColumn(database, "inventory_items", "purchase_bill_amount_paise")) {
    database.exec(`ALTER TABLE inventory_items ADD COLUMN purchase_bill_amount_paise INTEGER`);
  }
  database.exec(`
    CREATE TABLE IF NOT EXISTS inventory_files (
      item_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      mime TEXT NOT NULL,
      bytes BLOB NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (item_id, kind),
      FOREIGN KEY (item_id) REFERENCES inventory_items(id)
    );
  `);
  if (!hasColumn(database, "payments", "shop_id")) {
    database.exec(`ALTER TABLE payments ADD COLUMN shop_id TEXT`);
  }
  if (!hasColumn(database, "payments", "taxable_paise")) {
    database.exec(`ALTER TABLE payments ADD COLUMN taxable_paise INTEGER`);
  }
  if (!hasColumn(database, "payments", "cgst_paise")) {
    database.exec(`ALTER TABLE payments ADD COLUMN cgst_paise INTEGER`);
  }
  if (!hasColumn(database, "payments", "sgst_paise")) {
    database.exec(`ALTER TABLE payments ADD COLUMN sgst_paise INTEGER`);
  }
  if (!hasColumn(database, "payments", "igst_paise")) {
    database.exec(`ALTER TABLE payments ADD COLUMN igst_paise INTEGER`);
  }
  if (!hasColumn(database, "payments", "gst_rate_percent")) {
    database.exec(`ALTER TABLE payments ADD COLUMN gst_rate_percent REAL`);
  }
  if (!hasColumn(database, "payments", "gst_split_mode")) {
    database.exec(`ALTER TABLE payments ADD COLUMN gst_split_mode TEXT`);
  }
  if (!hasColumn(database, "payments", "gst_price_mode")) {
    database.exec(`ALTER TABLE payments ADD COLUMN gst_price_mode TEXT`);
  }
  if (!hasColumn(database, "payments", "provider_id")) {
    database.exec(
      `ALTER TABLE payments ADD COLUMN provider_id TEXT NOT NULL DEFAULT 'upi_direct'`
    );
  }

  database.exec(`CREATE INDEX IF NOT EXISTS idx_payments_shop ON payments(shop_id)`);

  const v6Columns: Array<[table: string, column: string, type: string]> = [
    ["payments", "customer_id", "TEXT"],
    ["payments", "points_redeemed", "INTEGER NOT NULL DEFAULT 0"],
    ["payments", "discount_paise", "INTEGER NOT NULL DEFAULT 0"],
    ["payments", "agent_key_id", "TEXT"],
    ["sale_lines", "stock_qty", "REAL"],
    ["sale_lines", "stock_restored_at", "TEXT"],
    ["loyalty_ledger", "offer_key", "TEXT"],
  ];
  for (const [table, column, type] of v6Columns) {
    if (!hasColumn(database, table, column)) {
      database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
  }
  database.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_loyalty_offer_once ON loyalty_ledger(customer_id, offer_key)
      WHERE offer_key IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_sale_lines_payment ON sale_lines(payment_id);
    CREATE TABLE IF NOT EXISTS auth_credentials (
      role TEXT PRIMARY KEY,
      secret_hash TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS auth_sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL,
      label TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      sms_last_seen_at TEXT
    );
  `);

  const now = new Date().toISOString();

  const row = database.prepare("SELECT id FROM merchant_config WHERE id = 1").get();
  if (!row) {
    database
      .prepare(
        `INSERT INTO merchant_config (
          id, primary_vpa, secondary_vpa, display_name, brand_name,
          accent_color, logo_url, webhook_url, webhook_secret, updated_at
        ) VALUES (1, @primary_vpa, @secondary_vpa, @display_name, @brand_name,
          @accent_color, @logo_url, @webhook_url, @webhook_secret, @updated_at)`
      )
      .run({
        primary_vpa: config.primaryVpa,
        secondary_vpa: config.secondaryVpa || null,
        display_name: config.displayName,
        brand_name: config.brandName,
        accent_color: config.accentColor,
        logo_url: config.logoUrl || null,
        webhook_url: config.webhookUrl || null,
        webhook_secret: isExampleWebhookSecret(config.webhookSecret)
          ? randomBytes(24).toString("hex")
          : config.webhookSecret,
        updated_at: now,
      });
  }

  // Safe to replace only while nobody checks the signature yet.
  const hook = database
    .prepare("SELECT webhook_url, webhook_secret FROM merchant_config WHERE id = 1")
    .get() as { webhook_url: string | null; webhook_secret: string };
  if (!hook.webhook_url && isExampleWebhookSecret(hook.webhook_secret)) {
    database
      .prepare("UPDATE merchant_config SET webhook_secret = ? WHERE id = 1")
      .run(randomBytes(24).toString("hex"));
  }

  const storage = database.prepare("SELECT id FROM storage_settings WHERE id = 1").get();
  if (!storage) {
    database
      .prepare(
        `INSERT INTO storage_settings (id, mode, secondary_path, online_primary_enabled, online_connection_enc, last_backup_at, last_backup_error, updated_at)
         VALUES (1, 'local_only', NULL, 0, NULL, NULL, NULL, ?)`
      )
      .run(now);
  }

  const gst = database.prepare("SELECT id FROM gst_settings WHERE id = 1").get();
  if (!gst) {
    database
      .prepare(
        `INSERT INTO gst_settings (id, rate_percent, split_mode, price_mode, hsn_code, fy_start_month, updated_at)
         VALUES (1, 18, 'cgst_sgst', 'inclusive', NULL, 4, ?)`
      )
      .run(now);
  }

  const receipt = database.prepare("SELECT id FROM receipt_settings WHERE id = 1").get();
  if (!receipt) {
    database
      .prepare(
        `INSERT INTO receipt_settings (id, paper_width_mm, header_text, footer_text, thank_you_text, updated_at)
         VALUES (1, 58, NULL, NULL, 'Thank you! Visit again.', ?)`
      )
      .run(now);
  }

  const staff = database.prepare("SELECT id FROM staff_settings WHERE id = 1").get();
  if (!staff) {
    database
      .prepare(
        `INSERT INTO staff_settings (id, role, updated_at) VALUES (1, 'owner', ?)`
      )
      .run(now);
  }

  const loyalty = database.prepare("SELECT id FROM loyalty_rules WHERE id = 1").get();
  if (!loyalty) {
    database
      .prepare(
        `INSERT INTO loyalty_rules (
          id, points_per_rupee, paise_per_point_redeem, silver_threshold_paise,
          gold_threshold_paise, stamp_visits_required, stamp_reward_paise, updated_at
        ) VALUES (1, 1, 100, 5000000, 20000000, 10, 5000, ?)`
      )
      .run(now);
  }

  const providers = database.prepare("SELECT id FROM provider_settings WHERE id = 1").get();
  if (!providers) {
    database
      .prepare(
        `INSERT INTO provider_settings (
          id, upi_enabled, cards_enabled, other_enabled,
          primary_provider, backup_provider, agents_enabled, updated_at
        ) VALUES (1, 1, 0, 0, 'upi_direct', NULL, 0, ?)`
      )
      .run(now);
  }

  // Ensure at least one default shop for multi-shop UX
  const shopCount = database.prepare("SELECT COUNT(*) as c FROM shops WHERE deleted_at IS NULL").get() as {
    c: number;
  };
  const { display_name: shopName } = database
    .prepare("SELECT display_name FROM merchant_config WHERE id = 1")
    .get() as { display_name: string };
  if (shopCount.c === 0) {
    const id = "shop_default";
    database
      .prepare(
        `INSERT INTO shops (id, name, business_type, vpa_override, is_active, min_margin_percent, under_margin_mode, created_at, updated_at, deleted_at)
         VALUES (?, ?, 'retail', NULL, 1, 0, 'warn', ?, ?, NULL)`
      )
      .run(id, shopName || "Main shop", now, now);
  }

  // Older versions named the shop in Setup but kept the first shop's starting name, which is
  // what customers and receipts show.
  if (from > 0 && from < 6 && shopCount.c === 1) {
    database
      .prepare(
        `UPDATE shops SET name = ?, updated_at = ?
         WHERE deleted_at IS NULL AND name IN (?, 'Merchant', 'Demo Merchant') AND name != ?`
      )
      .run(shopName, now, config.displayName, shopName);
  }

  migrateRestoredFeatures(database);

  database
    .prepare(
      `INSERT INTO app_meta (key, value) VALUES ('schema_version', '${SCHEMA_VERSION}')
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run();
}
