import { expect, test } from "@playwright/test";
import { OWNER_PASSWORD, OWNER_STATE } from "./helpers";

test("new shop: set a password, add a UPI ID, then sell", async ({ page }) => {
  await page.goto("/merchant");
  await expect(page.getByRole("heading", { name: "Set your owner password" })).toBeVisible();
  await page.getByLabel(/New password/).fill(OWNER_PASSWORD);
  await page.getByLabel("Same password again").fill("something else");
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByText("The two passwords are not the same.")).toBeVisible();
  await page.getByLabel("Same password again").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Set password" }).click();

  // Without a UPI ID there is nobody to pay, so Home sends the owner to Setup.
  await page.getByRole("link", { name: "Open Setup" }).click();
  await expect(page.getByRole("heading", { name: "Go-live setup" })).toBeVisible();
  await page.getByLabel("Your UPI ID").fill("e2e-shop@upi");
  await page.getByLabel(/Shop name/).fill("E2E Store");
  await page.getByRole("button", { name: "Save & continue" }).click();
  await expect(page.getByText(/Saved\. Try a/)).toBeVisible();

  await page.goto("/merchant");
  await expect(page.getByRole("heading", { level: 1, name: "E2E Store" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show QR" })).toBeVisible();
  await page.context().storageState({ path: OWNER_STATE });
});
