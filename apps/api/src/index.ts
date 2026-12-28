import { buildApp } from "./app.js";
import { config, isLoopbackHost } from "./config.js";
import { getSetupCode } from "./lib/access.js";
import { isClaimed } from "./services/auth.js";
import { networkEnabled, networkStatus, startLan } from "./services/network.js";
import { checkGmail } from "./services/gmail.js";
import { expireDuePayments } from "./services/payments.js";
import { runSecondaryBackup, shouldRunPeriodicBackup } from "./services/storage.js";

const app = await buildApp();

const expireTimer = setInterval(() => {
  try {
    const n = expireDuePayments();
    if (n > 0) app.log.info({ expired: n }, "expired payments");
  } catch (err) {
    app.log.error(err, "expire job failed");
  }
}, config.expirePollMs);
expireTimer.unref();

const backupTimer = setInterval(async () => {
  try {
    if (!shouldRunPeriodicBackup()) return;
    const result = await runSecondaryBackup();
    if (!result.ok) app.log.warn({ err: result.error }, "backup failed");
  } catch (err) {
    app.log.error(err, "backup job failed");
  }
}, config.storageBackupIntervalMs);
backupTimer.unref();

const gmailTimer = setInterval(() => {
  void checkGmail().catch((err) => app.log.error(err, "gmail check failed"));
}, config.gmailPollMs);
gmailTimer.unref();

await app.listen({ port: config.port, host: config.host });
app.log.info(`NXPayment API listening on http://${config.host}:${config.port}`);

if (process.env.API_HOST && !isLoopbackHost(process.env.API_HOST) && !process.env.NX_BIND_HOST) {
  app.log.warn("API_HOST is no longer used. Turn on network access in the app instead.");
}
if (process.env.CORS_ORIGIN === "*") {
  app.log.warn("CORS_ORIGIN=* is ignored. Only this app's own pages may call the API.");
}

if (networkEnabled()) {
  try {
    await startLan(app.routing);
    app.log.info({ urls: networkStatus().urls }, "network access is on");
  } catch (err) {
    app.log.error(err, "could not open the network port");
  }
}

if (!isClaimed()) {
  if (isLoopbackHost(config.host)) {
    app.log.warn("No owner password yet. Open the merchant page on this computer to set one.");
  } else {
    app.log.warn(`No owner password yet. Setup code for the merchant page: ${getSetupCode()}`);
  }
}
