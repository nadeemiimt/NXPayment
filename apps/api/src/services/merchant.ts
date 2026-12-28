import { randomBytes } from "node:crypto";
import { config } from "../config.js";
import { getDb } from "../db/schema.js";
import { getSecret, secretUnreadable, setSecret } from "./secret-store.js";
import { getActiveShop, getShop, listShops, updateShop } from "./shops.js";

export interface MerchantConfigRow {
  primary_vpa: string;
  secondary_vpa: string | null;
  display_name: string;
  brand_name: string;
  accent_color: string;
  logo_url: string | null;
  webhook_url: string | null;
  webhook_secret: string;
  updated_at: string;
  payment_ttl_ms?: number;
}

export function getMerchantConfig() {
  const row = getDb()
    .prepare("SELECT * FROM merchant_config WHERE id = 1")
    .get() as MerchantConfigRow;
  return {
    primaryVpa: row.primary_vpa,
    secondaryVpa: row.secondary_vpa,
    displayName: row.display_name,
    brandName: row.brand_name,
    accentColor: row.accent_color,
    logoUrl: row.logo_url,
    webhookUrl: row.webhook_url,
    webhookSecret: getSecret("WEBHOOK_SECRET") || row.webhook_secret || "",
    webhookSecretUnreadable: secretUnreadable("WEBHOOK_SECRET"),
    paymentTtlMs: config.paymentTtlMs,
    updatedAt: row.updated_at,
  };
}

export function updateMerchantConfig(input: {
  primaryVpa?: string;
  secondaryVpa?: string | null;
  displayName?: string;
  brandName?: string;
  accentColor?: string;
  logoUrl?: string | null;
  webhookUrl?: string | null;
}) {
  const current = getMerchantConfig();
  const next = {
    primary_vpa: input.primaryVpa ?? current.primaryVpa,
    secondary_vpa:
      input.secondaryVpa !== undefined ? input.secondaryVpa : current.secondaryVpa,
    display_name: input.displayName ?? current.displayName,
    brand_name: input.brandName ?? current.brandName,
    accent_color: input.accentColor ?? current.accentColor,
    logo_url: input.logoUrl !== undefined ? input.logoUrl : current.logoUrl,
    webhook_url:
      input.webhookUrl !== undefined ? input.webhookUrl : current.webhookUrl,
    updated_at: new Date().toISOString(),
  };

  getDb()
    .prepare(
      `UPDATE merchant_config SET
        primary_vpa = @primary_vpa,
        secondary_vpa = @secondary_vpa,
        display_name = @display_name,
        brand_name = @brand_name,
        accent_color = @accent_color,
        logo_url = @logo_url,
        webhook_url = @webhook_url,
        updated_at = @updated_at
      WHERE id = 1`
    )
    .run(next);

  // With one shop, its name is what customers see in their UPI app, so keep both in step.
  if (input.displayName) {
    const shops = listShops();
    if (shops.length === 1) updateShop(shops[0]!.id, { name: input.displayName });
  }
  return getMerchantConfig();
}

export function rotateWebhookSecret() {
  setSecret("WEBHOOK_SECRET", randomBytes(24).toString("hex"));
  getDb()
    .prepare("UPDATE merchant_config SET webhook_secret = '', updated_at = ? WHERE id = 1")
    .run(new Date().toISOString());
  return getMerchantConfig();
}

export function resolveReceivingVpa(shopId?: string | null): {
  vpa: string;
  name: string;
  shopId: string | null;
} {
  const m = getMerchantConfig();
  let vpa = m.primaryVpa;
  let name = m.displayName;
  let resolvedShopId: string | null = shopId ?? null;

  const shop = shopId ? getShop(shopId) : getActiveShop();
  if (shop) {
    resolvedShopId = shop.id;
    name = shop.name || name;
    if (shop.vpaOverride) vpa = shop.vpaOverride;
  }

  return { vpa, name, shopId: resolvedShopId };
}
