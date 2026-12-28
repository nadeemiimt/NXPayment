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
    );
INSERT INTO merchant_config VALUES(1,'demo-shop@upi',NULL,'Demo Merchant','NXPayment','#0B6E4F',NULL,NULL,'change-me-webhook-secret','2026-12-28T14:36:37.140Z');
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
    );
INSERT INTO payments VALUES('aKNFh6fzfd1DHeFH',NULL,12000,'INR','SUCCESS','Bill 12000','demo-shop@upi','Demo Merchant','upi://pay?pa=demo-shop%40upi&pn=Demo+Merchant&am=120.00&cu=INR&tn=Bill+12000&tr=aKNFh6fzfd1DHeFH',NULL,0,'2026-12-28T14:36:41.886Z','2026-12-28T14:36:41.944Z','2026-12-28T14:41:41.886Z','2026-12-28T14:36:41.944Z',NULL);
INSERT INTO payments VALUES('jN4FvWTm5Jm_s0O2',NULL,45050,'INR','FAILED','Bill 45050','demo-shop@upi','Demo Merchant','upi://pay?pa=demo-shop%40upi&pn=Demo+Merchant&am=450.50&cu=INR&tn=Bill+45050&tr=jN4FvWTm5Jm_s0O2',NULL,0,'2026-12-28T14:36:41.956Z','2026-12-28T14:36:41.997Z','2026-12-28T14:41:41.956Z',NULL,'Rejected by merchant');
INSERT INTO payments VALUES('e6f2r1LbTkp43s5v',NULL,9900,'INR','ACTIVE','Bill 9900','demo-shop@upi','Demo Merchant','upi://pay?pa=demo-shop%40upi&pn=Demo+Merchant&am=99.00&cu=INR&tn=Bill+9900&tr=e6f2r1LbTkp43s5v',NULL,0,'2026-12-28T14:36:42.007Z','2026-12-28T14:36:42.007Z','2026-12-28T14:41:42.007Z',NULL,NULL);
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
INSERT INTO webhook_deliveries VALUES('zufZGcKMXYppKN5FWbro3','aKNFh6fzfd1DHeFH','payment.success','{"event":"payment.success","payment":{"id":"aKNFh6fzfd1DHeFH","merchantOrderId":null,"amountPaise":12000,"currency":"INR","status":"SUCCESS","note":"Bill 12000","upiUri":"upi://pay?pa=demo-shop%40upi&pn=Demo+Merchant&am=120.00&cu=INR&tn=Bill+12000&tr=aKNFh6fzfd1DHeFH","receivingVpa":"demo-shop@upi","receivingName":"Demo Merchant","idempotencyKey":null,"createdAt":"2026-12-28T14:36:41.886Z","updatedAt":"2026-12-28T14:36:41.944Z","expiresAt":"2026-12-28T14:41:41.886Z","confirmedAt":"2026-12-28T14:36:41.944Z"},"deliveredAt":"2026-12-28T14:36:41.945Z"}','skipped_no_url',NULL,'No webhook URL configured — payload logged only','2026-12-28T14:36:41.945Z');
INSERT INTO webhook_deliveries VALUES('z30I_Se9t0EA8_94IWE1p','jN4FvWTm5Jm_s0O2','payment.failed','{"event":"payment.failed","payment":{"id":"jN4FvWTm5Jm_s0O2","merchantOrderId":null,"amountPaise":45050,"currency":"INR","status":"FAILED","note":"Bill 45050","upiUri":"upi://pay?pa=demo-shop%40upi&pn=Demo+Merchant&am=450.50&cu=INR&tn=Bill+45050&tr=jN4FvWTm5Jm_s0O2","receivingVpa":"demo-shop@upi","receivingName":"Demo Merchant","idempotencyKey":null,"createdAt":"2026-12-28T14:36:41.956Z","updatedAt":"2026-12-28T14:36:41.997Z","expiresAt":"2026-12-28T14:41:41.956Z","confirmedAt":null},"deliveredAt":"2026-12-28T14:36:41.997Z"}','skipped_no_url',NULL,'No webhook URL configured — payload logged only','2026-12-28T14:36:41.997Z');
CREATE TABLE audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_id TEXT,
      action TEXT NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL
    );
INSERT INTO audit_log VALUES(1,'aKNFh6fzfd1DHeFH','created','amount=12000','2026-12-28T14:36:41.887Z');
INSERT INTO audit_log VALUES(2,'aKNFh6fzfd1DHeFH','status:PROCESSING','merchant confirm started','2026-12-28T14:36:41.944Z');
INSERT INTO audit_log VALUES(3,'aKNFh6fzfd1DHeFH','status:SUCCESS',NULL,'2026-12-28T14:36:41.944Z');
INSERT INTO audit_log VALUES(4,'jN4FvWTm5Jm_s0O2','created','amount=45050','2026-12-28T14:36:41.957Z');
INSERT INTO audit_log VALUES(5,'jN4FvWTm5Jm_s0O2','status:FAILED','Rejected by merchant','2026-12-28T14:36:41.997Z');
INSERT INTO audit_log VALUES(6,'e6f2r1LbTkp43s5v','created','amount=9900','2026-12-28T14:36:42.008Z');
DELETE FROM sqlite_sequence;
INSERT INTO sqlite_sequence VALUES('audit_log',6);
CREATE INDEX idx_payments_status ON payments(status);
CREATE INDEX idx_payments_amount_status ON payments(amount_paise, status);
CREATE INDEX idx_payments_created ON payments(created_at);
COMMIT;
