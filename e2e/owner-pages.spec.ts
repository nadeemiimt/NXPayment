import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { takePayment, uniqueRupees } from "./helpers";

test("every merchant page opens without an error", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("response", (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  for (const [route, heading] of [
    ["pending", "Pending confirms"],
    ["payments", "Payments"],
    ["inventory", "Inventory"],
    ["loyalty", "Loyalty"],
    ["reports", "Reports"],
    ["insights", "Insights"],
    ["tally", "Tally"],
    ["shops", "Shops & locations"],
    ["receipts", "Receipts"],
    ["storage", "Backup"],
    ["devices", "Devices"],
    ["onboarding", "Go-live setup"],
  ]) {
    await page.goto(`/merchant/${route}`);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await page.waitForLoadState("networkidle").catch(() => undefined);
  }
  expect(problems).toEqual([]);
});

test("reports count a confirmed sale", async ({ page }) => {
  await takePayment(page, uniqueRupees(), "for reports");
  await page.getByRole("button", { name: /Money received/ }).click();
  await expect(page).toHaveURL(/\/merchant\/receipts\//);
  await page.goto("/merchant/reports");
  await expect(page.getByText("Sales", { exact: true }).locator("xpath=following-sibling::*[1]")).not.toHaveText("₹0.00");
  await expect(page.getByLabel("GST rate (%)")).toHaveValue("18");
});

test("add a loyalty customer and find them again", async ({ page }) => {
  const phone = `98${String(Date.now()).slice(-8)}`;
  await page.goto("/merchant/loyalty");
  await page.getByLabel("New customer phone").fill(phone);
  await page.getByLabel("New customer name").fill("Asha");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText(phone).first()).toBeVisible();
  await page.getByLabel("Phone to look up").fill(phone);
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page.getByText(/Asha/).first()).toBeVisible();
});

test("backup writes a file, and Home says so when it fails", async ({ page }) => {
  const dir = path.join(process.env.E2E_DIR!, "usb");
  const file = path.join(dir, "shop.sqlite");
  fs.mkdirSync(dir, { recursive: true });
  await page.goto("/merchant/storage");
  await page.getByLabel(/Save the backup to/).fill(file);
  await page.getByRole("button", { name: "Turn on backup" }).click();
  await expect(page.getByRole("button", { name: "Save and back up now" })).toBeVisible();
  await expect.poll(() => fs.existsSync(file)).toBe(true);

  fs.rmSync(dir, { recursive: true });
  fs.writeFileSync(dir, "the drive is gone");
  await page.getByRole("button", { name: "Save and back up now" }).click();
  await expect(page.getByText(/could not|not a folder|failed/i).first()).toBeVisible();
  await page.goto("/merchant");
  await expect(page.getByText("The last backup failed:")).toBeVisible();
});
