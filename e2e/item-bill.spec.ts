import { expect, test } from "@playwright/test";
import { addItem } from "./helpers";

test.describe("Take a payment from inventory", () => {
  test("items set the bill, UPI still shows the QR, and cash counts notes against that total", async ({
    page,
  }) => {
    const name = `E2E Bill ${Date.now()}`;
    await addItem(page, name);

    await page.goto("/merchant");
    await expect(page.getByRole("heading", { name: "Take a payment" })).toBeVisible();
    await page.getByLabel("Search items").fill(name);
    await page.getByRole("button", { name: `Add ${name}` }).click();
    await expect(page.getByLabel("Amount (₹)")).toHaveCount(0);
    await page.getByLabel(`Quantity for ${name}`).fill("2");
    await expect(page.getByLabel("Bill total")).toHaveText("₹10.00");

    await page.getByRole("button", { name: "Show QR" }).click();
    await expect(page).toHaveURL(/\/merchant\/sale\//);
    await expect(page.getByRole("heading", { name: "₹10.00" })).toBeVisible();
    await expect(page.getByTestId("upi-qr")).toBeVisible();

    await page.goto("/merchant");
    await page.getByRole("button", { name: "Cash" }).click();
    await page.getByLabel("Search items").fill(name);
    await page.getByRole("button", { name: `Add ${name}` }).click();
    await page.getByLabel(`Quantity for ${name}`).fill("2");
    await expect(page.getByLabel("Bill total")).toHaveText("₹10.00");
    await expect(page.getByText("Bill ₹10.00")).toBeVisible();
    await page.getByRole("button", { name: "₹20", exact: true }).click();
    await expect(page.getByLabel("Cash given")).toHaveValue("20");
    await expect(page.getByText("₹10.00").last()).toBeVisible();
    await page.getByRole("button", { name: "Confirm cash" }).click();
    await expect(page).toHaveURL(/\/merchant\/receipts\//);
    await expect(page.getByText("Paid by cash")).toBeVisible();
    await expect(page.getByText("₹10.00").first()).toBeVisible();
  });

  test("an amount can still be typed when there is no item", async ({ page }) => {
    await page.goto("/merchant");
    await page.getByLabel("Amount (₹)").fill("42.00");
    await page.getByRole("button", { name: "Show QR" }).click();
    await expect(page).toHaveURL(/\/merchant\/sale\//);
    await expect(page.getByTestId("upi-qr")).toBeVisible();
  });
});
