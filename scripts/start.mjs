#!/usr/bin/env node
/** Build the web app, then run it with the API. This is the way to run a shop day to day. */
import { npm, runBoth } from "./run-both.mjs";

npm(["run", "build", "--workspace=@nxpayment/web"]).on("exit", (code) => {
  if (code) {
    process.exitCode = code;
    return;
  }
  const port = process.env.WEB_PORT ?? 4321;
  console.log(`\nNXPayment: open http://localhost:${port}/merchant on this computer.\n`);
  runBoth("start");
});
