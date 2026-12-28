import fs from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const envFile = path.join(root, ".env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

export function npm(args) {
  return spawn("npm", args, {
    cwd: root,
    env: process.env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
}

/** Run the API and the web app until either stops or the user presses Ctrl+C. */
export function runBoth(mode) {
  const web = ["run", mode, "--workspace=@nxpayment/web"];
  if (process.env.WEB_PORT) web.push("--", "-p", process.env.WEB_PORT);
  const kids = [
    ["api", npm(["run", mode, "--workspace=@nxpayment/api"])],
    ["web", npm(web)],
  ];
  const stop = () => {
    for (const [, k] of kids) if (k.exitCode === null) k.kill("SIGTERM");
  };
  for (const [name, child] of kids) {
    child.on("exit", (code) => {
      if (code) console.error(`NXPayment ${name} stopped (code ${code}).`);
      stop();
      process.exitCode ||= code ?? 0;
    });
  }
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
