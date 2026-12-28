import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config();

function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === "") {
    throw new Error(`Missing required env: ${name}`);
  }
  return v;
}

export const config = {
  port: Number(process.env.API_PORT ?? 3847),
  host: process.env.API_HOST ?? "0.0.0.0",
  dbPath: process.env.DB_PATH ?? path.join(process.cwd(), "../../data/nxpayment.sqlite"),
  adminToken: env("ADMIN_TOKEN", "dev-admin-token"),
  /** Encrypts saved keys. Empty = a random key file is created next to the database. */
  secretsKey: process.env.SECRETS_KEY?.trim() ?? "",
  webhookSecret: env("WEBHOOK_SECRET", "dev-webhook-secret"),
  webhookUrl: process.env.WEBHOOK_URL ?? "",
  primaryVpa: env("PRIMARY_VPA", "merchant@upi"),
  secondaryVpa: process.env.SECONDARY_VPA ?? "",
  displayName: process.env.MERCHANT_DISPLAY_NAME ?? "Merchant",
  brandName: process.env.BRAND_NAME ?? "NXPayment",
  accentColor: process.env.ACCENT_COLOR || "#0B6E4F",
  logoUrl: process.env.LOGO_URL ?? "",
  paymentTtlMs: Number(process.env.PAYMENT_TTL_MS ?? 5 * 60 * 1000),
  expirePollMs: Number(process.env.EXPIRE_POLL_MS ?? 5000),
  circuitFailureThreshold: Number(process.env.CIRCUIT_FAILURE_THRESHOLD ?? 5),
  circuitResetMs: Number(process.env.CIRCUIT_RESET_MS ?? 30_000),
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
  insightsLlmKey: process.env.INSIGHTS_LLM_KEY ?? "",
  insightsLlmUrl: process.env.INSIGHTS_LLM_URL ?? "",
  storageBackupIntervalMs: Number(process.env.STORAGE_BACKUP_INTERVAL_MS ?? 5 * 60 * 1000),
  webUrl: (process.env.WEB_URL ?? "http://127.0.0.1:4321").replace(/\/+$/, ""),
  gmailRedirectUri:
    process.env.GMAIL_REDIRECT_URI ||
    `http://127.0.0.1:${process.env.API_PORT ?? 3847}/api/oauth/google/callback`,
  gmailPollMs: Number(process.env.GMAIL_POLL_MS ?? 20_000),
  /** Provider base URLs. Only tests change these. */
  googleAuthUrl: process.env.GOOGLE_AUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth",
  googleTokenUrl: process.env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token",
  gmailApiUrl: process.env.GMAIL_API_URL ?? "https://gmail.googleapis.com/gmail/v1",
  metaGraphUrl: process.env.META_GRAPH_URL ?? "https://graph.facebook.com/v21.0",
};
