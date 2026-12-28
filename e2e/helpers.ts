import { expect, type Page } from "@playwright/test";
import os from "node:os";
import path from "node:path";

export const OWNER_PASSWORD = "e2e owner password";
export const CASHIER_PIN = "482913";
export const OWNER_STATE = path.join(process.env.E2E_DIR!, "owner.json");
export const API_URL = `http://127.0.0.1:${process.env.E2E_API_PORT}`;

/** An amount no other test uses, so same-amount warnings stay out of the way. */
let next = Math.floor(Math.random() * 4000) + 1000;
export const uniqueRupees = () => ((next += 7) / 100 + 20).toFixed(2);

/** This computer's address on its network, or undefined when it has none. */
export function networkAddress(): string | undefined {
  return Object.values(os.networkInterfaces())
    .flat()
    .find((a) => a && a.family === "IPv4" && !a.internal)?.address;
}

export async function logIn(page: Page, secret: string) {
  await page.goto("/merchant");
  await page.getByLabel(/Owner password or cashier PIN/).fill(secret);
  const answered = page.waitForResponse(/\/api\/auth\/login$/);
  await page.getByRole("button", { name: "Log in" }).click();
  await answered;
}

/** Start a sale from Home and stay on its QR page. Returns the payment id. */
export async function takePayment(page: Page, amount: string, note: string): Promise<string> {
  await page.goto("/merchant");
  await page.getByLabel("Amount (₹)").fill(amount);
  await page.getByLabel("Note (optional)").fill(note);
  await page.getByRole("button", { name: "Show QR" }).click();
  await expect(page).toHaveURL(/\/merchant\/sale\//);
  await expect(page.getByRole("heading", { name: `₹${amount}` })).toBeVisible();
  return page.url().split("/").pop()!;
}

export async function addItem(page: Page, name: string) {
  await page.goto("/merchant/inventory");
  await page.getByRole("button", { name: "Add item" }).click();
  await page.getByLabel("Item name").fill(name);
  await page.getByLabel("Selling price (₹ per piece)").fill("5");
  await page.getByLabel("In stock now (pieces)").fill("25");
  await page.getByLabel("Bought in a lot of (pieces)").fill("100");
  await page.getByLabel("Paid for that lot (₹)").fill("200");
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(itemRow(page, name)).toContainText("25");
}

export const itemRow = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });
