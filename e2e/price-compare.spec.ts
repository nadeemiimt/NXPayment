import { expect, test } from "@playwright/test";
import { itemRow } from "./helpers";

test("web price check stays off until a Gemini key is saved", async ({ page, context }) => {
  const name = `Price soap ${Date.now()}`;
  await page.goto("/merchant/inventory");
  await expect(page.getByRole("heading", { name: "Web price check" })).toBeVisible();
  await expect(page.getByText("Off until this shop turns it on and saves a Gemini key")).toBeVisible();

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
  await expect(page.getByTestId("price-compare-off")).toContainText("Gemini key");
  await page.getByRole("button", { name: "Close" }).click();

  await page.getByLabel("Compare selling prices with the public web").check();
  await page.getByLabel("Gemini key").fill("e2e-gemini-key");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 12.9716, longitude: 77.5946 });
  await itemRow(page, name).getByRole("button", { name: "Compare" }).click();
  await expect(page.getByTestId("price-compare-verdict")).toContainText("higher");
  await expect(page.getByTestId("price-compare")).toContainText("BigBasket");
  await expect(page.getByTestId("price-compare")).toContainText("Amazon");
  await expect(page.getByTestId("price-compare")).toContainText("₹5.00");
  await expect(page.getByTestId("price-compare-verdict")).not.toContainText("Location was not used");
  await page.getByRole("button", { name: "Close" }).click();

  await context.clearPermissions();
  await itemRow(page, name).getByRole("button", { name: "Compare" }).click();
  await expect(page.getByTestId("price-compare-verdict")).toContainText("higher");
  await expect(page.getByTestId("price-compare-verdict")).toContainText("Location was not used");
  await expect(page.getByTestId("price-compare")).toContainText("BigBasket");
});
