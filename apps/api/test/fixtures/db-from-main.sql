-- Database written by main before auto-confirm was restored (after PR #14). Every value is made up.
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
);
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
, shop_id TEXT, taxable_paise INTEGER, cgst_paise INTEGER, sgst_paise INTEGER, igst_paise INTEGER, gst_rate_percent REAL, gst_split_mode TEXT, gst_price_mode TEXT, provider_id TEXT NOT NULL DEFAULT 'upi_direct');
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
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id TEXT,
  action TEXT NOT NULL,
  detail TEXT,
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
CREATE TABLE gst_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  rate_percent REAL NOT NULL DEFAULT 18,
  split_mode TEXT NOT NULL DEFAULT 'cgst_sgst',
  price_mode TEXT NOT NULL DEFAULT 'inclusive',
  hsn_code TEXT,
  fy_start_month INTEGER NOT NULL DEFAULT 4,
  updated_at TEXT NOT NULL
);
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
CREATE TABLE app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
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
CREATE TABLE agent_api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'default',
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
INSERT INTO merchant_config (id, primary_vpa, secondary_vpa, display_name, brand_name, accent_color, logo_url, webhook_url, webhook_secret, updated_at) VALUES (1, 'mainshop@upi', NULL, 'Main Shop', 'NXPayment', '#0B6E4F', NULL, NULL, 'fixture-webhook-secret', '2026-12-28T14:33:17.498Z');
INSERT INTO payments (id, merchant_order_id, amount_paise, currency, status, note, receiving_vpa, receiving_name, upi_uri, idempotency_key, confirm_duplicate, created_at, updated_at, expires_at, confirmed_at, failure_reason, shop_id, taxable_paise, cgst_paise, sgst_paise, igst_paise, gst_rate_percent, gst_split_mode, gst_price_mode, provider_id) VALUES ('zKtU7g59XMPxGJke', NULL, 77700, 'INR', 'SUCCESS', 'paid', 'mainshop@upi', 'Main Shop', 'upi://pay?pa=mainshop%40upi&pn=Main+Shop&am=777.00&cu=INR&tn=paid&tr=zKtU7g59XMPxGJke', NULL, 0, '2026-12-28T14:33:17.571Z', '2026-12-28T14:33:17.572Z', '2026-12-28T14:38:17.571Z', '2026-12-28T14:33:17.572Z', NULL, 'shop_default', 65847, 5926, 5927, 0, 18, 'cgst_sgst', 'inclusive', 'upi_direct');
INSERT INTO payments (id, merchant_order_id, amount_paise, currency, status, note, receiving_vpa, receiving_name, upi_uri, idempotency_key, confirm_duplicate, created_at, updated_at, expires_at, confirmed_at, failure_reason, shop_id, taxable_paise, cgst_paise, sgst_paise, igst_paise, gst_rate_percent, gst_split_mode, gst_price_mode, provider_id) VALUES ('PWlIkcNAYRwU-r9a', NULL, 8800, 'INR', 'ACTIVE', 'open', 'mainshop@upi', 'Main Shop', 'upi://pay?pa=mainshop%40upi&pn=Main+Shop&am=88.00&cu=INR&tn=open&tr=PWlIkcNAYRwU-r9a', NULL, 0, '2026-12-28T14:33:17.573Z', '2026-12-28T14:33:17.573Z', '2026-12-28T14:38:17.573Z', NULL, NULL, 'shop_default', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'upi_direct');
INSERT INTO webhook_deliveries (id, payment_id, event, payload, status, response_code, error, created_at) VALUES ('ANS6ucCJ5Ijq0-ahPaF5A', 'zKtU7g59XMPxGJke', 'payment.success', '{"event":"payment.success","payment":{"id":"zKtU7g59XMPxGJke","merchantOrderId":null,"amountPaise":77700,"currency":"INR","status":"SUCCESS","note":"paid","upiUri":"upi://pay?pa=mainshop%40upi&pn=Main+Shop&am=777.00&cu=INR&tn=paid&tr=zKtU7g59XMPxGJke","receivingVpa":"mainshop@upi","receivingName":"Main Shop","idempotencyKey":null,"createdAt":"2026-12-28T14:33:17.571Z","updatedAt":"2026-12-28T14:33:17.572Z","expiresAt":"2026-12-28T14:38:17.571Z","confirmedAt":"2026-12-28T14:33:17.572Z","providerId":"upi_direct"},"deliveredAt":"2026-12-28T14:33:17.573Z"}', 'skipped_no_url', NULL, 'No webhook URL configured — payload logged only', '2026-12-28T14:33:17.573Z');
INSERT INTO audit_log (id, payment_id, action, detail, created_at) VALUES (1, 'zKtU7g59XMPxGJke', 'created', 'amount=77700;shop=shop_default;provider=upi_direct', '2026-12-28T14:33:17.572Z');
INSERT INTO audit_log (id, payment_id, action, detail, created_at) VALUES (2, 'zKtU7g59XMPxGJke', 'status:PROCESSING', 'merchant confirm started', '2026-12-28T14:33:17.572Z');
INSERT INTO audit_log (id, payment_id, action, detail, created_at) VALUES (3, 'zKtU7g59XMPxGJke', 'status:SUCCESS', NULL, '2026-12-28T14:33:17.572Z');
INSERT INTO audit_log (id, payment_id, action, detail, created_at) VALUES (4, 'PWlIkcNAYRwU-r9a', 'created', 'amount=8800;shop=shop_default;provider=upi_direct', '2026-12-28T14:33:17.574Z');
INSERT INTO storage_settings (id, mode, secondary_path, online_primary_enabled, online_connection_enc, last_backup_at, last_backup_error, updated_at) VALUES (1, 'online_primary', NULL, 0, '86f127e480502c6ca260bbff:489cd800b63d210e919db807b8e8b2e9:c5297e3f7d6c0db5f64c75d94c78aa629f2c428cec31523e767f1cb3b6c930de0be747743e26af16a0f2be12124819a13ecc', NULL, NULL, '2026-12-28T14:33:17.619Z');
INSERT INTO gst_settings (id, rate_percent, split_mode, price_mode, hsn_code, fy_start_month, updated_at) VALUES (1, 18, 'cgst_sgst', 'inclusive', NULL, 4, '2026-12-28T14:33:17.498Z');
INSERT INTO shops (id, name, business_type, vpa_override, is_active, min_margin_percent, under_margin_mode, created_at, updated_at, deleted_at) VALUES ('shop_default', 'Main Shop', 'retail', NULL, 1, 0, 'warn', '2026-12-28T14:33:17.498Z', '2026-12-28T14:33:17.498Z', NULL);
INSERT INTO observed_credits (id, amount_paise, observed_at, utr, source, note, matched_payment_id, created_at) VALUES ('oc_YgQKj46S_L', 77700, '2026-12-28T14:33:17.572Z', '323456789012', 'manual', NULL, 'zKtU7g59XMPxGJke', '2026-12-28T14:33:17.572Z');
INSERT INTO observed_credits (id, amount_paise, observed_at, utr, source, note, matched_payment_id, created_at) VALUES ('oc_r2-Xi0eGoc', 100, '2026-12-28T14:33:17.573Z', NULL, 'manual', NULL, NULL, '2026-12-28T14:33:17.573Z');
INSERT INTO inventory_items (id, shop_id, location_id, name, sku, qty, unit_price_paise, bulk_qty, bulk_cost_paise, pack_size, batch_no, expiry_date, sale_mode, weight_unit, created_at, updated_at, deleted_at) VALUES ('inv_jaOUDcy1HP', 'shop_default', NULL, 'Soap', NULL, 5, 4000, 10, 30000, NULL, NULL, NULL, 'unit', NULL, '2026-12-28T14:33:17.657Z', '2026-12-28T14:33:17.657Z', NULL);
INSERT INTO staff_settings (id, role, updated_at) VALUES (1, 'owner', '2026-12-28T14:33:17.498Z');
INSERT INTO loyalty_rules (id, points_per_rupee, paise_per_point_redeem, silver_threshold_paise, gold_threshold_paise, stamp_visits_required, stamp_reward_paise, updated_at) VALUES (1, 1, 100, 5000000, 20000000, 10, 5000, '2026-12-28T14:33:17.498Z');
INSERT INTO receipt_settings (id, paper_width_mm, header_text, footer_text, thank_you_text, updated_at) VALUES (1, 58, NULL, NULL, 'Thank you! Visit again.', '2026-12-28T14:33:17.498Z');
INSERT INTO app_meta (key, value) VALUES ('schema_version', '5');
INSERT INTO provider_settings (id, upi_enabled, cards_enabled, other_enabled, primary_provider, backup_provider, agents_enabled, updated_at) VALUES (1, 1, 0, 0, 'upi_direct', NULL, 0, '2026-12-28T14:33:17.498Z');
CREATE INDEX idx_payments_status ON payments(status);
CREATE INDEX idx_payments_amount_status ON payments(amount_paise, status);
CREATE INDEX idx_payments_created ON payments(created_at);
CREATE INDEX idx_loyalty_customers_phone ON loyalty_customers(phone);
CREATE INDEX idx_loyalty_ledger_customer ON loyalty_ledger(customer_id);
CREATE INDEX idx_inventory_shop ON inventory_items(shop_id);
CREATE INDEX idx_locations_shop ON locations(shop_id);
CREATE INDEX idx_payments_shop ON payments(shop_id);
