import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { numberSetting } from "../src/config.js";
import { createDisplaySession, getDisplayState } from "../src/services/display.js";
import { updateMerchantConfig } from "../src/services/merchant.js";
import { createPayment, expireDuePayments, getPayment } from "../src/services/payments.js";
import { freshDb, timeOut } from "./helpers.js";

describe("payment time limit", () => {
  beforeEach(() => {
    freshDb();
    updateMerchantConfig({ primaryVpa: "shop@okaxis" });
  });

  it("is 5 minutes for a new shop", async () => {
    const payment = await createPayment({ amountPaise: 12_300 });
    assert.equal(Date.parse(payment.expiresAt) - Date.parse(payment.createdAt), 5 * 60_000);
  });

  it("closes the payment, and the counter display stops showing its QR", async () => {
    const payment = await createPayment({ amountPaise: 12_400 });
    const { code } = createDisplaySession();
    expireDuePayments();
    assert.equal(getDisplayState(code)!.status, "waiting");
    timeOut(payment.id);
    expireDuePayments();
    assert.equal(getPayment(payment.id)!.status, "EXPIRED");
    assert.equal(getDisplayState(code)!.status, "expired");
  });

  it("falls back to the default when the setting is empty or unreadable", () => {
    for (const bad of [undefined, "", " ", "5min", "0", "-1", "Infinity"]) {
      assert.equal(numberSetting(bad, 300_000), 300_000, String(bad));
    }
    assert.equal(numberSetting("60000", 300_000), 60_000);
  });
});
