-- Database written by the older auto-confirm branches (PR #2 to #7). Every value is made up.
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
, risk_score INTEGER NOT NULL DEFAULT 0, risk_signals TEXT, method TEXT NOT NULL DEFAULT 'upi', rail_id TEXT NOT NULL DEFAULT 'upi_direct');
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
CREATE TABLE merchant_secrets (
  key TEXT PRIMARY KEY,
  value_enc TEXT NOT NULL,
  last4 TEXT,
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
CREATE TABLE whatsapp_outbound_audit (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  payment_id TEXT,
  to_phone_masked TEXT NOT NULL,
  mode TEXT NOT NULL,
  ok INTEGER NOT NULL DEFAULT 0,
  message_id TEXT,
  detail TEXT,
  created_at TEXT NOT NULL
);
INSERT INTO merchant_config (id, primary_vpa, secondary_vpa, display_name, brand_name, accent_color, logo_url, webhook_url, webhook_secret, updated_at, auto_confirm_enabled, android_auto_confirm, email_auto_confirm, email_provider, email_address, email_secret, email_connected_at, single_slot_fifo, hide_nx_chrome, whatsapp_otp_enabled, whatsapp_otp_phone, whatsapp_verified_at) VALUES (1, 'oldshop@upi', NULL, 'Old Shop', 'NXPayment', '#0B6E4F', NULL, NULL, 'fixture-webhook-secret', '2026-12-28T14:33:17.010Z', 1, 1, 1, 'gmail', NULL, 'fixture-refresh-token', '2026-12-28T14:33:17.010Z', 1, 1, 0, NULL, NULL);
INSERT INTO payments (id, merchant_order_id, amount_paise, currency, status, note, receiving_vpa, receiving_name, upi_uri, idempotency_key, confirm_duplicate, created_at, updated_at, expires_at, confirmed_at, failure_reason, risk_score, risk_signals, method, rail_id) VALUES ('3MNxVz9EvutNRFkH', NULL, 12300, 'INR', 'SUCCESS', 'paid by sms', 'oldshop@upi', 'Old Shop', 'upi://pay?pa=oldshop%40upi&pn=Old+Shop&am=123.00&cu=INR&tn=paid+by+sms&tr=3MNxVz9EvutNRFkH', NULL, 0, '2026-12-28T14:33:16.960Z', '2026-12-28T14:33:16.962Z', '2026-12-28T14:38:16.960Z', '2026-12-28T14:33:16.962Z', NULL, 15, '{"velocity5m":1,"sameAmountOpen":1,"recentFailed":0,"fifoOverride":false,"largeAmount":false}', 'upi', 'upi_direct');
INSERT INTO payments (id, merchant_order_id, amount_paise, currency, status, note, receiving_vpa, receiving_name, upi_uri, idempotency_key, confirm_duplicate, created_at, updated_at, expires_at, confirmed_at, failure_reason, risk_score, risk_signals, method, rail_id) VALUES ('VCFk7qQ5LN-p5ax_', NULL, 4500, 'INR', 'ACTIVE', 'left open', 'oldshop@upi', 'Old Shop', 'upi://pay?pa=oldshop%40upi&pn=Old+Shop&am=45.00&cu=INR&tn=left+open&tr=VCFk7qQ5LN-p5ax_', NULL, 0, '2026-12-28T14:33:16.964Z', '2026-12-28T14:33:16.964Z', '2026-12-28T14:38:16.964Z', NULL, NULL, 25, '{"velocity5m":2,"sameAmountOpen":1,"recentFailed":0,"fifoOverride":false,"largeAmount":false}', 'upi', 'upi_direct');
INSERT INTO payments (id, merchant_order_id, amount_paise, currency, status, note, receiving_vpa, receiving_name, upi_uri, idempotency_key, confirm_duplicate, created_at, updated_at, expires_at, confirmed_at, failure_reason, risk_score, risk_signals, method, rail_id) VALUES ('G2MaFhqGH8YI3OBU', NULL, 9900, 'INR', 'SUCCESS', 'cash till sale', 'oldshop@upi', 'Old Shop', 'nxpayment://till/cash/G2MaFhqGH8YI3OBU', NULL, 0, '2026-12-28T14:33:16.965Z', '2026-12-28T14:33:16.965Z', '2026-12-28T15:03:16.965Z', '2026-12-28T14:33:16.965Z', NULL, 0, NULL, 'cash', 'till_desk');
INSERT INTO webhook_deliveries (id, payment_id, event, payload, status, response_code, error, created_at) VALUES ('nkNRu4hSmSvf7UlVkJi0c', '3MNxVz9EvutNRFkH', 'payment.success', '{"event":"payment.success","payment":{"id":"3MNxVz9EvutNRFkH","merchantOrderId":null,"amountPaise":12300,"currency":"INR","status":"SUCCESS","note":"paid by sms","upiUri":"upi://pay?pa=oldshop%40upi&pn=Old+Shop&am=123.00&cu=INR&tn=paid+by+sms&tr=3MNxVz9EvutNRFkH","receivingVpa":"oldshop@upi","receivingName":"Old Shop","idempotencyKey":null,"createdAt":"2026-12-28T14:33:16.960Z","updatedAt":"2026-12-28T14:33:16.962Z","expiresAt":"2026-12-28T14:38:16.960Z","confirmedAt":"2026-12-28T14:33:16.962Z","riskScore":15,"riskSignals":{"velocity5m":1,"sameAmountOpen":1,"recentFailed":0,"fifoOverride":false,"largeAmount":false},"method":"upi","railId":"upi_direct"},"deliveredAt":"2026-12-28T14:33:16.962Z"}', 'skipped_no_url', NULL, 'No webhook URL configured — payload logged only', '2026-12-28T14:33:16.963Z');
INSERT INTO webhook_deliveries (id, payment_id, event, payload, status, response_code, error, created_at) VALUES ('RYCAdmxPlfgwm8A_3bgNV', 'G2MaFhqGH8YI3OBU', 'payment.success', '{"event":"payment.success","payment":{"id":"G2MaFhqGH8YI3OBU","merchantOrderId":null,"amountPaise":9900,"currency":"INR","status":"SUCCESS","note":"cash till sale","upiUri":"nxpayment://till/cash/G2MaFhqGH8YI3OBU","receivingVpa":"oldshop@upi","receivingName":"Old Shop","idempotencyKey":null,"createdAt":"2026-12-28T14:33:16.965Z","updatedAt":"2026-12-28T14:33:16.965Z","expiresAt":"2026-12-28T15:03:16.965Z","confirmedAt":"2026-12-28T14:33:16.965Z","riskScore":0,"riskSignals":null,"method":"cash","railId":"till_desk"},"deliveredAt":"2026-12-28T14:33:16.965Z"}', 'skipped_no_url', NULL, 'No webhook URL configured — payload logged only', '2026-12-28T14:33:16.965Z');
INSERT INTO audit_log (id, payment_id, action, detail, created_at) VALUES (1, '3MNxVz9EvutNRFkH', 'created', 'amount=12300 risk=15', '2026-12-28T14:33:16.961Z');
INSERT INTO audit_log (id, payment_id, action, detail, created_at) VALUES (2, '3MNxVz9EvutNRFkH', 'status:PROCESSING', 'merchant confirm started', '2026-12-28T14:33:16.962Z');
INSERT INTO audit_log (id, payment_id, action, detail, created_at) VALUES (3, '3MNxVz9EvutNRFkH', 'status:SUCCESS', NULL, '2026-12-28T14:33:16.962Z');
INSERT INTO audit_log (id, payment_id, action, detail, created_at) VALUES (4, '3MNxVz9EvutNRFkH', 'credit:confirmed', 'source=android_notification utr=123456789012', '2026-12-28T14:33:16.963Z');
INSERT INTO audit_log (id, payment_id, action, detail, created_at) VALUES (5, NULL, 'credit:no_match', 'amount=5500', '2026-12-28T14:33:16.964Z');
INSERT INTO audit_log (id, payment_id, action, detail, created_at) VALUES (6, 'VCFk7qQ5LN-p5ax_', 'created', 'amount=4500 risk=25', '2026-12-28T14:33:16.964Z');
INSERT INTO audit_log (id, payment_id, action, detail, created_at) VALUES (7, 'G2MaFhqGH8YI3OBU', 'till:created', 'method=cash amount=9900', '2026-12-28T14:33:16.965Z');
INSERT INTO audit_log (id, payment_id, action, detail, created_at) VALUES (8, 'G2MaFhqGH8YI3OBU', 'status:PROCESSING', 'merchant confirm started', '2026-12-28T14:33:16.965Z');
INSERT INTO audit_log (id, payment_id, action, detail, created_at) VALUES (9, 'G2MaFhqGH8YI3OBU', 'status:SUCCESS', NULL, '2026-12-28T14:33:16.965Z');
INSERT INTO credit_observations (id, payment_id, amount_paise, utr, source, raw_text, outcome, detail, created_at) VALUES ('B5QdXS2BngHPWdSm', '3MNxVz9EvutNRFkH', 12300, '123456789012', 'android_notification', 'Rs.123.00 credited to a/c XX1 from rahul@okaxis UPI Ref 123456789012', 'confirmed', 'auto-confirm via android_notification', '2026-12-28T14:33:16.963Z');
INSERT INTO credit_observations (id, payment_id, amount_paise, utr, source, raw_text, outcome, detail, created_at) VALUES ('PfkX78LAWq03SrTF', NULL, 5500, '223456789012', 'android_notification', 'Rs.55.00 credited to a/c XX1 UPI Ref 223456789012', 'skipped_no_match', 'no ACTIVE/PROCESSING for amount', '2026-12-28T14:33:16.964Z');
INSERT INTO merchant_alerts (id, kind, severity, title, body, payment_id, read, created_at, dismissed) VALUES ('JymN-ZC9eQEB', 'auto_confirm_success', 'info', 'Auto-confirmed payment', 'Via android_notification UTR 123456789012', '3MNxVz9EvutNRFkH', 0, '2026-12-28T14:33:16.963Z', 0);
INSERT INTO merchant_alerts (id, kind, severity, title, body, payment_id, read, created_at, dismissed) VALUES ('AT5ve7UV4lJg', 'till_sale', 'info', 'Till cash sale confirmed', 'Amount recorded at counter.', 'G2MaFhqGH8YI3OBU', 0, '2026-12-28T14:33:16.965Z', 0);
INSERT INTO merchant_alerts (id, kind, severity, title, body, payment_id, read, created_at, dismissed) VALUES ('HwRRzTnzvPHe', 'high_risk', 'warning', 'Old alert', NULL, NULL, 0, '2026-12-28T14:33:17.011Z', 0);
INSERT INTO merchant_oauth_app (id, gmail_client_id_enc, gmail_client_id_last4, gmail_client_secret_enc, gmail_client_secret_last4, redirect_uris_json, javascript_origins_json, updated_at) VALUES (1, 'v1:U_dFGx6DwGZ11m8l:Rf4BGltG97-WEr9Q-8f_vg:uw8iHHzugPm0RusWpXtQQZ5-MPHlwr0MAEbKHscWQ-cOoW8xFFPRMWqu', 'abcd', 'v1:67oVcPfnsDQkl4Pu:LedBzTbTL0EKauxV-iCW1Q:m_UNylCAVCH2d8rKjq3gMVpnCdTz', 'cret', NULL, NULL, '2026-12-28T14:33:16.965Z');
INSERT INTO merchant_secrets (key, value_enc, last4, updated_at) VALUES ('WHATSAPP_TOKEN', 'v1:71eca8_ZMmfSfh2-:XrePfpeSs_N2T7invxN84A:H3_-d_IS7Y1E3eK_8OQ6KG-o0_RmXw', 'oken', '2026-12-28T14:33:17.010Z');
INSERT INTO merchant_secrets (key, value_enc, last4, updated_at) VALUES ('WHATSAPP_PHONE_ID', 'v1:3YNx2iDQITnPTEtW:AGHpwYUBZWB9HmpV_cxZaQ:cgfpZHgvHQIEwEab', '3210', '2026-12-28T14:33:17.011Z');
INSERT INTO whatsapp_otp_challenges (id, phone_e164, code_hash, purpose, expires_at, verified_at, attempts, created_at) VALUES ('iIdkefiKqFjL_Qho', '+919876543210', '29d37fcc0cf64171f715e6d958cb150e30482a60b0be6488020a9a02018d82f0', 'checkout_gate', '2026-12-28T14:43:17.010Z', NULL, 0, '2026-12-28T14:33:17.010Z');
INSERT INTO whatsapp_outbound_audit (id, kind, payment_id, to_phone_masked, mode, ok, message_id, detail, created_at) VALUES ('LEYBTLNUE3XNoa92', 'otp', NULL, '+91…3210', 'stub', 1, NULL, 'Dry-run OTP 148800 for +919876543210 (set WHATSAPP_TOKEN + WHATSAPP_PHONE_ID for live Meta Cloud)', '2026-12-28T14:33:17.010Z');
CREATE INDEX idx_payments_status ON payments(status);
CREATE INDEX idx_payments_amount_status ON payments(amount_paise, status);
CREATE INDEX idx_payments_created ON payments(created_at);
CREATE INDEX idx_credit_obs_utr ON credit_observations(utr);
CREATE INDEX idx_credit_obs_created ON credit_observations(created_at);
CREATE INDEX idx_alerts_created ON merchant_alerts(created_at);
CREATE INDEX idx_otp_phone ON whatsapp_otp_challenges(phone_e164);
CREATE INDEX idx_wa_out_created ON whatsapp_outbound_audit(created_at);
