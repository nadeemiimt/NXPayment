import type { SaleMode, WeightUnit } from "../lib/weight.js";
import { parseSpreadsheet, type SheetTable } from "../lib/spreadsheet.js";
import {
  createInventoryItem,
  findInventoryByBarcode,
  updateInventoryItem,
  type InventoryItemDto,
} from "./inventory.js";

export interface ImportRowPreview {
  row: number;
  name: string;
  barcode: string;
  price: string;
  cost: string;
  stock: string;
  unit: string;
  action: "add" | "update" | "error";
  error: string | null;
  existingId: string | null;
}

export interface ImportPreview {
  rows: ImportRowPreview[];
  addCount: number;
  updateCount: number;
  errorCount: number;
}

export interface ImportResult {
  added: number;
  updated: number;
  skipped: number;
  items: InventoryItemDto[];
}

const HEADER_ALIASES: Record<string, string[]> = {
  name: ["name", "item", "item name", "product", "product name"],
  barcode: ["barcode", "bar code", "ean", "upc", "code", "sku"],
  price: ["price", "selling price", "unit price", "mrp", "sale price"],
  cost: ["cost", "bulk cost", "purchase cost", "paid", "cost price"],
  stock: ["stock", "qty", "quantity", "in stock", "on hand"],
  unit: ["unit", "sold by", "sale unit", "uom"],
};

function headerKey(raw: string): string | null {
  const key = raw.trim().toLowerCase().replace(/[_-]+/g, " ");
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.includes(key)) return field;
  }
  return null;
}

function columnMap(headers: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  headers.forEach((header, i) => {
    const key = headerKey(header);
    if (key && map[key] === undefined) map[key] = i;
  });
  return map;
}

function cell(row: string[], index: number | undefined): string {
  if (index === undefined) return "";
  return (row[index] ?? "").trim();
}

function parseMoney(raw: string, label: string): { ok: true; paise: number } | { ok: false; error: string } {
  if (!raw) return { ok: true, paise: 0 };
  const n = Number(raw.replace(/[₹,\s]/g, ""));
  if (!Number.isFinite(n) || n < 0) return { ok: false, error: `${label} must be a number that is 0 or more.` };
  return { ok: true, paise: Math.round(n * 100) };
}

function parseStock(raw: string): { ok: true; qty: number } | { ok: false; error: string } {
  if (!raw) return { ok: true, qty: 0 };
  const n = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(n) || n < 0) return { ok: false, error: "Stock must be a number that is 0 or more." };
  return { ok: true, qty: n };
}

function parseUnit(raw: string): { saleMode: SaleMode; weightUnit: WeightUnit | null } | { error: string } {
  const unit = raw.trim().toLowerCase();
  if (!unit || ["piece", "pieces", "unit", "pc", "pcs", "nos", "no"].includes(unit)) {
    return { saleMode: "unit", weightUnit: null };
  }
  if (unit === "kg" || unit === "g" || unit === "ml") return { saleMode: "weight", weightUnit: unit };
  if (unit === "l" || unit === "ltr" || unit === "litre" || unit === "liter") {
    return { saleMode: "weight", weightUnit: "L" };
  }
  return { error: `Unit "${raw}" is not piece, kg, g, L or ml.` };
}

function previewTable(shopId: string, table: SheetTable): ImportPreview {
  const cols = columnMap(table.headers);
  if (cols.name === undefined) {
    throw new Error("The file needs a name column.");
  }
  if (cols.barcode === undefined) {
    throw new Error("The file needs a barcode column.");
  }

  const seen = new Map<string, number>();
  const rows: ImportRowPreview[] = table.rows.map((raw, i) => {
    const rowNumber = i + 2;
    const name = cell(raw, cols.name);
    const barcode = cell(raw, cols.barcode);
    const price = cell(raw, cols.price);
    const cost = cell(raw, cols.cost);
    const stock = cell(raw, cols.stock);
    const unit = cell(raw, cols.unit);
    const base = { row: rowNumber, name, barcode, price, cost, stock, unit, existingId: null as string | null };

    if (!name) return { ...base, action: "error" as const, error: "Name is required." };
    if (!barcode) return { ...base, action: "error" as const, error: "Barcode is required." };

    const first = seen.get(barcode);
    if (first) {
      return { ...base, action: "error" as const, error: `Barcode ${barcode} is already on row ${first}.` };
    }
    seen.set(barcode, rowNumber);

    const moneyPrice = parseMoney(price, "Price");
    if (!moneyPrice.ok) return { ...base, action: "error" as const, error: moneyPrice.error };
    const moneyCost = parseMoney(cost, "Cost");
    if (!moneyCost.ok) return { ...base, action: "error" as const, error: moneyCost.error };
    const qty = parseStock(stock);
    if (!qty.ok) return { ...base, action: "error" as const, error: qty.error };
    const parsedUnit = parseUnit(unit);
    if ("error" in parsedUnit) return { ...base, action: "error" as const, error: parsedUnit.error };

    const existing = findInventoryByBarcode(shopId, barcode);
    return {
      ...base,
      action: existing ? "update" : "add",
      error: null,
      existingId: existing?.id ?? null,
    };
  });

  return {
    rows,
    addCount: rows.filter((r) => r.action === "add").length,
    updateCount: rows.filter((r) => r.action === "update").length,
    errorCount: rows.filter((r) => r.action === "error").length,
  };
}

export async function previewInventoryImport(
  shopId: string,
  filename: string,
  buffer: Buffer
): Promise<ImportPreview> {
  return previewTable(shopId, await parseSpreadsheet(filename, buffer));
}

export async function applyInventoryImport(
  shopId: string,
  filename: string,
  buffer: Buffer
): Promise<ImportResult> {
  const preview = await previewInventoryImport(shopId, filename, buffer);
  const items: InventoryItemDto[] = [];
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const row of preview.rows) {
    if (row.action === "error") {
      skipped += 1;
      continue;
    }
    const unit = parseUnit(row.unit);
    if ("error" in unit) {
      skipped += 1;
      continue;
    }
    const price = parseMoney(row.price, "Price");
    const cost = parseMoney(row.cost, "Cost");
    const stock = parseStock(row.stock);
    if (!price.ok || !cost.ok || !stock.ok) {
      skipped += 1;
      continue;
    }

    if (row.action === "update" && row.existingId) {
      const patch: Parameters<typeof updateInventoryItem>[1] = {
        name: row.name,
        barcode: row.barcode,
      };
      if (row.price) patch.unitPricePaise = price.paise;
      if (row.cost) {
        patch.bulkCostPaise = cost.paise;
        patch.bulkQty = 1;
      }
      if (row.stock) {
        if (unit.saleMode === "weight") patch.qtyDisplay = stock.qty;
        else patch.qty = stock.qty;
      }
      if (row.unit) {
        patch.saleMode = unit.saleMode;
        patch.weightUnit = unit.weightUnit;
      }
      items.push(updateInventoryItem(row.existingId, patch));
      updated += 1;
    } else {
      items.push(
        createInventoryItem({
          shopId,
          name: row.name,
          barcode: row.barcode,
          unitPricePaise: price.paise,
          bulkQty: 1,
          bulkCostPaise: cost.paise,
          saleMode: unit.saleMode,
          weightUnit: unit.weightUnit,
          ...(unit.saleMode === "weight" ? { qtyDisplay: stock.qty } : { qty: stock.qty }),
        })
      );
      added += 1;
    }
  }

  return { added, updated, skipped, items };
}
