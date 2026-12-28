import { expect, test } from "@playwright/test";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { API_URL, CASHIER_PIN, logIn, networkAddress, OWNER_PASSWORD, takePayment, uniqueRupees } from "./helpers";

const LOGGED_OUT = { cookies: [], origins: [] };

test("merchant pages and data need a login", async ({ browser }) => {
  const context = await browser.newContext({ storageState: LOGGED_OUT });
  const page = await context.newPage();
  for (const path of ["/merchant", "/merchant/payments", "/merchant/storage"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  }
  expect((await context.request.get("/api/payments")).status()).toBe(401);
  await logIn(page, "wrong password");
  await expect(page.getByText("That password or PIN is not right.")).toBeVisible();
  await context.close();
});

test("the login works at localhost as well as 127.0.0.1", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    storageState: LOGGED_OUT,
    baseURL: baseURL!.replace("127.0.0.1", "localhost"),
  });
  const page = await context.newPage();
  await logIn(page, OWNER_PASSWORD);
  const amount = uniqueRupees();
  await takePayment(page, amount, "at localhost");
  await page.getByRole("button", { name: /Money received/ }).click();
  await expect(page).toHaveURL(/localhost.*\/merchant\/receipts\//);
  await context.close();
});

test("another website cannot use the owner's login", async ({ page, baseURL }) => {
  const evil = http.createServer((_, res) => res.setHeader("content-type", "text/html").end("<h1>other site</h1>"));
  await new Promise<void>((done) => evil.listen(0, "127.0.0.1", done));
  try {
    // localhost and 127.0.0.1 are different sites; the login cookie is for 127.0.0.1.
    await page.goto(`http://localhost:${(evil.address() as AddressInfo).port}/`);
    for (const base of [API_URL, baseURL!]) {
      const status = page.waitForResponse((r) => r.url().endsWith("/revoke-all"));
      await page.evaluate(
        (url) => fetch(url, { method: "POST", mode: "no-cors", credentials: "include" }).catch(() => null),
        `${base}/api/merchant/agents/revoke-all`
      );
      expect((await status).status()).toBe(403);
    }
  } finally {
    evil.close();
  }
});

test("a cashier can sell but cannot see or change owner pages", async ({ page, browser }) => {
  await page.goto("/merchant/devices");
  await page.getByLabel(/PIN \(6 digits or more\)/).fill(CASHIER_PIN);
  await page.getByRole("button", { name: "Save PIN" }).click();
  await expect(page.getByText(/Cashier PIN saved/)).toBeVisible();

  const context = await browser.newContext({ storageState: LOGGED_OUT });
  const cashier = await context.newPage();
  await logIn(cashier, CASHIER_PIN);
  await expect(cashier.getByRole("link", { name: "Payments" }).first()).toBeVisible();
  await expect(cashier.getByRole("link", { name: "Reports" })).toHaveCount(0);
  await expect(cashier.getByRole("link", { name: "Setup" })).toHaveCount(0);
  expect((await context.request.get("/api/merchant/config")).status()).toBe(403);
  await takePayment(cashier, uniqueRupees(), "cashier sale");
  await cashier.getByRole("button", { name: /Money received/ }).click();
  await expect(cashier.getByRole("heading", { name: "Receipt" })).toBeVisible();
  await context.close();
});

test("phones and a counter display connect over the shop network", async ({ page, browser }) => {
  const address = networkAddress();
  test.skip(!address, "this computer has no network address");
  const lan = `http://${address}:${process.env.E2E_LAN_PORT}`;
  expect(await fetch(lan).then(() => "open", () => "closed")).toBe("closed");

  await page.goto("/merchant/devices");
  await page.getByRole("checkbox", { name: "Network access" }).click();
  await expect(page.getByText(/^Address:/)).toBeVisible();

  await page.getByRole("button", { name: "Connect cashier phone" }).click();
  const link = await page.locator("a[href*='/connect#']").getAttribute("href");
  const pairUrl = `${lan}/connect#${link!.split("#")[1]}`;
  const phone = await browser.newContext({ storageState: LOGGED_OUT, viewport: { width: 390, height: 844 } });
  const phonePage = await phone.newPage();
  await phonePage.goto(pairUrl);
  await expect(phonePage).toHaveURL(`${lan}/merchant`);

  await page.getByRole("button", { name: "New display" }).click();
  const displayPath = new URL((await page.locator("a[href*='/display/']").getAttribute("href"))!).pathname;
  const tablet = await browser.newContext({ storageState: LOGGED_OUT });
  const display = await tablet.newPage();
  await display.goto(lan + displayPath);
  await expect(display.locator(".kiosk-root")).toBeVisible();

  const amount = uniqueRupees();
  await phonePage.getByLabel("Amount (₹)").fill(amount);
  await phonePage.getByRole("button", { name: "Show QR" }).click();
  await expect(display.getByText(`₹${amount}`)).toBeVisible();
  await phonePage.getByRole("button", { name: /Money received/ }).click();
  await expect(phonePage.getByRole("heading", { name: "Receipt" })).toBeVisible();
  await expect(display.getByText("Paid", { exact: true })).toBeVisible();

  const second = await browser.newContext({ storageState: LOGGED_OUT });
  const secondPage = await second.newPage();
  await secondPage.goto(pairUrl);
  await expect(secondPage.getByText(/used already/)).toBeVisible();

  await page.getByRole("checkbox", { name: "Network access" }).click();
  await expect(page.getByText(/Only this computer can open/)).toBeVisible();
  await expect.poll(() => fetch(lan).then(() => "open", () => "closed")).toBe("closed");
  for (const c of [phone, tablet, second]) await c.close();
});
