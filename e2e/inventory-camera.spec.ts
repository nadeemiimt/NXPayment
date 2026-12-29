import { expect, test } from "@playwright/test";

test.use({
  permissions: ["camera"],
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  },
});

test("inventory photos can be taken with the camera", async ({ page }) => {
  await page.goto("/merchant/inventory");
  await page.getByRole("button", { name: "Add item" }).click();
  await expect(page.getByRole("button", { name: "Take photo" })).toHaveCount(3);

  await page.getByRole("button", { name: "Take photo" }).first().click();
  await expect(page.getByRole("heading", { name: "Take photo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Capture" })).toBeEnabled();
  await page.getByRole("button", { name: "Capture" }).click();
  await expect(page.getByAltText("Item image")).toBeVisible();

  await page.getByRole("button", { name: "Take photo" }).nth(1).click();
  await expect(page.getByRole("button", { name: "Capture" })).toBeEnabled();
  await page.getByRole("button", { name: "Capture" }).click();
  await expect(page.getByAltText("Batch image")).toBeVisible();

  await page.getByRole("button", { name: "Take photo" }).nth(2).click();
  await expect(page.getByRole("button", { name: "Capture" })).toBeEnabled();
  await page.getByRole("button", { name: "Capture" }).click();
  await expect(page.getByAltText("Purchase bill")).toBeVisible();
});
