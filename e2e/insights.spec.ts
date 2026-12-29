import { expect, test } from "@playwright/test";

test("AI insights stay off until a provider key is saved", async ({ page }) => {
  await page.goto("/merchant/insights");
  await expect(page.getByRole("heading", { level: 1, name: "Insights" })).toBeVisible();
  await expect(page.getByTestId("ai-insights-off")).toContainText("AI insights are off");
  await expect(page.getByLabel("Use live AI insights")).not.toBeChecked();
});
