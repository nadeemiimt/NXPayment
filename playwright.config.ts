import { defineConfig, devices } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mockEnv } from "./e2e/mock-providers.mjs";

const ci = !!process.env.CI;
// Away from 3847/4321/4380 on a developer's computer, where a real shop may be running.
// CI uses the default ports, because the web build there has the default API address in it.
process.env.E2E_API_PORT ??= ci ? "3847" : "3947";
process.env.E2E_WEB_PORT ??= ci ? "4321" : "4421";
process.env.E2E_LAN_PORT ??= ci ? "4380" : "4480";
process.env.E2E_MOCK_PORT ??= "3999";
process.env.E2E_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), "nxpayment-e2e-"));

const { E2E_API_PORT, E2E_WEB_PORT, E2E_LAN_PORT, E2E_MOCK_PORT, E2E_DIR } = process.env;
const API_URL = `http://127.0.0.1:${E2E_API_PORT}`;
const WEB_URL = `http://127.0.0.1:${E2E_WEB_PORT}`;
const MOCK_URL = `http://127.0.0.1:${E2E_MOCK_PORT}`;

const env: NodeJS.ProcessEnv = {
  ...process.env,
  API_PORT: E2E_API_PORT,
  WEB_PORT: E2E_WEB_PORT,
  LAN_PORT: E2E_LAN_PORT,
  API_INTERNAL_URL: API_URL,
  DB_PATH: path.join(E2E_DIR, "nxpayment.sqlite"),
  NX_BIND_HOST: "",
  CORS_ORIGIN: "",
  PRIMARY_VPA: "",
  MERCHANT_DISPLAY_NAME: "",
  WEBHOOK_SECRET: "",
  WEBHOOK_URL: "",
  WEB_URL,
  SECRETS_KEY: "e2e-secrets-key",
  GMAIL_REDIRECT_URI: `${API_URL}/api/oauth/google/callback`,
  GMAIL_POLL_MS: "1000",
  ...mockEnv(MOCK_URL),
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: ci ? [["list"], ["html", { open: "never" }]] : [["list"]],
  outputDir: "test-results",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: WEB_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "first login", testMatch: "first-login.setup.ts" },
    {
      name: "chromium",
      dependencies: ["first login"],
      use: { storageState: path.join(E2E_DIR, "owner.json") },
    },
  ],
  webServer: [
    {
      command: `node e2e/mock-providers.mjs ${E2E_MOCK_PORT}`,
      url: `${MOCK_URL}/_test/health`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    { command: "npm run start:api", url: `${API_URL}/health`, reuseExistingServer: false, timeout: 120_000, env },
    { command: "node scripts/e2e-web.mjs", url: WEB_URL, reuseExistingServer: false, timeout: 180_000, env },
  ],
});
