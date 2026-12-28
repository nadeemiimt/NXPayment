import { getDb } from "../db/schema.js";
import { getMerchantConfig } from "./merchant.js";
import { whatsappConfigured } from "./whatsapp.js";

interface SettingsRow {
  auto_confirm_enabled: number;
  trusted_senders: string;
  single_slot_fifo: number;
  hide_nx_chrome: number;
  whatsapp_otp_enabled: number;
}

export interface AutoConfirmSettings {
  autoConfirm: boolean;
  /** Extra bank email domains or SMS sender codes this merchant trusts. */
  trustedSenders: string[];
  onePaymentAtATime: boolean;
  hideNxChrome: boolean;
  phoneCheck: boolean;
}

const COLUMNS: Record<keyof AutoConfirmSettings, keyof SettingsRow> = {
  autoConfirm: "auto_confirm_enabled",
  trustedSenders: "trusted_senders",
  onePaymentAtATime: "single_slot_fifo",
  hideNxChrome: "hide_nx_chrome",
  phoneCheck: "whatsapp_otp_enabled",
};

export function getAutoConfirmSettings(): AutoConfirmSettings {
  const row = getDb()
    .prepare(`SELECT ${Object.values(COLUMNS).join(", ")} FROM merchant_config WHERE id = 1`)
    .get() as SettingsRow;
  return {
    autoConfirm: !!row.auto_confirm_enabled,
    trustedSenders: row.trusted_senders.split(",").map((s) => s.trim()).filter(Boolean),
    onePaymentAtATime: !!row.single_slot_fifo,
    hideNxChrome: !!row.hide_nx_chrome,
    phoneCheck: !!row.whatsapp_otp_enabled,
  };
}

export function updateAutoConfirmSettings(input: Partial<AutoConfirmSettings>): AutoConfirmSettings {
  if (input.phoneCheck && !whatsappConfigured()) {
    throw new Error("Connect WhatsApp first, or customers would never receive their code");
  }
  for (const [name, column] of Object.entries(COLUMNS) as [keyof AutoConfirmSettings, string][]) {
    const value = input[name];
    if (value === undefined) continue;
    getDb()
      .prepare(`UPDATE merchant_config SET ${column} = ?, updated_at = ? WHERE id = 1`)
      .run(Array.isArray(value) ? value.join(",") : value ? 1 : 0, new Date().toISOString());
  }
  return getAutoConfirmSettings();
}

/** Stays off if WhatsApp is disconnected later, so a missing key can never block the shop. */
export function isPhoneCheckRequired(): boolean {
  return getAutoConfirmSettings().phoneCheck && whatsappConfigured();
}

/** The only merchant settings a buyer's browser needs. */
export function getStorefront() {
  const merchant = getMerchantConfig();
  return {
    displayName: merchant.displayName,
    brandName: merchant.brandName,
    logoUrl: merchant.logoUrl,
    primaryVpa: merchant.primaryVpa,
    hideNxChrome: getAutoConfirmSettings().hideNxChrome,
    phoneCheckRequired: isPhoneCheckRequired(),
  };
}
