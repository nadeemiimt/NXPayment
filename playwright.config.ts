import { defineConfig, devices } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mockEnv } from "./e2e/mock-providers.mjs";

const API_PORT = process.env.E2E_API_PORT ?? "3847";
const WEB_PORT = process.env.E2E_WEB_PORT ?? "4321";
const API_URL = `http://127.0.0.1:${API_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;

const MOCK_PORT = process.env.E2E_MOCK_PORT ?? "3999";
const MOCK_URL = `http://127.0.0.1:${MOCK_PORT}`;

const e2eDir = path.join(os.tmpdir(), `nxpayment-e2e-${process.pid}`);
fs.mkdirSync(e2eDir, { recursive: true });
const DB_PATH = path.join(e2eDir, "nxpayment.sqlite");

const hermeticEnv: NodeJS.ProcessEnv = {
  ...process.env,
  API_PORT,
  API_HOST: "127.0.0.1",
  DB_PATH,
  CORS_ORIGIN: "*",
  PRIMARY_VPA: "e2e-merchant@upi",
  MERCHANT_DISPLAY_NAME: "E2E Merchant",
  BRAND_NAME: "NXPayment",
  ADMIN_TOKEN: "e2e-admin-token",
  WEBHOOK_SECRET: "e2e-webhook-secret",
  WEBHOOK_URL: "",
  GMAIL_CLIENT_ID: "",
  GMAIL_CLIENT_SECRET: "",
  GMAIL_REFRESH_TOKEN: "",
  WHATSAPP_TOKEN: "",
  WHATSAPP_PHONE_NUMBER_ID: "",
  WHATSAPP_PHONE_ID: "",
  META_ACCESS_TOKEN: "",
  INSIGHTS_LLM_KEY: "",
  INSIGHTS_LLM_URL: "",
  NEXT_PUBLIC_API_URL: API_URL,
  WEB_URL,
  SECRETS_KEY: "",
  GMAIL_REDIRECT_URI: `${API_URL}/api/oauth/google/callback`,
  GMAIL_POLL_MS: "1000",
  ...mockEnv(MOCK_URL),
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  outputDir: "test-results",
  use: {
    baseURL: WEB_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `node e2e/mock-providers.mjs ${MOCK_PORT}`,
      url: `${MOCK_URL}/_test/health`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "npm run start:api",
      url: `${API_URL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: hermeticEnv,
    },
    {
      command: "node scripts/e2e-web.mjs",
      url: WEB_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: hermeticEnv,
    },
  ],
});
