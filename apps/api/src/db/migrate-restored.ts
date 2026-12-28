import type Database from "better-sqlite3";
import { encryptSecret, isEncryptedWithCurrentKey, last4, tryDecryptSecret } from "../lib/secrets.js";

type Db = Database.Database;

function tableExists(db: Db, table: string): boolean {
  return !!db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table);
}

function hasColumn(db: Db, table: string, column: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return cols.some((c) => c.name === column);
}

function addColumn(db: Db, table: string, column: string, ddl: string): void {
  if (!hasColumn(db, table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
}

/**
 * Tables and columns for auto-confirm, alerts, WhatsApp and the till.
 *
 * A local database may come from `main` or from the older auto-confirm branches, which
 * used some of the same names. Everything here is additive and safe to run on each boot;
 * data from the older branches is copied across, never dropped.
 */
export function migrateRestoredFeatures(db: Db): void {
  const movedPlaintext = db.transaction(() => {
    createSchema(db);
    importOldCredits(db);
    linkOldPaymentsToShop(db);
    return moveSecrets(db);
  })();

  if (movedPlaintext) {
    // Rewrites the file so the old plaintext does not linger in free pages or the WAL.
    db.exec("VACUUM");
    db.pragma("wal_checkpoint(TRUNCATE)");
  }
}

function createSchema(db: Db): void {
  const settings: Array<[string, string]> = [
    ["auto_confirm_enabled", "INTEGER NOT NULL DEFAULT 0"],
    ["email_provider", "TEXT"],
    ["email_address", "TEXT"],
    ["email_connected_at", "TEXT"],
    ["email_checked_at", "TEXT"],
    ["email_error", "TEXT"],
    ["trusted_senders", "TEXT NOT NULL DEFAULT ''"],
    ["single_slot_fifo", "INTEGER NOT NULL DEFAULT 0"],
    ["hide_nx_chrome", "INTEGER NOT NULL DEFAULT 0"],
    ["whatsapp_otp_enabled", "INTEGER NOT NULL DEFAULT 0"],
  ];
  for (const [column, ddl] of settings) addColumn(db, "merchant_config", column, ddl);

  addColumn(db, "payments", "method", "TEXT NOT NULL DEFAULT 'upi'");
  addColumn(db, "payments", "cash_tendered_paise", "INTEGER");
  addColumn(db, "payments", "change_paise", "INTEGER");
  addColumn(db, "payments", "risk_score", "INTEGER NOT NULL DEFAULT 0");
  addColumn(db, "payments", "risk_signals", "TEXT");
  addColumn(db, "payments", "pay_code", "TEXT");

  addColumn(db, "observed_credits", "outcome", "TEXT NOT NULL DEFAULT 'recorded'");
  addColumn(db, "observed_credits", "payer", "TEXT");
  addColumn(db, "observed_credits", "external_id", "TEXT");
  addColumn(db, "observed_credits", "pay_code", "TEXT");
  if (tableExists(db, "auth_sessions")) {
    addColumn(db, "auth_sessions", "sms_last_seen_at", "TEXT");
  }

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_observed_external ON observed_credits(external_id)
      WHERE external_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_observed_amount ON observed_credits(amount_paise, observed_at);
    CREATE INDEX IF NOT EXISTS idx_observed_utr ON observed_credits(utr);

    CREATE TABLE IF NOT EXISTS merchant_secrets (
      key TEXT PRIMARY KEY,
      value_enc TEXT NOT NULL,
      last4 TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS merchant_alerts (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      severity TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      payment_id TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_alerts_created ON merchant_alerts(created_at);

    CREATE TABLE IF NOT EXISTS oauth_states (
      state_hash TEXT PRIMARY KEY,
      verifier_enc TEXT NOT NULL,
      return_origin TEXT,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS gmail_seen (
      message_id TEXT PRIMARY KEY,
      seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS whatsapp_otp_challenges (
      id TEXT PRIMARY KEY,
      phone_e164 TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      purpose TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      verified_at TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_otp_phone ON whatsapp_otp_challenges(phone_e164);
  `);
  addColumn(db, "merchant_alerts", "dismissed", "INTEGER NOT NULL DEFAULT 0");
  addColumn(db, "whatsapp_otp_challenges", "pass_hash", "TEXT");
  addColumn(db, "whatsapp_otp_challenges", "used_at", "TEXT");
}

function importOldCredits(db: Db): void {
  if (!tableExists(db, "credit_observations")) return;
  db.exec(`
    INSERT OR IGNORE INTO observed_credits
      (id, amount_paise, observed_at, utr, source, note, matched_payment_id, created_at, outcome)
    SELECT 'old_' || id, amount_paise, created_at, utr, source, NULL,
           CASE WHEN outcome = 'confirmed' THEN payment_id END,
           created_at,
           CASE outcome WHEN 'confirmed' THEN 'confirmed' WHEN 'idempotent' THEN 'duplicate' ELSE 'recorded' END
    FROM credit_observations WHERE amount_paise IS NOT NULL
  `);
  if (hasColumn(db, "payments", "rail_id")) {
    db.exec(`
      UPDATE payments SET provider_id = rail_id
      WHERE method <> 'upi' AND provider_id = 'upi_direct' AND rail_id <> 'upi_direct'
    `);
  }
}

/** Older branches had no shops, so their payments would be missing from every per-shop report. */
function linkOldPaymentsToShop(db: Db): void {
  if (!tableExists(db, "credit_observations")) return;
  const key = "old_payments_linked_to_shop";
  if (db.prepare(`SELECT 1 FROM app_meta WHERE key = ?`).get(key)) return;
  db.exec(`
    UPDATE payments SET shop_id = (
      SELECT id FROM shops WHERE deleted_at IS NULL ORDER BY is_active DESC, created_at ASC LIMIT 1
    ) WHERE shop_id IS NULL
  `);
  db.prepare(`INSERT INTO app_meta (key, value) VALUES (?, '1')`).run(key);
}

function moveSecrets(db: Db): boolean {
  let movedPlaintext = false;
  const now = new Date().toISOString();

  const store = (key: string, plain: string) => {
    db.prepare(
      `INSERT INTO merchant_secrets (key, value_enc, last4, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO NOTHING`
    ).run(key, encryptSecret(plain), last4(plain), now);
  };

  const row = db.prepare(`SELECT * FROM merchant_config WHERE id = 1`).get() as Record<
    string,
    string | null
  >;

  if (row.webhook_secret) {
    store("WEBHOOK_SECRET", row.webhook_secret);
    db.prepare(`UPDATE merchant_config SET webhook_secret = '' WHERE id = 1`).run();
    movedPlaintext = true;
  }
  if (row.email_secret) {
    store(row.email_provider === "yahoo" ? "YAHOO_APP_PASSWORD" : "GMAIL_REFRESH_TOKEN", row.email_secret);
    db.prepare(`UPDATE merchant_config SET email_secret = NULL WHERE id = 1`).run();
    movedPlaintext = true;
  }

  if (tableExists(db, "merchant_oauth_app")) {
    const app = db.prepare(`SELECT * FROM merchant_oauth_app WHERE id = 1`).get() as
      | Record<string, string | null>
      | undefined;
    for (const [column, key] of [
      ["gmail_client_id_enc", "GMAIL_CLIENT_ID"],
      ["gmail_client_secret_enc", "GMAIL_CLIENT_SECRET"],
    ] as const) {
      const plain = tryDecryptSecret(app?.[column]);
      if (!plain) continue;
      store(key, plain);
      db.prepare(`UPDATE merchant_oauth_app SET ${column} = NULL WHERE id = 1`).run();
    }
  }

  if (tableExists(db, "whatsapp_outbound_audit")) {
    // Dry runs used to write the one-time code and the full phone number here.
    const scrubbed = db
      .prepare(
        `UPDATE whatsapp_outbound_audit SET detail = 'Dry run, not sent'
         WHERE mode = 'stub' AND detail <> 'Dry run, not sent'`
      )
      .run();
    movedPlaintext ||= scrubbed.changes > 0;
  }

  const secrets = db.prepare(`SELECT key, value_enc FROM merchant_secrets`).all() as {
    key: string;
    value_enc: string;
  }[];
  for (const s of secrets) {
    if (isEncryptedWithCurrentKey(s.value_enc)) continue;
    const plain = tryDecryptSecret(s.value_enc);
    if (plain == null) continue;
    db.prepare(`UPDATE merchant_secrets SET value_enc = ? WHERE key = ?`).run(encryptSecret(plain), s.key);
  }

  const storage = db.prepare(`SELECT online_connection_enc AS enc FROM storage_settings WHERE id = 1`).get() as
    | { enc: string | null }
    | undefined;
  if (storage?.enc && !isEncryptedWithCurrentKey(storage.enc)) {
    const plain = tryDecryptSecret(storage.enc);
    if (plain != null) {
      db.prepare(`UPDATE storage_settings SET online_connection_enc = ? WHERE id = 1`).run(encryptSecret(plain));
    }
  }

  return movedPlaintext;
}
