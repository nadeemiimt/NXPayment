/**
 * Desktop launcher: starts NXPayment with `npm run dev:up` and shows it in a window.
 * It needs an NXPayment checkout and Node.js 20+; it does not contain either.
 */
const { app, BrowserWindow, dialog, shell } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const HOME = "http://127.0.0.1:4321/merchant";
const SETUP = `${HOME}/onboarding`;
let window = null;
let checkout = null;

function findCheckout() {
  const nextToApp = path.dirname(process.execPath);
  return [
    process.env.NXPAYMENT_ROOT,
    path.resolve(__dirname, "../.."),
    path.join(nextToApp, "NXPayment"),
    path.join(nextToApp, "../../../NXPayment"),
    path.join(app.getPath("home"), "NXPayment"),
    path.join(app.getPath("documents"), "NXPayment"),
  ].find((dir) => dir && fs.existsSync(path.join(dir, "scripts", "dev.mjs")));
}

function run(script) {
  const windows = process.platform === "win32";
  // nvm refuses to load in the login shell when npm's own variables are passed on.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^npm_/i.test(k)));
  // Apps opened from Finder do not get the terminal's PATH, so a login shell is used to find npm.
  // Its own session (detached) keeps that shell from suspending a launcher started in a terminal.
  const child = windows
    ? spawn("npm", ["run", script], { cwd: checkout, env, shell: true, windowsHide: true })
    : spawn(process.env.SHELL || "/bin/sh", ["-lic", `npm run ${script}`], {
        cwd: checkout,
        env,
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(output.slice(-1500)))));
  });
}

function openWindow(url) {
  window = new BrowserWindow({ width: 1180, height: 820, title: "NXPayment" });
  const openOutside = (target) => {
    if (/^https?:/.test(target)) shell.openExternal(target);
  };
  window.webContents.setWindowOpenHandler(({ url: target }) => {
    openOutside(target);
    return { action: "deny" };
  });
  // Google refuses sign-in inside an app window, so other sites open in the normal browser.
  window.webContents.on("will-navigate", (event, target) => {
    if (new URL(target).origin === new URL(HOME).origin) return;
    event.preventDefault();
    openOutside(target);
  });
  window.loadURL(url);
}

// A second copy would stop the services when closed, while the first still needs them.
const first = app.requestSingleInstanceLock();
if (!first) app.quit();
app.on("second-instance", () => {
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.focus();
});

app.whenReady().then(async () => {
  if (!first) return;
  checkout = findCheckout();
  if (!checkout) {
    dialog.showErrorBox(
      "NXPayment was not found",
      "Put the NXPayment folder in your home or Documents folder, or set NXPAYMENT_ROOT to where it is."
    );
    return app.quit();
  }
  const firstRun = !fs.existsSync(path.join(checkout, ".env"));
  try {
    await run("dev:up");
    openWindow(firstRun ? SETUP : HOME);
  } catch (err) {
    dialog.showErrorBox("NXPayment did not start", err.message);
    app.quit();
  }
});

app.on("window-all-closed", () => app.quit());

let stopped = false;
app.on("will-quit", (event) => {
  if (stopped || !window) return;
  event.preventDefault();
  stopped = true;
  run("dev:down")
    .catch(() => undefined)
    .finally(() => app.quit());
});
