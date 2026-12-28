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
INSERT INTO merchant_config VALUES(1,'merchant@upi',NULL,'Sharma Store','NXPayment','#0B6E4F',NULL,NULL,'dev-webhook-secret','2026-12-28T14:24:01.406Z');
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
INSERT INTO payments VALUES('-_0ntBTGPULEhchz',NULL,777,'INR','ACTIVE',NULL,'merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=7.77&cu=INR&tn=NXPayment+-_0ntBTG&tr=-_0ntBTGPULEhchz',NULL,0,'2026-12-28T14:23:57.326Z','2026-12-28T14:23:57.326Z','2026-12-28T14:28:57.326Z',NULL,NULL,'shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('xMmFFfg_yDdBrIhd',NULL,777,'INR','ACTIVE',NULL,'merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=7.77&cu=INR&tn=NXPayment+xMmFFfg_&tr=xMmFFfg_yDdBrIhd',NULL,0,'2026-12-28T14:23:57.327Z','2026-12-28T14:23:57.327Z','2026-12-28T14:28:57.327Z',NULL,NULL,'shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('2bLITymsAYVwk4sI',NULL,777,'INR','ACTIVE',NULL,'merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=7.77&cu=INR&tn=NXPayment+2bLITyms&tr=2bLITymsAYVwk4sI',NULL,0,'2026-12-28T14:23:57.327Z','2026-12-28T14:23:57.327Z','2026-12-28T14:28:57.327Z',NULL,NULL,'shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('Sy6qJfXMu7_4WHZF',NULL,778,'INR','ACTIVE',NULL,'merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=7.78&cu=INR&tn=NXPayment+Sy6qJfXM&tr=Sy6qJfXMu7_4WHZF','same-key-1',0,'2026-12-28T14:23:57.330Z','2026-12-28T14:23:57.330Z','2026-12-28T14:28:57.330Z',NULL,NULL,'shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('2FKafgNOGlBA8se-',NULL,5000,'INR','ACTIVE',NULL,'merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=50.00&cu=INR&tn=NXPayment+2FKafgNO&tr=2FKafgNOGlBA8se-',NULL,0,'2026-12-28T14:23:57.332Z','2026-12-28T14:23:57.332Z','2026-12-28T14:28:57.332Z',NULL,NULL,'shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('3lxdPD48XrhWJECx',NULL,20000,'INR','FAILED','Soap × 4','merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=200.00&cu=INR&tn=Soap+%C3%97+4&tr=3lxdPD48XrhWJECx',NULL,1,'2026-12-28T14:23:57.335Z','2026-12-28T14:23:57.335Z','2026-12-28T14:28:57.335Z',NULL,'Rejected by merchant','shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('EMO5uGr6ZLKXkFc8',NULL,20000,'INR','EXPIRED','Soap × 4','merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=200.00&cu=INR&tn=Soap+%C3%97+4&tr=EMO5uGr6ZLKXkFc8',NULL,1,'2026-12-28T14:23:57.337Z','2026-12-28T14:23:57.337Z','2020-01-01T00:00:00.000Z',NULL,'Payment timed out','shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('MiIH-WMbFxY8cNOn',NULL,1450,'INR','ACTIVE','Soap 0.29 kg @ Rs 50.00/kg','merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=14.50&cu=INR&tn=Soap+0.29+kg+%40+Rs+50.00%2Fkg&tr=MiIH-WMbFxY8cNOn',NULL,1,'2026-12-28T14:23:57.340Z','2026-12-28T14:23:57.340Z','2026-12-28T14:28:57.340Z',NULL,NULL,'shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('4tGc3ciLz4yV1M-W',NULL,2775,'INR','ACTIVE','Soap 0.555 kg @ Rs 50.00/kg','merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=27.75&cu=INR&tn=Soap+0.555+kg+%40+Rs+50.00%2Fkg&tr=4tGc3ciLz4yV1M-W',NULL,1,'2026-12-28T14:23:57.343Z','2026-12-28T14:23:57.343Z','2026-12-28T14:28:57.343Z',NULL,NULL,'shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('LmluZ58jUWRaxcbM',NULL,2225,'INR','ACTIVE','Soap 0.445 kg @ Rs 50.00/kg','merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=22.25&cu=INR&tn=Soap+0.445+kg+%40+Rs+50.00%2Fkg&tr=LmluZ58jUWRaxcbM',NULL,1,'2026-12-28T14:23:57.344Z','2026-12-28T14:23:57.344Z','2026-12-28T14:28:57.344Z',NULL,NULL,'shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('OidONsdiZwyJ4qjQ',NULL,5000,'INR','FAILED','Soap','merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=50.00&cu=INR&tn=Soap&tr=OidONsdiZwyJ4qjQ',NULL,1,'2026-12-28T14:23:57.346Z','2026-12-28T14:23:57.347Z','2026-12-28T14:28:57.346Z',NULL,'Rejected by merchant','shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('SHdQdYKWJNFMjYaV',NULL,10000,'INR','SUCCESS',NULL,'merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=100.00&cu=INR&tn=NXPayment+SHdQdYKW&tr=SHdQdYKWJNFMjYaV',NULL,1,'2026-12-28T14:23:57.350Z','2026-12-28T14:23:57.352Z','2026-12-28T14:28:57.350Z','2026-12-28T14:23:57.352Z',NULL,'shop_default',8475,762,763,0,18.0,'cgst_sgst','inclusive','upi_direct');
INSERT INTO payments VALUES('8pvFeISjWy1zk3Da',NULL,10000,'INR','FAILED',NULL,'merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=100.00&cu=INR&tn=NXPayment+8pvFeISj&tr=8pvFeISjWy1zk3Da',NULL,1,'2026-12-28T14:23:57.352Z','2026-12-28T14:23:57.354Z','2026-12-28T14:28:57.352Z',NULL,'Rejected by merchant','shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('DmYF-wT8WUKhx6Uv',NULL,500000,'INR','SUCCESS','Loss×500','merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=5000.00&cu=INR&tn=Loss%C3%97500&tr=DmYF-wT8WUKhx6Uv',NULL,1,'2026-12-28T14:23:57.355Z','2026-12-28T14:23:57.356Z','2026-12-28T14:28:57.355Z','2026-12-28T14:23:57.356Z',NULL,'shop_default',423729,38135,38136,0,18.0,'cgst_sgst','inclusive','upi_direct');
INSERT INTO payments VALUES('d67s-PEVyp4PTqJX',NULL,10000,'INR','SUCCESS','Soap','merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=100.00&cu=INR&tn=Soap&tr=d67s-PEVyp4PTqJX',NULL,1,'2026-12-28T14:23:57.357Z','2026-12-28T14:23:57.357Z','2026-12-28T14:28:57.357Z','2026-12-28T14:23:57.357Z',NULL,'shop_default',10000,900,900,0,18.0,'cgst_sgst','exclusive','upi_direct');
INSERT INTO payments VALUES('exIDPi4QGj98Bje3',NULL,10001,'INR','SUCCESS',NULL,'merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=100.01&cu=INR&tn=NXPayment+exIDPi4Q&tr=exIDPi4QGj98Bje3',NULL,1,'2026-03-31T19:00:00.000Z','2026-12-28T14:23:57.359Z','2026-12-28T14:28:57.358Z','2026-03-31T19:01:00.000Z',NULL,'shop_default',8475,763,763,0,18.0,'cgst_sgst','inclusive','upi_direct');
INSERT INTO payments VALUES('Mw_aQ-GOIzI2P1dm',NULL,4242,'INR','ACTIVE','=HYPERLINK("http://evil")','merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=42.42&cu=INR&tn=%3DHYPERLINK%28%22http%3A%2F%2Fevil%22%29&tr=Mw_aQ-GOIzI2P1dm',NULL,0,'2026-12-28T14:23:57.361Z','2026-12-28T14:23:57.361Z','2026-12-28T14:28:57.361Z',NULL,NULL,'shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('WhcQE-W5majaTXkL',NULL,4343,'INR','SUCCESS',NULL,'merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=43.43&cu=INR&tn=NXPayment+WhcQE-W5&tr=WhcQE-W5majaTXkL',NULL,0,'2026-12-28T14:23:57.364Z','2026-12-28T14:23:57.364Z','2026-12-28T14:28:57.364Z','2026-12-28T14:23:57.364Z',NULL,'shop_default',3681,331,331,0,18.0,'cgst_sgst','inclusive','upi_direct');
INSERT INTO payments VALUES('wcR87dcWy6440JV6',NULL,4444,'INR','ACTIVE','Table 4','merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=44.44&cu=INR&tn=Table+4&tr=wcR87dcWy6440JV6',NULL,0,'2026-12-28T14:24:01.406Z','2026-12-28T14:24:01.406Z','2026-12-28T14:29:01.406Z',NULL,NULL,'shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('C_B52sL7ap6rJTDU',NULL,6161,'INR','ACTIVE',NULL,'merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=61.61&cu=INR&tn=NXPayment+C_B52sL7&tr=C_B52sL7ap6rJTDU',NULL,0,'2026-12-28T14:24:01.408Z','2026-12-28T14:24:01.408Z','2026-12-28T14:29:01.408Z',NULL,NULL,'shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
INSERT INTO payments VALUES('tRZ3ENWyGSilyNS-',NULL,5000,'INR','ACTIVE','Old syrup','merchant@upi','Merchant','upi://pay?pa=merchant%40upi&pn=Merchant&am=50.00&cu=INR&tn=Old+syrup&tr=tRZ3ENWyGSilyNS-',NULL,1,'2026-12-28T14:24:01.410Z','2026-12-28T14:24:01.410Z','2026-12-28T14:29:01.410Z',NULL,NULL,'shop_default',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'upi_direct');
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
INSERT INTO webhook_deliveries VALUES('0s9xPX1Mk96BhC-RvAJVf','3lxdPD48XrhWJECx','payment.failed','{"event":"payment.failed","payment":{"id":"3lxdPD48XrhWJECx","merchantOrderId":null,"amountPaise":20000,"currency":"INR","status":"FAILED","note":"Soap × 4","upiUri":"upi://pay?pa=merchant%40upi&pn=Merchant&am=200.00&cu=INR&tn=Soap+%C3%97+4&tr=3lxdPD48XrhWJECx","receivingVpa":"merchant@upi","receivingName":"Merchant","idempotencyKey":null,"createdAt":"2026-12-28T14:23:57.335Z","updatedAt":"2026-12-28T14:23:57.335Z","expiresAt":"2026-12-28T14:28:57.335Z","confirmedAt":null,"providerId":"upi_direct"},"deliveredAt":"2026-12-28T14:23:57.336Z"}','skipped_no_url',NULL,'No webhook URL configured — payload logged only','2026-12-28T14:23:57.336Z');
INSERT INTO webhook_deliveries VALUES('cfDkzmM80vNHvIcTwv4VJ','EMO5uGr6ZLKXkFc8','payment.expired','{"event":"payment.expired","payment":{"id":"EMO5uGr6ZLKXkFc8","merchantOrderId":null,"amountPaise":20000,"currency":"INR","status":"EXPIRED","note":"Soap × 4","upiUri":"upi://pay?pa=merchant%40upi&pn=Merchant&am=200.00&cu=INR&tn=Soap+%C3%97+4&tr=EMO5uGr6ZLKXkFc8","receivingVpa":"merchant@upi","receivingName":"Merchant","idempotencyKey":null,"createdAt":"2026-12-28T14:23:57.337Z","updatedAt":"2026-12-28T14:23:57.337Z","expiresAt":"2020-01-01T00:00:00.000Z","confirmedAt":null,"providerId":"upi_direct"},"deliveredAt":"2026-12-28T14:23:57.338Z"}','skipped_no_url',NULL,'No webhook URL configured — payload logged only','2026-12-28T14:23:57.338Z');
INSERT INTO webhook_deliveries VALUES('ZT33UFUFSFM7MPlthHfga','OidONsdiZwyJ4qjQ','payment.failed','{"event":"payment.failed","payment":{"id":"OidONsdiZwyJ4qjQ","merchantOrderId":null,"amountPaise":5000,"currency":"INR","status":"FAILED","note":"Soap","upiUri":"upi://pay?pa=merchant%40upi&pn=Merchant&am=50.00&cu=INR&tn=Soap&tr=OidONsdiZwyJ4qjQ","receivingVpa":"merchant@upi","receivingName":"Merchant","idempotencyKey":null,"createdAt":"2026-12-28T14:23:57.346Z","updatedAt":"2026-12-28T14:23:57.347Z","expiresAt":"2026-12-28T14:28:57.346Z","confirmedAt":null,"providerId":"upi_direct"},"deliveredAt":"2026-12-28T14:23:57.347Z"}','skipped_no_url',NULL,'No webhook URL configured — payload logged only','2026-12-28T14:23:57.347Z');
INSERT INTO webhook_deliveries VALUES('NApf71R7gD839vn8XrWKL','SHdQdYKWJNFMjYaV','payment.success','{"event":"payment.success","payment":{"id":"SHdQdYKWJNFMjYaV","merchantOrderId":null,"amountPaise":10000,"currency":"INR","status":"SUCCESS","note":null,"upiUri":"upi://pay?pa=merchant%40upi&pn=Merchant&am=100.00&cu=INR&tn=NXPayment+SHdQdYKW&tr=SHdQdYKWJNFMjYaV","receivingVpa":"merchant@upi","receivingName":"Merchant","idempotencyKey":null,"createdAt":"2026-12-28T14:23:57.350Z","updatedAt":"2026-12-28T14:23:57.352Z","expiresAt":"2026-12-28T14:28:57.350Z","confirmedAt":"2026-12-28T14:23:57.352Z","providerId":"upi_direct"},"deliveredAt":"2026-12-28T14:23:57.352Z"}','skipped_no_url',NULL,'No webhook URL configured — payload logged only','2026-12-28T14:23:57.352Z');
INSERT INTO webhook_deliveries VALUES('xTi49efkyExqDsAg33l5T','8pvFeISjWy1zk3Da','payment.failed','{"event":"payment.failed","payment":{"id":"8pvFeISjWy1zk3Da","merchantOrderId":null,"amountPaise":10000,"currency":"INR","status":"FAILED","note":null,"upiUri":"upi://pay?pa=merchant%40upi&pn=Merchant&am=100.00&cu=INR&tn=NXPayment+8pvFeISj&tr=8pvFeISjWy1zk3Da","receivingVpa":"merchant@upi","receivingName":"Merchant","idempotencyKey":null,"createdAt":"2026-12-28T14:23:57.352Z","updatedAt":"2026-12-28T14:23:57.354Z","expiresAt":"2026-12-28T14:28:57.352Z","confirmedAt":null,"providerId":"upi_direct"},"deliveredAt":"2026-12-28T14:23:57.354Z"}','skipped_no_url',NULL,'No webhook URL configured — payload logged only','2026-12-28T14:23:57.354Z');
INSERT INTO webhook_deliveries VALUES('X2hOYQ1KcqKYj6RbvRKci','DmYF-wT8WUKhx6Uv','payment.success','{"event":"payment.success","payment":{"id":"DmYF-wT8WUKhx6Uv","merchantOrderId":null,"amountPaise":500000,"currency":"INR","status":"SUCCESS","note":"Loss×500","upiUri":"upi://pay?pa=merchant%40upi&pn=Merchant&am=5000.00&cu=INR&tn=Loss%C3%97500&tr=DmYF-wT8WUKhx6Uv","receivingVpa":"merchant@upi","receivingName":"Merchant","idempotencyKey":null,"createdAt":"2026-12-28T14:23:57.355Z","updatedAt":"2026-12-28T14:23:57.356Z","expiresAt":"2026-12-28T14:28:57.355Z","confirmedAt":"2026-12-28T14:23:57.356Z","providerId":"upi_direct"},"deliveredAt":"2026-12-28T14:23:57.356Z"}','skipped_no_url',NULL,'No webhook URL configured — payload logged only','2026-12-28T14:23:57.356Z');
INSERT INTO webhook_deliveries VALUES('C7IQ5wf09p5MBrprgdiaX','d67s-PEVyp4PTqJX','payment.success','{"event":"payment.success","payment":{"id":"d67s-PEVyp4PTqJX","merchantOrderId":null,"amountPaise":10000,"currency":"INR","status":"SUCCESS","note":"Soap","upiUri":"upi://pay?pa=merchant%40upi&pn=Merchant&am=100.00&cu=INR&tn=Soap&tr=d67s-PEVyp4PTqJX","receivingVpa":"merchant@upi","receivingName":"Merchant","idempotencyKey":null,"createdAt":"2026-12-28T14:23:57.357Z","updatedAt":"2026-12-28T14:23:57.357Z","expiresAt":"2026-12-28T14:28:57.357Z","confirmedAt":"2026-12-28T14:23:57.357Z","providerId":"upi_direct"},"deliveredAt":"2026-12-28T14:23:57.358Z"}','skipped_no_url',NULL,'No webhook URL configured — payload logged only','2026-12-28T14:23:57.358Z');
INSERT INTO webhook_deliveries VALUES('hmQ64H23k-gTDbk-Evduz','exIDPi4QGj98Bje3','payment.success','{"event":"payment.success","payment":{"id":"exIDPi4QGj98Bje3","merchantOrderId":null,"amountPaise":10001,"currency":"INR","status":"SUCCESS","note":null,"upiUri":"upi://pay?pa=merchant%40upi&pn=Merchant&am=100.01&cu=INR&tn=NXPayment+exIDPi4Q&tr=exIDPi4QGj98Bje3","receivingVpa":"merchant@upi","receivingName":"Merchant","idempotencyKey":null,"createdAt":"2026-12-28T14:23:57.358Z","updatedAt":"2026-12-28T14:23:57.359Z","expiresAt":"2026-12-28T14:28:57.358Z","confirmedAt":"2026-12-28T14:23:57.359Z","providerId":"upi_direct"},"deliveredAt":"2026-12-28T14:23:57.359Z"}','skipped_no_url',NULL,'No webhook URL configured — payload logged only','2026-12-28T14:23:57.359Z');
INSERT INTO webhook_deliveries VALUES('ZBr1pda9sIxQlvo0y-FC8','WhcQE-W5majaTXkL','payment.success','{"event":"payment.success","payment":{"id":"WhcQE-W5majaTXkL","merchantOrderId":null,"amountPaise":4343,"currency":"INR","status":"SUCCESS","note":null,"upiUri":"upi://pay?pa=merchant%40upi&pn=Merchant&am=43.43&cu=INR&tn=NXPayment+WhcQE-W5&tr=WhcQE-W5majaTXkL","receivingVpa":"merchant@upi","receivingName":"Merchant","idempotencyKey":null,"createdAt":"2026-12-28T14:23:57.364Z","updatedAt":"2026-12-28T14:23:57.364Z","expiresAt":"2026-12-28T14:28:57.364Z","confirmedAt":"2026-12-28T14:23:57.364Z","providerId":"upi_direct"},"deliveredAt":"2026-12-28T14:23:57.365Z"}','delivered',200,NULL,'2026-12-28T14:23:57.365Z');
CREATE TABLE audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_id TEXT,
      action TEXT NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL
    );
INSERT INTO audit_log VALUES(1,'-_0ntBTGPULEhchz','created','amount=777;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.328Z');
INSERT INTO audit_log VALUES(2,'xMmFFfg_yDdBrIhd','created','amount=777;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.328Z');
INSERT INTO audit_log VALUES(3,'2bLITymsAYVwk4sI','created','amount=777;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.329Z');
INSERT INTO audit_log VALUES(4,'Sy6qJfXMu7_4WHZF','created','amount=778;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.331Z');
INSERT INTO audit_log VALUES(5,'2FKafgNOGlBA8se-','created','amount=5000;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.332Z');
INSERT INTO audit_log VALUES(6,'3lxdPD48XrhWJECx','created','amount=20000;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.335Z');
INSERT INTO audit_log VALUES(7,'3lxdPD48XrhWJECx','status:FAILED','Rejected by merchant','2026-12-28T14:23:57.335Z');
INSERT INTO audit_log VALUES(8,'EMO5uGr6ZLKXkFc8','created','amount=20000;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.337Z');
INSERT INTO audit_log VALUES(9,'EMO5uGr6ZLKXkFc8','status:EXPIRED','TTL','2026-12-28T14:23:57.338Z');
INSERT INTO audit_log VALUES(10,'MiIH-WMbFxY8cNOn','created','amount=1450;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.341Z');
INSERT INTO audit_log VALUES(11,'4tGc3ciLz4yV1M-W','created','amount=2775;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.343Z');
INSERT INTO audit_log VALUES(12,'LmluZ58jUWRaxcbM','created','amount=2225;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.344Z');
INSERT INTO audit_log VALUES(13,'OidONsdiZwyJ4qjQ','created','amount=5000;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.346Z');
INSERT INTO audit_log VALUES(14,'OidONsdiZwyJ4qjQ','status:FAILED','Rejected by merchant','2026-12-28T14:23:57.347Z');
INSERT INTO audit_log VALUES(15,'SHdQdYKWJNFMjYaV','created','amount=10000;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.350Z');
INSERT INTO audit_log VALUES(16,'SHdQdYKWJNFMjYaV','status:PROCESSING','merchant confirm started','2026-12-28T14:23:57.352Z');
INSERT INTO audit_log VALUES(17,'SHdQdYKWJNFMjYaV','status:SUCCESS',NULL,'2026-12-28T14:23:57.352Z');
INSERT INTO audit_log VALUES(18,'8pvFeISjWy1zk3Da','created','amount=10000;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.353Z');
INSERT INTO audit_log VALUES(19,'8pvFeISjWy1zk3Da','status:FAILED','Rejected by merchant','2026-12-28T14:23:57.354Z');
INSERT INTO audit_log VALUES(20,'DmYF-wT8WUKhx6Uv','created','amount=500000;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.355Z');
INSERT INTO audit_log VALUES(21,'DmYF-wT8WUKhx6Uv','status:PROCESSING','merchant confirm started','2026-12-28T14:23:57.355Z');
INSERT INTO audit_log VALUES(22,'DmYF-wT8WUKhx6Uv','status:SUCCESS',NULL,'2026-12-28T14:23:57.356Z');
INSERT INTO audit_log VALUES(23,'d67s-PEVyp4PTqJX','created','amount=10000;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.357Z');
INSERT INTO audit_log VALUES(24,'d67s-PEVyp4PTqJX','status:PROCESSING','merchant confirm started','2026-12-28T14:23:57.357Z');
INSERT INTO audit_log VALUES(25,'d67s-PEVyp4PTqJX','status:SUCCESS',NULL,'2026-12-28T14:23:57.358Z');
INSERT INTO audit_log VALUES(26,'exIDPi4QGj98Bje3','created','amount=10001;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.358Z');
INSERT INTO audit_log VALUES(27,'exIDPi4QGj98Bje3','status:PROCESSING','merchant confirm started','2026-12-28T14:23:57.359Z');
INSERT INTO audit_log VALUES(28,'exIDPi4QGj98Bje3','status:SUCCESS',NULL,'2026-12-28T14:23:57.359Z');
INSERT INTO audit_log VALUES(29,'Mw_aQ-GOIzI2P1dm','created','amount=4242;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.361Z');
INSERT INTO audit_log VALUES(30,'WhcQE-W5majaTXkL','created','amount=4343;shop=shop_default;provider=upi_direct','2026-12-28T14:23:57.364Z');
INSERT INTO audit_log VALUES(31,'WhcQE-W5majaTXkL','status:PROCESSING','merchant confirm started','2026-12-28T14:23:57.364Z');
INSERT INTO audit_log VALUES(32,'WhcQE-W5majaTXkL','status:SUCCESS',NULL,'2026-12-28T14:23:57.364Z');
INSERT INTO audit_log VALUES(33,'wcR87dcWy6440JV6','created','amount=4444;shop=shop_default;provider=upi_direct','2026-12-28T14:24:01.406Z');
INSERT INTO audit_log VALUES(34,'C_B52sL7ap6rJTDU','created','amount=6161;shop=shop_default;provider=upi_direct','2026-12-28T14:24:01.408Z');
INSERT INTO audit_log VALUES(35,'tRZ3ENWyGSilyNS-','created','amount=5000;shop=shop_default;provider=upi_direct','2026-12-28T14:24:01.410Z');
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
INSERT INTO storage_settings VALUES(1,'local_only',NULL,0,NULL,NULL,NULL,'2026-12-28T14:23:57.323Z');
CREATE TABLE gst_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      rate_percent REAL NOT NULL DEFAULT 18,
      split_mode TEXT NOT NULL DEFAULT 'cgst_sgst',
      price_mode TEXT NOT NULL DEFAULT 'inclusive',
      hsn_code TEXT,
      fy_start_month INTEGER NOT NULL DEFAULT 4,
      updated_at TEXT NOT NULL
    );
INSERT INTO gst_settings VALUES(1,18.0,'cgst_sgst','inclusive',NULL,4,'2026-12-28T14:23:57.358Z');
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
INSERT INTO shops VALUES('shop_default','Merchant','retail',NULL,1,0.0,'warn','2026-12-28T14:23:57.323Z','2026-12-28T14:23:57.323Z',NULL);
INSERT INTO shops VALUES('shop_Q1eZkGcTxs','Shop B','retail','shopb@upi',0,0.0,'warn','2026-12-28T14:24:01.408Z','2026-12-28T14:24:01.408Z',NULL);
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
INSERT INTO observed_credits VALUES('oc_Jncs_HJ9S7',9900,'2026-12-28T14:23:57.350Z','111122223333','manual',NULL,NULL,'2026-12-28T14:23:57.350Z');
INSERT INTO observed_credits VALUES('oc_pKGrcmRpX8',10000,'2026-12-28T14:23:57.351Z','999922223333','manual',NULL,'SHdQdYKWJNFMjYaV','2026-12-28T14:23:57.351Z');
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
INSERT INTO inventory_items VALUES('inv_r_RtAkUAYn','shop_default',NULL,'Soap',NULL,9.0,5000,10.0,30000,NULL,NULL,NULL,'unit',NULL,'2026-12-28T14:23:57.331Z','2026-12-28T14:23:57.333Z',NULL);
INSERT INTO inventory_items VALUES('inv_HsguuVrLYL','shop_default',NULL,'Soap',NULL,2.0,5000,10.0,30000,NULL,NULL,NULL,'unit',NULL,'2026-12-28T14:23:57.334Z','2026-12-28T14:23:57.336Z',NULL);
INSERT INTO inventory_items VALUES('inv_ovIGasHAyj','shop_default',NULL,'Soap',NULL,0.0,5000,10.0,30000,NULL,NULL,NULL,'weight','kg','2026-12-28T14:23:57.339Z','2026-12-28T14:23:57.339Z',NULL);
INSERT INTO inventory_items VALUES('inv_bix_M5yROb','shop_default',NULL,'Soap',NULL,0.0,5000,10.0,30000,NULL,NULL,NULL,'weight','kg','2026-12-28T14:23:57.342Z','2026-12-28T14:23:57.343Z',NULL);
INSERT INTO inventory_items VALUES('inv_WNtgJ-nGGj','shop_default',NULL,'Soap',NULL,9.0,5000,10.0,30000,NULL,NULL,NULL,'unit',NULL,'2026-12-28T14:23:57.346Z','2026-12-28T14:23:57.346Z',NULL);
INSERT INTO inventory_items VALUES('inv_NIG7rqk3OB','shop_default',NULL,'Loss',NULL,10.0,1000,10.0,30000,NULL,NULL,NULL,'unit',NULL,'2026-12-28T14:23:57.354Z','2026-12-28T14:23:57.354Z',NULL);
INSERT INTO inventory_items VALUES('inv_v7eReVtgst','shop_default',NULL,'Soap',NULL,9.0,10000,10.0,30000,NULL,NULL,NULL,'unit',NULL,'2026-12-28T14:23:57.356Z','2026-12-28T14:23:57.356Z',NULL);
INSERT INTO inventory_items VALUES('inv_Y4kdKpHZ3E','shop_default',NULL,'Old syrup',NULL,-5.0,5000,10.0,30000,NULL,NULL,'2020-01-01','unit',NULL,'2026-12-28T14:24:01.409Z','2026-12-28T14:24:01.409Z',NULL);
INSERT INTO inventory_items VALUES('inv_ZJVmr8uwiQ','shop_default',NULL,'Old syrup',NULL,9.0,5000,10.0,30000,NULL,NULL,'2020-01-01','unit',NULL,'2026-12-28T14:24:01.409Z','2026-12-28T14:24:01.409Z',NULL);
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
INSERT INTO sale_lines VALUES('sl_bUF5OyAajt','3lxdPD48XrhWJECx','inv_HsguuVrLYL','Soap × 4','unit',4.0,NULL,5000,20000,'2026-12-28T14:23:57.335Z');
INSERT INTO sale_lines VALUES('sl_rLEYte9DpL','EMO5uGr6ZLKXkFc8','inv_HsguuVrLYL','Soap × 4','unit',4.0,NULL,5000,20000,'2026-12-28T14:23:57.337Z');
INSERT INTO sale_lines VALUES('sl_WDcQPN300p','MiIH-WMbFxY8cNOn','inv_ovIGasHAyj','Soap 0.29 kg @ Rs 50.00/kg','weight',0.28999999999999998,'kg',5000,1450,'2026-12-28T14:23:57.341Z');
INSERT INTO sale_lines VALUES('sl_iQWp3A5hkt','4tGc3ciLz4yV1M-W','inv_bix_M5yROb','Soap 0.555 kg @ Rs 50.00/kg','weight',0.555000000000000048,'kg',5000,2775,'2026-12-28T14:23:57.343Z');
INSERT INTO sale_lines VALUES('sl_vVBJfLbqap','LmluZ58jUWRaxcbM','inv_bix_M5yROb','Soap 0.445 kg @ Rs 50.00/kg','weight',0.445000000000000006,'kg',5000,2225,'2026-12-28T14:23:57.344Z');
INSERT INTO sale_lines VALUES('sl_Tpei48tgLz','OidONsdiZwyJ4qjQ','inv_WNtgJ-nGGj','Soap','unit',1.0,NULL,5000,5000,'2026-12-28T14:23:57.346Z');
INSERT INTO sale_lines VALUES('sl_vn1qpiaovb','d67s-PEVyp4PTqJX','inv_v7eReVtgst','Soap','unit',1.0,NULL,10000,10000,'2026-12-28T14:23:57.357Z');
INSERT INTO sale_lines VALUES('sl_Kp59OxV-it','tRZ3ENWyGSilyNS-','inv_ZJVmr8uwiQ','Old syrup','unit',1.0,NULL,5000,5000,'2026-12-28T14:24:01.410Z');
CREATE TABLE staff_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      role TEXT NOT NULL DEFAULT 'owner',
      updated_at TEXT NOT NULL
    );
INSERT INTO staff_settings VALUES(1,'owner','2026-12-28T14:23:57.323Z');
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
INSERT INTO loyalty_rules VALUES(1,1.0,100,5000000,20000000,10,5000,'2026-12-28T14:23:57.323Z');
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
INSERT INTO loyalty_customers VALUES('lc_4YWWhxBQu_','9876500001',NULL,300560,58000,3,'2026-12-28T14:23:57.348Z','bronze','2026-12-28T14:23:57.344Z','2026-12-28T14:23:57.349Z',NULL);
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
INSERT INTO loyalty_ledger VALUES('ll_9r5vbnQsvP','lc_4YWWhxBQu_',NULL,'earn',500,50000,'points earned','2026-12-28T14:23:57.345Z');
INSERT INTO loyalty_ledger VALUES('ll_MFMFzVhDGN','lc_4YWWhxBQu_','OidONsdiZwyJ4qjQ','redeem',-20,2000,'points redeemed','2026-12-28T14:23:57.347Z');
INSERT INTO loyalty_ledger VALUES('ll_4wcjOmPmUN','lc_4YWWhxBQu_','OidONsdiZwyJ4qjQ','earn',30,3000,'points earned','2026-12-28T14:23:57.347Z');
INSERT INTO loyalty_ledger VALUES('ll_e5Pt7NA0rB','lc_4YWWhxBQu_','OidONsdiZwyJ4qjQ','earn',50,5000,'points earned','2026-12-28T14:23:57.348Z');
INSERT INTO loyalty_ledger VALUES('ll_npkvxuPH-E','lc_4YWWhxBQu_',NULL,'offer_bonus',100000,NULL,'next-best offer offer_default_lc_4YWWhxBQu_','2026-12-28T14:23:57.349Z');
INSERT INTO loyalty_ledger VALUES('ll_ouDsNzXbbQ','lc_4YWWhxBQu_',NULL,'offer_bonus',100000,NULL,'next-best offer offer_default_lc_4YWWhxBQu_','2026-12-28T14:23:57.349Z');
INSERT INTO loyalty_ledger VALUES('ll_JyhX1BSxPb','lc_4YWWhxBQu_',NULL,'offer_bonus',100000,NULL,'next-best offer offer_default_lc_4YWWhxBQu_','2026-12-28T14:23:57.349Z');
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
INSERT INTO receipt_settings VALUES(1,58,NULL,NULL,'Thank you! Visit again.','2026-12-28T14:23:57.323Z');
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
INSERT INTO provider_settings VALUES(1,1,0,0,'upi_direct',NULL,0,'2026-12-28T14:24:01.408Z');
CREATE TABLE agent_api_keys (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL DEFAULT 'default',
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked_at TEXT
    );
DELETE FROM sqlite_sequence;
INSERT INTO sqlite_sequence VALUES('audit_log',35);
CREATE INDEX idx_payments_status ON payments(status);
CREATE INDEX idx_payments_amount_status ON payments(amount_paise, status);
CREATE INDEX idx_payments_created ON payments(created_at);
CREATE INDEX idx_loyalty_customers_phone ON loyalty_customers(phone);
CREATE INDEX idx_loyalty_ledger_customer ON loyalty_ledger(customer_id);
CREATE INDEX idx_inventory_shop ON inventory_items(shop_id);
CREATE INDEX idx_locations_shop ON locations(shop_id);
CREATE INDEX idx_payments_shop ON payments(shop_id);
COMMIT;
