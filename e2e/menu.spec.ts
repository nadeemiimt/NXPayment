import { expect, test } from "@playwright/test";

const DAILY = ["Home", "Confirm", "Payments", "Inventory", "Reports"];
const MORE: [label: string, path: string, heading: string][] = [
  ["Alerts", "alerts", "Alerts"],
  ["Loyalty", "loyalty", "Loyalty"],
  ["Insights", "insights", "Insights"],
  ["Tally", "tally", "Tally"],
  ["Shops", "shops", "Shops & locations"],
  ["Receipts", "receipts", "Receipts"],
  ["Backup", "storage", "Backup"],
  ["Devices", "devices", "Devices"],
  ["Setup", "onboarding", "Go-live setup"],
];

for (const [name, viewport] of [
  ["desktop", { width: 1280, height: 800 }],
  ["phone", { width: 360, height: 740 }],
] as const) {
  test.describe(`Merchant menu on a ${name}`, () => {
    test.use({ viewport });

    test("shows the daily pages and keeps every other page under More", async ({ page }) => {
      await page.goto("/merchant");
      const nav = page.getByRole("navigation", { name: "Merchant" });
      const more = nav.getByRole("button", { name: "More" });
      await expect(nav.getByRole("link")).toHaveText(DAILY);
      for (const entry of [...(await nav.getByRole("link").all()), more]) await expect(entry).toBeInViewport({ ratio: 1 });

      for (const [label, path, heading] of MORE) {
        await more.click();
        await expect(nav.getByRole("link")).toHaveCount(DAILY.length + MORE.length);
        const link = nav.getByRole("link", { name: label });
        await expect(link).toBeInViewport({ ratio: 1 });
        await link.click();
        await expect(page).toHaveURL(new RegExp(`/merchant/${path}$`));
        await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
        await expect(nav.getByRole("link")).toHaveCount(DAILY.length);
      }

      await more.click();
      await page.keyboard.press("Escape");
      await expect(nav.getByRole("link")).toHaveCount(DAILY.length);
      await expect(more).toBeFocused();
      await more.click();
      await page.mouse.click(8, Math.round(viewport.height * 0.7));
      await expect(nav.getByRole("link")).toHaveCount(DAILY.length);
    });
  });
}
