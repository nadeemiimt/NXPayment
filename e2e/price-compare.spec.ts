import { expect, test } from "@playwright/test";
import { itemRow } from "./helpers";

test("web price check stays off until a provider key is saved", async ({ page }) => {
  const name = `Price soap ${Date.now()}`;
  await page.goto("/merchant/inventory");
  await expect(page.getByRole("heading", { name: "Web price check" })).toBeVisible();
  await expect(page.getByText("Off until this shop turns it on")).toBeVisible();

  await page.getByRole("button", { name: "Add item" }).click();
  await page.getByLabel("Item name").fill(name);
  await page.getByLabel("Selling price (₹ per piece)").fill("5");
  await page.getByLabel("In stock now (pieces)").fill("25");
  await page.getByLabel("Bought in a lot of (pieces)").fill("100");
  await page.getByLabel("Paid for that lot (₹)").fill("200");
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(itemRow(page, name)).toBeVisible();

  await itemRow(page, name).getByRole("button", { name: "Compare" }).click();
  await expect(page.getByTestId("price-compare")).toContainText("Your selling price");
  await expect(page.getByTestId("price-compare-off")).toContainText("Web price check is off");
  await page.getByRole("button", { name: "Close" }).click();

  await page.getByLabel("Compare selling prices with the public web").check();
  await page.getByLabel("Provider key").fill("e2e-search-key");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await itemRow(page, name).getByRole("button", { name: "Compare" }).click();
  await expect(page.getByTestId("price-compare-verdict")).toContainText("higher");
  await expect(page.getByTestId("price-compare")).toContainText("BigBasket");
  await expect(page.getByTestId("price-compare")).toContainText("Amazon");
  await expect(page.getByTestId("price-compare")).toContainText("₹5.00");
});
