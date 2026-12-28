#!/usr/bin/env node
/**
 * Serve the web app for Playwright. CI builds it first and gets `next start`; elsewhere
 * this is `next dev`, so a test run never replaces the build a real shop is using.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const child = spawn(
  "npm",
  ["run", process.env.CI ? "start" : "dev", "--workspace=@nxpayment/web", "--", "-p", process.env.WEB_PORT ?? "4321"],
  { cwd: root, env: process.env, stdio: "inherit", shell: process.platform === "win32" }
);

child.on("exit", (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});
