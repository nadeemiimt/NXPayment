PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE merchant_config (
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
    , auto_confirm_enabled INTEGER NOT NULL DEFAULT 0, android_auto_confirm INTEGER NOT NULL DEFAULT 0, email_auto_confirm INTEGER NOT NULL DEFAULT 0, email_provider TEXT, email_address TEXT, email_secret TEXT, email_connected_at TEXT, single_slot_fifo INTEGER NOT NULL DEFAULT 1, hide_nx_chrome INTEGER NOT NULL DEFAULT 0, whatsapp_otp_enabled INTEGER NOT NULL DEFAULT 0, whatsapp_otp_phone TEXT, whatsapp_verified_at TEXT);
INSERT INTO merchant_config VALUES(1,'demo-shop@upi',NULL,'Demo Merchant','NXPayment','#0B6E4F',NULL,NULL,'change-me-webhook-secret','2026-12-28T14:36:37.090Z',0,0,0,NULL,NULL,NULL,NULL,1,0,0,NULL,NULL);
CREATE TABLE payments (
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
    , risk_score INTEGER NOT NULL DEFAULT 0, risk_signals TEXT, method TEXT NOT NULL DEFAULT 'upi', rail_id TEXT NOT NULL DEFAULT 'upi_direct', shop_id TEXT, taxable_paise INTEGER, cgst_paise INTEGER, sgst_paise INTEGER, igst_paise INTEGER, gst_rate_percent REAL, gst_split_mode TEXT, gst_price_mode TEXT, provider_id TEXT NOT NULL DEFAULT 'upi_direct');
INSERT INTO payments VALUES('b_tk3-tf5zBAIPA5',NULL,12000,'INR','SUCCESS','Bill 12000','demo-shop@upi','Demo Merchant','upi://pay?pa=demo-shop%40upi&pn=Demo+Merchant&am=120.00&cu=INR&tn=Bill+12000&tr=b_tk3-tf5zBAIPA5',NULL,0,'2026-12-28T14:36:42.060Z','2026-12-28T14:36:42.116Z','2026-12-28T14:41:42.060Z','2026-12-28T14:36:42.116Z',NULL,15,'{"velocity5m":1,"sameAmountOpen":1,"recentFailed":0,"fifoOverride":false,"largeAmount":false}','upi','upi_direct',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('UnPIGGlCSuKYtyph',NULL,45050,'INR','FAILED','Bill 45050','demo-shop@upi','Demo Merchant','upi://pay?pa=demo-shop%40upi&pn=Demo+Merchant&am=450.50&cu=INR&tn=Bill+45050&tr=UnPIGGlCSuKYtyph',NULL,0,'2026-12-28T14:36:42.128Z','2026-12-28T14:36:42.181Z','2026-12-28T14:41:42.128Z',NULL,'Rejected by merchant',25,'{"velocity5m":2,"sameAmountOpen":1,"recentFailed":0,"fifoOverride":false,"largeAmount":false}','upi','upi_direct',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('i4Gf7psWMETirhSn',NULL,9900,'INR','ACTIVE','Bill 9900','demo-shop@upi','Demo Merchant','upi://pay?pa=demo-shop%40upi&pn=Demo+Merchant&am=99.00&cu=INR&tn=Bill+9900&tr=i4Gf7psWMETirhSn',NULL,0,'2026-12-28T14:36:42.192Z','2026-12-28T14:36:42.192Z','2026-12-28T14:41:42.192Z',NULL,NULL,43,'{"velocity5m":3,"sameAmountOpen":1,"recentFailed":1,"fifoOverride":false,"largeAmount":false}','upi','upi_direct',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
CREATE TABLE webhook_deliveries (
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
INSERT INTO webhook_deliveries VALUES('_kX64X7DwOjqad2nPpHtw','b_tk3-tf5zBAIPA5','payment.success','{"event":"payment.success","payment":{"id":"b_tk3-tf5zBAIPA5","merchantOrderId":null,"amountPaise":12000,"currency":"INR","status":"SUCCESS","note":"Bill 12000","upiUri":"upi://pay?pa=demo-shop%40upi&pn=Demo+Merchant&am=120.00&cu=INR&tn=Bill+12000&tr=b_tk3-tf5zBAIPA5","receivingVpa":"demo-shop@upi","receivingName":"Demo Merchant","idempotencyKey":null,"createdAt":"2026-12-28T14:36:42.060Z","updatedAt":"2026-12-28T14:36:42.116Z","expiresAt":"2026-12-28T14:41:42.060Z","confirmedAt":"2026-12-28T14:36:42.116Z","riskScore":15,"riskSignals":{"velocity5m":1,"sameAmountOpen":1,"recentFailed":0,"fifoOverride":false,"largeAmount":false},"method":"upi","railId":"upi_direct"},"deliveredAt":"2026-12-28T14:36:42.116Z"}','skipped_no_url',NULL,'No webhook URL configured — payload logged only','2026-12-28T14:36:42.117Z');
INSERT INTO webhook_deliveries VALUES('WTKA8xlIyIQ4mSMAJRym7','UnPIGGlCSuKYtyph','payment.failed','{"event":"payment.failed","payment":{"id":"UnPIGGlCSuKYtyph","merchantOrderId":null,"amountPaise":45050,"currency":"INR","status":"FAILED","note":"Bill 45050","upiUri":"upi://pay?pa=demo-shop%40upi&pn=Demo+Merchant&am=450.50&cu=INR&tn=Bill+45050&tr=UnPIGGlCSuKYtyph","receivingVpa":"demo-shop@upi","receivingName":"Demo Merchant","idempotencyKey":null,"createdAt":"2026-12-28T14:36:42.128Z","updatedAt":"2026-12-28T14:36:42.181Z","expiresAt":"2026-12-28T14:41:42.128Z","confirmedAt":null,"riskScore":25,"riskSignals":{"velocity5m":2,"sameAmountOpen":1,"recentFailed":0,"fifoOverride":false,"largeAmount":false},"method":"upi","railId":"upi_direct"},"deliveredAt":"2026-12-28T14:36:42.181Z"}','skipped_no_url',NULL,'No webhook URL configured — payload logged only','2026-12-28T14:36:42.181Z');
CREATE TABLE audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_id TEXT,
      action TEXT NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL
    );
INSERT INTO audit_log VALUES(1,'b_tk3-tf5zBAIPA5','created','amount=12000 risk=15','2026-12-28T14:36:42.062Z');
INSERT INTO audit_log VALUES(2,'b_tk3-tf5zBAIPA5','status:PROCESSING','merchant confirm started','2026-12-28T14:36:42.116Z');
INSERT INTO audit_log VALUES(3,'b_tk3-tf5zBAIPA5','status:SUCCESS',NULL,'2026-12-28T14:36:42.116Z');
INSERT INTO audit_log VALUES(4,'UnPIGGlCSuKYtyph','created','amount=45050 risk=25','2026-12-28T14:36:42.129Z');
INSERT INTO audit_log VALUES(5,'UnPIGGlCSuKYtyph','status:FAILED','Rejected by merchant','2026-12-28T14:36:42.181Z');
INSERT INTO audit_log VALUES(6,'i4Gf7psWMETirhSn','created','amount=9900 risk=43','2026-12-28T14:36:42.192Z');
CREATE TABLE credit_observations (
      id TEXT PRIMARY KEY,
      payment_id TEXT,
      amount_paise INTEGER,
      utr TEXT,
      source TEXT NOT NULL,
      raw_text TEXT,
      outcome TEXT NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL
    );
CREATE TABLE merchant_alerts (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      severity TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      payment_id TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    , dismissed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE merchant_oauth_app (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      gmail_client_id_enc TEXT,
      gmail_client_id_last4 TEXT,
      gmail_client_secret_enc TEXT,
      gmail_client_secret_last4 TEXT,
      redirect_uris_json TEXT,
      javascript_origins_json TEXT,
      updated_at TEXT NOT NULL
    );
CREATE TABLE whatsapp_otp_challenges (
      id TEXT PRIMARY KEY,
      phone_e164 TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      purpose TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      verified_at TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
CREATE TABLE storage_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      mode TEXT NOT NULL DEFAULT 'local_only',
      secondary_path TEXT,
      online_primary_enabled INTEGER NOT NULL DEFAULT 0,
      online_connection_enc TEXT,
      last_backup_at TEXT,
      last_backup_error TEXT,
      updated_at TEXT NOT NULL
    );
INSERT INTO storage_settings VALUES(1,'local_only',NULL,0,NULL,NULL,NULL,'2026-12-28T14:37:17.222Z');
CREATE TABLE gst_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      rate_percent REAL NOT NULL DEFAULT 18,
      split_mode TEXT NOT NULL DEFAULT 'cgst_sgst',
      price_mode TEXT NOT NULL DEFAULT 'inclusive',
      hsn_code TEXT,
      fy_start_month INTEGER NOT NULL DEFAULT 4,
      updated_at TEXT NOT NULL
    );
INSERT INTO gst_settings VALUES(1,18.0,'cgst_sgst','inclusive',NULL,4,'2026-12-28T14:37:17.222Z');
CREATE TABLE shops (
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
INSERT INTO shops VALUES('shop_default','Merchant','retail',NULL,1,0.0,'warn','2026-12-28T14:37:17.222Z','2026-12-28T14:37:17.222Z',NULL);
CREATE TABLE observed_credits (
      id TEXT PRIMARY KEY,
      amount_paise INTEGER NOT NULL,
      observed_at TEXT NOT NULL,
      utr TEXT,
      source TEXT,
      note TEXT,
      matched_payment_id TEXT,
      created_at TEXT NOT NULL
    );
CREATE TABLE locations (
      id TEXT PRIMARY KEY,
      shop_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      FOREIGN KEY (shop_id) REFERENCES shops(id)
    );
CREATE TABLE inventory_items (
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
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      FOREIGN KEY (shop_id) REFERENCES shops(id),
      FOREIGN KEY (location_id) REFERENCES locations(id)
    );
CREATE TABLE sale_lines (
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
CREATE TABLE staff_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      role TEXT NOT NULL DEFAULT 'owner',
      updated_at TEXT NOT NULL
    );
INSERT INTO staff_settings VALUES(1,'owner','2026-12-28T14:37:17.222Z');
CREATE TABLE loyalty_rules (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      points_per_rupee REAL NOT NULL DEFAULT 1,
      paise_per_point_redeem INTEGER NOT NULL DEFAULT 100,
      silver_threshold_paise INTEGER NOT NULL DEFAULT 5000000,
      gold_threshold_paise INTEGER NOT NULL DEFAULT 20000000,
      stamp_visits_required INTEGER NOT NULL DEFAULT 10,
      stamp_reward_paise INTEGER NOT NULL DEFAULT 5000,
      updated_at TEXT NOT NULL
    );
INSERT INTO loyalty_rules VALUES(1,1.0,100,5000000,20000000,10,5000,'2026-12-28T14:37:17.222Z');
CREATE TABLE loyalty_customers (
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
CREATE TABLE loyalty_ledger (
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
CREATE TABLE display_sessions (
      code TEXT PRIMARY KEY,
      shop_id TEXT,
      label TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (shop_id) REFERENCES shops(id)
    );
CREATE TABLE receipt_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      paper_width_mm INTEGER NOT NULL DEFAULT 58,
      header_text TEXT,
      footer_text TEXT,
      thank_you_text TEXT,
      updated_at TEXT NOT NULL
    );
INSERT INTO receipt_settings VALUES(1,58,NULL,NULL,'Thank you! Visit again.','2026-12-28T14:37:17.222Z');
CREATE TABLE app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
INSERT INTO app_meta VALUES('schema_version','5');
CREATE TABLE provider_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      upi_enabled INTEGER NOT NULL DEFAULT 1,
      cards_enabled INTEGER NOT NULL DEFAULT 0,
      other_enabled INTEGER NOT NULL DEFAULT 0,
      primary_provider TEXT NOT NULL DEFAULT 'upi_direct',
      backup_provider TEXT,
      agents_enabled INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
INSERT INTO provider_settings VALUES(1,1,0,0,'upi_direct',NULL,0,'2026-12-28T14:37:17.222Z');
CREATE TABLE agent_api_keys (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL DEFAULT 'default',
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked_at TEXT
    );
DELETE FROM sqlite_sequence;
INSERT INTO sqlite_sequence VALUES('audit_log',6);
CREATE INDEX idx_payments_status ON payments(status);
CREATE INDEX idx_payments_amount_status ON payments(amount_paise, status);
CREATE INDEX idx_payments_created ON payments(created_at);
CREATE INDEX idx_credit_obs_utr ON credit_observations(utr);
CREATE INDEX idx_credit_obs_created ON credit_observations(created_at);
CREATE INDEX idx_alerts_created ON merchant_alerts(created_at);
CREATE INDEX idx_otp_phone ON whatsapp_otp_challenges(phone_e164);
CREATE INDEX idx_loyalty_customers_phone ON loyalty_customers(phone);
CREATE INDEX idx_loyalty_ledger_customer ON loyalty_ledger(customer_id);
CREATE INDEX idx_inventory_shop ON inventory_items(shop_id);
CREATE INDEX idx_locations_shop ON locations(shop_id);
CREATE INDEX idx_payments_shop ON payments(shop_id);
COMMIT;
