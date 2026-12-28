#!/usr/bin/env node
/**
 * Runs the API and the web app in the background, on macOS, Windows and Linux.
 *
 *   npm run dev:up           start both and wait until they answer
 *   npm run dev:down         stop what dev:up started
 *   npm run dev:restart
 *   npm run merchant:launch  start both, then open the merchant pages in a browser
 *
 * Logs and process ids are kept in .local/dev/.
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stateDir = path.join(root, ".local", "dev");
const windows = process.platform === "win32";
/** DB_PATH in deploy/.env.example is for Docker and does not exist on a normal computer. */
const DOCKER_DB_PATH = "/data/nxpayment.sqlite";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pidFile = (name) => path.join(stateDir, `${name}.pid`);
const logFile = (name) => path.join(stateDir, `${name}.log`);

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

/** The process we started, or null. A pid can be reused after a restart, so its command is checked. */
function runningPid(name) {
  let pid;
  try {
    pid = Number(fs.readFileSync(pidFile(name), "utf8"));
  } catch {
    return null;
  }
  try {
    const command = windows
      ? execFileSync("tasklist", ["/FI", `PID eq ${pid}`, "/NH"], { encoding: "utf8" })
      : execFileSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" });
    if (command.includes(windows ? "cmd.exe" : `dev:${name}`)) return pid;
  } catch {
    /* not running */
  }
  fs.rmSync(pidFile(name), { force: true });
  return null;
}

async function down() {
  for (const name of ["api", "web"]) {
    const pid = runningPid(name);
    if (!pid) {
      console.log(`${name} is not running`);
      continue;
    }
    if (windows) {
      execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      // Each app runs in its own process group, so this also stops its child processes.
      process.kill(-pid, "SIGTERM");
      for (let i = 0; i < 40 && groupAlive(pid); i++) await sleep(250);
      if (groupAlive(pid)) process.kill(-pid, "SIGKILL");
    }
    fs.rmSync(pidFile(name), { force: true });
    console.log(`${name} stopped`);
  }
}

function groupAlive(pid) {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}

function portInUse(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });
}

function start(name, env) {
  const log = fs.openSync(logFile(name), "w");
  const child = spawn("npm", ["run", `dev:${name}`], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ["ignore", log, log],
    detached: !windows,
    shell: windows,
    windowsHide: true,
  });
  fs.writeFileSync(pidFile(name), String(child.pid));
  child.unref();
  return child;
}

/** `child` is set only when this run started it. */
async function waitFor(name, url, child) {
  for (let i = 0; i < 180; i++) {
    const ok = await fetch(url).then((r) => r.ok, () => false);
    if (ok) return;
    if (child ? child.exitCode !== null : !runningPid(name)) break;
    await sleep(500);
  }
  const lines = fs.readFileSync(logFile(name), "utf8").trimEnd().split("\n").slice(-15).join("\n");
  await down();
  fail(`${name} did not start. Last lines of ${logFile(name)}:\n\n${lines}`);
}

function openBrowser(url) {
  const [command, args] =
    process.platform === "darwin"
      ? ["open", [url]]
      : windows
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];
  spawn(command, args, { stdio: "ignore", detached: true })
    .on("error", () => console.log(`Open ${url}`))
    .unref();
}

async function up({ open }) {
  if (Number(process.versions.node.split(".")[0]) < 20) fail(`Node.js 20 or newer is needed (this is ${process.version}).`);

  const envPath = path.join(root, ".env");
  const firstRun = !fs.existsSync(envPath);
  if (firstRun) {
    fs.copyFileSync(path.join(root, "deploy", ".env.example"), envPath);
    console.log("Created .env from deploy/.env.example");
  }
  if (!fs.existsSync(path.join(root, "node_modules"))) {
    console.log("Installing packages…");
    execFileSync("npm", ["install"], { cwd: root, stdio: "inherit", shell: windows });
  }
  const { parse } = await import("dotenv");
  const settings = { ...parse(fs.readFileSync(envPath)), ...process.env };

  const apiPort = Number(settings.API_PORT || 3847);
  const api = `http://127.0.0.1:${apiPort}`;
  const web = "http://127.0.0.1:4321";
  fs.mkdirSync(stateDir, { recursive: true });
  fs.mkdirSync(path.join(root, "data"), { recursive: true });

  const env = { NEXT_PUBLIC_API_URL: settings.NEXT_PUBLIC_API_URL || api };
  if (!settings.DB_PATH || settings.DB_PATH === DOCKER_DB_PATH) {
    env.DB_PATH = path.join(root, "data", "nxpayment.sqlite");
  }

  for (const [name, port, url] of [
    ["api", apiPort, `${api}/health`],
    ["web", 4321, web],
  ]) {
    let child;
    if (!runningPid(name)) {
      if (await portInUse(port)) {
        fail(`Port ${port} is used by another program, so ${name} cannot start. Close that program and try again.`);
      }
      console.log(`Starting ${name}…`);
      child = start(name, env);
    }
    await waitFor(name, url, child);
  }

  console.log(`
NXPayment is running

  Merchant  ${web}/merchant
  Checkout  ${web}/checkout
  API       ${api}

  Logs  ${path.relative(process.cwd(), stateDir) || "."}
  Stop  npm run dev:down
`);
  if (open) openBrowser(firstRun ? `${web}/merchant/onboarding` : `${web}/merchant`);
}

const [action, ...flags] = process.argv.slice(2);
if (action === "up") await up({ open: flags.includes("--open") });
else if (action === "down") await down();
else if (action === "restart") {
  await down();
  await up({ open: false });
} else fail("Use: node scripts/dev.mjs up | down | restart");
