import { expect, test } from "@playwright/test";
import { addItem, itemRow, takePayment, uniqueRupees } from "./helpers";

test.describe("Taking a payment", () => {
  test("amount, QR, confirm, receipt", async ({ page }) => {
    const amount = uniqueRupees();
    await takePayment(page, amount, "e2e counter sale");
    await expect(page.getByText("to e2e-shop@upi")).toBeVisible();
    await page.getByRole("button", { name: /Money received/ }).click();
    await expect(page).toHaveURL(/\/merchant\/receipts\//);
    await expect(page.getByRole("heading", { name: "Receipt" })).toBeVisible();
    await expect(page.getByText("E2E Store").first()).toBeVisible();
  });

  test("a cancelled sale can still be marked as paid when the money did arrive", async ({ page }) => {
    const amount = uniqueRupees();
    await takePayment(page, amount, "e2e late money");
    await page.getByRole("button", { name: "Cancel sale" }).click();
    await expect(page.getByText(/This sale was cancelled/)).toBeVisible();

    await page.goto("/merchant/payments");
    page.on("dialog", (d) => d.accept());
    const row = page.getByRole("row").filter({ hasText: amount });
    await row.getByRole("button", { name: "Mark as paid" }).click();
    await expect(row.getByText("Paid", { exact: true })).toBeVisible();
  });

  test("a second sale of the same amount asks first", async ({ page }) => {
    const amount = uniqueRupees();
    const first = await takePayment(page, amount, "first");
    const asked: string[] = [];
    page.on("dialog", (d) => {
      asked.push(d.message());
      return d.accept();
    });
    const second = await takePayment(page, amount, "second");
    expect(second).not.toBe(first);
    expect(asked.join()).toMatch(/still open/);
  });

  test("reject and confirm from the Confirm page", async ({ page }) => {
    const [bad, good] = [uniqueRupees(), uniqueRupees()];
    await takePayment(page, bad, "to reject");
    await takePayment(page, good, "to confirm");
    await page.goto("/merchant/pending");
    const card = (amount: string) => page.locator("article").filter({ hasText: amount });
    page.on("dialog", (d) => d.accept());
    await card(bad).getByRole("button", { name: "Reject" }).click();
    await expect(card(bad)).toHaveCount(0);
    await card(good).getByRole("button", { name: /Confirm & print/ }).click();
    await expect(page).toHaveURL(/\/merchant\/receipts\//);
  });

  test("selling an item holds its stock and a cancelled sale gives it back", async ({ page }) => {
    const name = `E2E Soap ${Date.now()}`;
    await addItem(page, name);
    page.on("dialog", (d) => d.accept());
    const sell = async (qty: string) => {
      await page.goto("/merchant/inventory");
      await itemRow(page, name).getByRole("button", { name: "Sell" }).click();
      await page.getByLabel("Quantity", { exact: true }).fill(qty);
      await page.getByRole("button", { name: /Show QR/ }).click();
    };

    await sell("4");
    await expect(page.getByRole("heading", { name: "₹20.00" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel sale" }).click();
    await expect(page.getByText(/Stock and points were given back/)).toBeVisible();
    await page.goto("/merchant/inventory");
    await expect(itemRow(page, name).getByRole("cell").nth(1)).toHaveText("25");

    await sell("3");
    await page.getByRole("button", { name: /Money received/ }).click();
    await expect(page).toHaveURL(/\/merchant\/receipts\//);
    await page.goto("/merchant/inventory");
    await expect(itemRow(page, name).getByRole("cell").nth(1)).toHaveText("22");

    await sell("500");
    await expect(page.getByRole("dialog").getByText(/stock/i).last()).toBeVisible();
    await expect(page).toHaveURL(/\/merchant\/inventory/);
  });
});

test("the countdown starts at 5 minutes on the sale page and at checkout, even with a wrong phone clock", async ({
  page,
  browser,
  baseURL,
}) => {
  const id = await takePayment(page, uniqueRupees(), "countdown");
  const nearlyFive = /Open for (5:00|4:5\d)/;
  await expect(page.getByText(nearlyFive)).toBeVisible();

  const phone = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  // A phone whose clock is 9 hours fast. Timers still run, so the page can load.
  await phone.addInitScript(() => {
    const real = Date.now.bind(Date);
    Date.now = () => real() + 9 * 60 * 60_000;
  });
  const checkout = await phone.newPage();
  await checkout.goto(`${baseURL}/checkout/${id}`);
  await expect(checkout.getByText(nearlyFive)).toBeVisible();
  await phone.close();
});

test.describe("Customer checkout page", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a customer can start and see a payment without a login", async ({ page }) => {
    const amount = uniqueRupees();
    await page.goto("/checkout");
    await page.getByLabel(/Amount \(₹\)/).fill(amount);
    await page.getByRole("button", { name: /Continue to UPI/ }).click();
    await expect(page).toHaveURL(/\/checkout\/[A-Za-z0-9_-]+/);
    await expect(page.getByRole("heading", { name: /Waiting for merchant confirmation/ })).toBeVisible();
    await expect(page.getByText(amount).first()).toBeVisible();
    await expect(page.locator("svg").first()).toBeVisible();
  });
});
