import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config();

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK.has(host.replace(/^\[|\]$/g, "").toLowerCase());
}

/** An empty or unreadable value means the default. As 0 or NaN it would end every payment at once, or stop all sales. */
export function numberSetting(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

const webPort = numberSetting(process.env.WEB_PORT, 4321);

/** Origins the app itself is served from. `CORS_ORIGIN=*` from older .env files is ignored on purpose. */
function ownOrigins(): string[] {
  const extra = (process.env.CORS_ORIGIN ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter((o) => /^https?:\/\/[^*]+$/.test(o));
  return [
    ...new Set([`http://127.0.0.1:${webPort}`, `http://localhost:${webPort}`, ...extra]),
  ];
}

/** Example UPI ID shipped in `.env.example`. It is not the merchant's, so it must never be paid. */
export const PLACEHOLDER_VPA = "merchant@upi";

export const config = {
  port: numberSetting(process.env.API_PORT, 3847),
  /**
   * Loopback unless the deployment isolates the port itself (Docker sets NX_BIND_HOST).
   * API_HOST is not read: older installs copied API_HOST=0.0.0.0 from .env.example.
   */
  host: process.env.NX_BIND_HOST || "127.0.0.1",
  /** Port phones and displays use once the owner turns on network access. */
  lanPort: numberSetting(process.env.LAN_PORT, 4380),
  /** Address to show for network devices when it cannot be detected (Docker). */
  lanHost: process.env.LAN_HOST ?? "",
  webInternalUrl: process.env.WEB_INTERNAL_URL ?? `http://127.0.0.1:${webPort}`,
  ownOrigins: ownOrigins(),
  dbPath: process.env.DB_PATH ?? path.join(process.cwd(), "../../data/nxpayment.sqlite"),
  webhookSecret: process.env.WEBHOOK_SECRET ?? "",
  webhookUrl: process.env.WEBHOOK_URL ?? "",
  webhookTimeoutMs: numberSetting(process.env.WEBHOOK_TIMEOUT_MS, 10_000),
  primaryVpa: process.env.PRIMARY_VPA || PLACEHOLDER_VPA,
  secondaryVpa: process.env.SECONDARY_VPA ?? "",
  displayName: process.env.MERCHANT_DISPLAY_NAME || "Merchant",
  brandName: process.env.BRAND_NAME || "NXPayment",
  accentColor: process.env.ACCENT_COLOR ?? "#0B6E4F",
  logoUrl: process.env.LOGO_URL ?? "",
  paymentTtlMs: numberSetting(process.env.PAYMENT_TTL_MS, 5 * 60 * 1000),
  expirePollMs: numberSetting(process.env.EXPIRE_POLL_MS, 5000),
  circuitFailureThreshold: numberSetting(process.env.CIRCUIT_FAILURE_THRESHOLD, 5),
  circuitResetMs: numberSetting(process.env.CIRCUIT_RESET_MS, 30_000),
  storageBackupIntervalMs: numberSetting(process.env.STORAGE_BACKUP_INTERVAL_MS, 5 * 60 * 1000),
  /** Present only so a database encrypted with the old ADMIN_TOKEN can be read once, then re-saved. */
  legacyAdminToken: process.env.ADMIN_TOKEN ?? "",
  /** Optional. When empty, a key file is created next to the database. */
  secretsKey: process.env.SECRETS_KEY ?? "",
  webUrl: (process.env.WEB_URL ?? `http://127.0.0.1:${webPort}`).replace(/\/$/, ""),
  gmailRedirectUri:
    process.env.GMAIL_REDIRECT_URI ||
    `http://127.0.0.1:${Number(process.env.API_PORT ?? 3847)}/api/oauth/google/callback`,
  gmailPollMs: Number(process.env.GMAIL_POLL_MS ?? 20_000),
  googleAuthUrl: process.env.GOOGLE_AUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth",
  googleTokenUrl: process.env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token",
  gmailApiUrl: process.env.GMAIL_API_URL ?? "https://gmail.googleapis.com/gmail/v1",
  metaGraphUrl: process.env.META_GRAPH_URL ?? "https://graph.facebook.com/v21.0",
  insightsOpenaiUrl: (process.env.INSIGHTS_OPENAI_URL ?? "https://api.openai.com/v1").replace(/\/$/, ""),
  insightsGeminiUrl: (process.env.INSIGHTS_GEMINI_URL ?? "https://generativelanguage.googleapis.com/v1beta").replace(
    /\/$/,
    ""
  ),
  insightsGroqUrl: (process.env.INSIGHTS_GROQ_URL ?? "https://api.groq.com/openai/v1").replace(/\/$/, ""),
  insightsCacheMs: numberSetting(process.env.INSIGHTS_CACHE_MS, 45_000),
};
