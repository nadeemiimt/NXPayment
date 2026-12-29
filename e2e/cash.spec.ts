import { expect, test } from "@playwright/test";
import { takePayment, uniqueRupees } from "./helpers";

test.describe("Cash tender", () => {
  test("Take a payment can take cash without a QR", async ({ page }) => {
    const amount = uniqueRupees(67);
    await page.goto("/merchant");
    await expect(page.getByRole("heading", { name: "Take a payment" })).toBeVisible();
    await page.getByRole("button", { name: "Cash" }).click();
    await expect(page.getByRole("button", { name: "Show QR" })).toHaveCount(0);
    await page.getByLabel("Amount (₹)").fill(amount);
    await page.getByLabel("Note (optional)").fill("home cash");
    await expect(page.getByLabel("Cash given")).toBeVisible();
    await expect(page.getByTestId("upi-qr")).toHaveCount(0);
    await page.getByRole("button", { name: "₹100", exact: true }).click();
    await expect(page.getByText("Change to return")).toBeVisible();
    await page.getByRole("button", { name: "Confirm cash" }).click();
    await expect(page).toHaveURL(/\/merchant\/receipts\//);
    await expect(page.getByText("Paid by cash")).toBeVisible();
    await expect(page.getByText("Cash given")).toBeVisible();
    await expect(page.getByText("Change returned")).toBeVisible();
  });

  test("UPI on Take a payment still shows the QR", async ({ page }) => {
    const amount = uniqueRupees(42);
    await page.goto("/merchant");
    await expect(page.getByRole("button", { name: "UPI" })).toBeVisible();
    await page.getByLabel("Amount (₹)").fill(amount);
    await page.getByRole("button", { name: "Show QR" }).click();
    await expect(page).toHaveURL(/\/merchant\/sale\//);
    await expect(page.getByTestId("upi-qr")).toBeVisible();
  });

  test("exact cash prints the bill, cash given and change", async ({ page }) => {
    const amount = uniqueRupees(41);
    await takePayment(page, amount, "exact cash");
    await expect(page.getByRole("button", { name: "UPI" })).toBeVisible();
    await page.getByRole("button", { name: "Cash" }).click();
    await expect(page.getByRole("heading", { name: `₹${amount}` })).toBeVisible();
    await expect(page.getByTestId("upi-qr")).toHaveCount(0);
    await page.getByRole("button", { name: "Exact" }).click();
    await expect(page.getByText("Change to return")).toBeVisible();
    await page.getByRole("button", { name: "Confirm cash" }).click();
    await expect(page).toHaveURL(/\/merchant\/receipts\//);
    await expect(page.getByText("Cash given")).toBeVisible();
    await expect(page.getByText("Change returned")).toBeVisible();
    await expect(page.getByText("Paid by cash")).toBeVisible();
  });

  test("a larger note shows the change to return", async ({ page }) => {
    await takePayment(page, "67.00", "note cash");
    await page.getByRole("button", { name: "Cash" }).click();
    await page.getByRole("button", { name: "₹100", exact: true }).click();
    await expect(page.getByText("₹33.00")).toBeVisible();
    await page.getByRole("button", { name: "Confirm cash" }).click();
    await expect(page).toHaveURL(/\/merchant\/receipts\//);
    await expect(page.getByText("₹100.00").first()).toBeVisible();
    await expect(page.getByText("₹33.00").first()).toBeVisible();
  });

  test("two ₹500 notes add up on a ₹556 bill", async ({ page }) => {
    await page.goto("/merchant");
    await page.getByRole("button", { name: "Cash" }).click();
    await page.getByLabel("Amount (₹)").fill("556");
    await page.getByRole("button", { name: "₹500", exact: true }).click();
    await expect(page.getByLabel("Cash given")).toHaveValue("500");
    await expect(page.getByText("The customer gave less than the bill.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Confirm cash" })).toBeDisabled();
    await page.getByRole("button", { name: "Add one ₹500" }).click();
    await expect(page.getByLabel("Cash given")).toHaveValue("1000");
    await expect(page.getByLabel("₹500 count")).toHaveText("2");
    await expect(page.getByText("₹444.00")).toBeVisible();
    await expect(page.getByRole("button", { name: "Confirm cash" })).toBeEnabled();
  });

  test("cash less than the bill is refused", async ({ page }) => {
    const amount = uniqueRupees(67);
    await takePayment(page, amount, "short cash");
    await page.getByRole("button", { name: "Cash" }).click();
    await page.getByLabel("Cash given").fill("1");
    await expect(page.getByText("The customer gave less than the bill.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Confirm cash" })).toBeDisabled();
    await expect(page).toHaveURL(/\/merchant\/sale\//);
  });
});

test.describe("Cash tender on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the keypad and change fit on a phone", async ({ page }) => {
    await takePayment(page, "67.50", "phone cash");
    await page.getByRole("button", { name: "Cash" }).click();
    await page.getByRole("button", { name: "1", exact: true }).click();
    await page.getByRole("button", { name: "0", exact: true }).click();
    await page.getByRole("button", { name: "0", exact: true }).click();
    await expect(page.getByLabel("Cash given")).toHaveValue("100");
    await expect(page.getByText("₹32.50")).toBeVisible();
    await expect(page.getByRole("button", { name: "Confirm cash" })).toBeVisible();
  });
});
