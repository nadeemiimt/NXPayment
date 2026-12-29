import { expect, test } from "@playwright/test";
import { itemRow } from "./helpers";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

test("item photo, batch photo, and purchase bill cross-check", async ({ page }) => {
  const name = `Photo soap ${Date.now()}`;
  await page.goto("/merchant/inventory");
  await page.getByRole("button", { name: "Add item" }).click();
  await page.getByLabel("Item name").fill(name);
  await page.getByLabel("Selling price (₹ per piece)").fill("5");
  await page.getByLabel("In stock now (pieces)").fill("25");
  await page.getByLabel("Bought in a lot of (pieces)").fill("100");
  await page.getByLabel("Paid for that lot (₹)").fill("200");
  await page.getByLabel("Batch no. (optional)").fill("B12");
  await expect(page.getByRole("button", { name: "Take photo" })).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Upload photo" })).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Upload bill" })).toBeVisible();
  await page.getByLabel("Item image", { exact: true }).setInputFiles({ name: "item.png", mimeType: "image/png", buffer: PNG });
  await page.getByLabel("Batch image for reference", { exact: true }).setInputFiles({
    name: "batch.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await page.getByLabel("Original purchase bill", { exact: true }).setInputFiles({
    name: "bill.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await page.getByLabel("Amount on the bill (₹)").fill("180");
  await expect(page.getByTestId("bill-check")).toContainText("does not match the initial purchase of ₹200.00");
  await page.getByLabel("Amount on the bill (₹)").fill("200");
  await expect(page.getByTestId("bill-check")).toContainText("matches the initial purchase of ₹200.00");
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(itemRow(page, name)).toContainText("Bill matches the initial purchase");
  await expect(itemRow(page, name).locator("img")).toBeVisible();
  await itemRow(page, name).getByRole("button", { name: "Check bill" }).click();
  await expect(page.getByTestId("saved-bill-check")).toContainText("matches the initial purchase of ₹200.00");
  await expect(page.getByAltText(`Purchase bill for ${name}`)).toBeVisible();
  await expect(page.getByAltText(`Batch image for ${name}`)).toBeVisible();
});
