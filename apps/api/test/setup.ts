import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// The shipped example UPI ID is refused, so tests need one of their own. Set before config loads.
process.env.PRIMARY_VPA = "test-shop@upi";
process.env.MERCHANT_DISPLAY_NAME = "Test Shop";
process.env.WEBHOOK_URL = "";
process.env.LAN_PORT = "0";
process.env.DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "nxp-test-")), "default.sqlite");
