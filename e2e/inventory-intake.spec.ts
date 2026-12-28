import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { itemRow } from "./helpers";

async function writeSheet(file: string, rows: string[][]) {
  if (file.endsWith(".csv")) {
    fs.writeFileSync(file, rows.map((r) => r.join(",")).join("\n"));
    return;
  }
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Items");
  for (const row of rows) sheet.addRow(row);
  await workbook.xlsx.writeFile(file);
}

test.describe("Inventory intake", () => {
  test("scanner Enter opens a new item, and a duplicate barcode opens the existing one", async ({ page }) => {
    const stamp = Date.now();
    const barcode = `8901${stamp}`;
    const name = `Scan soap ${stamp}`;

    await page.goto("/merchant/inventory");
    const scan = page.getByLabel("Scan barcode");
    await expect(scan).toBeVisible();
    await scan.fill(barcode);
    await scan.press("Enter");
    await expect(page.getByRole("heading", { name: "New item" })).toBeVisible();
    await expect(page.getByLabel("Barcode", { exact: true })).toHaveValue(barcode);

    await page.getByLabel("Item name").fill(name);
    await page.getByLabel("Selling price (₹ per piece)").fill("12");
    await page.getByLabel("In stock now (pieces)").fill("8");
    await page.getByLabel("Bought in a lot of (pieces)").fill("10");
    await page.getByLabel("Paid for that lot (₹)").fill("70");
    await page.getByRole("button", { name: "Save item" }).click();
    await expect(itemRow(page, name)).toContainText(barcode);

    await page.getByLabel("Scan barcode").fill(barcode);
    await page.getByLabel("Scan barcode").press("Enter");
    await expect(page.getByRole("heading", { name: `Edit ${name}` })).toBeVisible();
    await expect(page.getByLabel("In stock now (pieces)")).toHaveValue("8");
    await page.getByLabel("In stock now (pieces)").fill("11");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(itemRow(page, name).getByRole("cell").nth(1)).toHaveText("11");
  });

  test("Excel preview rejects a bad row, and a good import adds items", async ({ page }) => {
    const stamp = Date.now();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nxp-import-"));
    const bad = path.join(dir, "bad.xlsx");
    const good = path.join(dir, "good.xlsx");
    await writeSheet(bad, [
      ["name", "barcode", "price", "stock"],
      [`Bad row ${stamp}`, "", "9", "2"],
      [`Good paste ${stamp}`, `PASTE-${stamp}`, "15", "4"],
    ]);
    await writeSheet(good, [
      ["name", "barcode", "price", "cost", "stock", "unit"],
      [`Import tea ${stamp}`, `TEA-${stamp}`, "40", "22", "7", "piece"],
      [`Import rice ${stamp}`, `RICE-${stamp}`, "90", "60", "5", "kg"],
    ]);

    await page.goto("/merchant/inventory");
    await page.getByLabel("Excel or CSV").setInputFiles(bad);
    await expect(page.getByText(/Preview: 1 to add, 0 to update, 1 with errors/)).toBeVisible();
    await expect(page.getByText("Barcode is required.")).toBeVisible();
    await page.getByRole("button", { name: "Save good rows" }).click();
    await expect(page.getByText(/Added 1, updated 0\. 1 row not saved/)).toBeVisible();
    await expect(itemRow(page, `Good paste ${stamp}`)).toBeVisible();
    await expect(itemRow(page, `Bad row ${stamp}`)).toHaveCount(0);

    await page.getByLabel("Excel or CSV").setInputFiles(good);
    await expect(page.getByText(/Preview: 2 to add/)).toBeVisible();
    await page.getByRole("button", { name: "Save good rows" }).click();
    await expect(page.getByText(/Added 2, updated 0/)).toBeVisible();
    await expect(itemRow(page, `Import tea ${stamp}`)).toContainText("7");
    await expect(itemRow(page, `Import rice ${stamp}`)).toContainText("5 kg");
  });
});
