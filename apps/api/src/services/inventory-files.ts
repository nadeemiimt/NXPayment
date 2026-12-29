import { getDb } from "../db/schema.js";

function itemExists(itemId: string): boolean {
  return !!getDb()
    .prepare(`SELECT 1 FROM inventory_items WHERE id = ? AND deleted_at IS NULL`)
    .get(itemId);
}

export const INVENTORY_FILE_KINDS = ["item-image", "batch-image", "purchase-bill"] as const;
export type InventoryFileKind = (typeof INVENTORY_FILE_KINDS)[number];

export const MAX_INVENTORY_FILE_BYTES = 2 * 1024 * 1024;

const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export interface InventoryFileMeta {
  itemImageMime: string | null;
  batchImageMime: string | null;
  purchaseBillMime: string | null;
}

export interface InventoryFile {
  mime: string;
  bytes: Buffer;
}

export function isInventoryFileKind(value: string): value is InventoryFileKind {
  return (INVENTORY_FILE_KINDS as readonly string[]).includes(value);
}

export function sniffInventoryFile(bytes: Buffer, kind: InventoryFileKind): string {
  if (bytes.length === 0) throw new Error("Choose a file to attach.");
  if (bytes.length > MAX_INVENTORY_FILE_BYTES) throw new Error("That file is larger than 2 MB.");

  const mime = sniffMime(bytes);
  if (!mime) throw new Error("Use a JPEG, PNG, WebP or GIF photo, or a PDF of the bill.");
  if (kind !== "purchase-bill" && !IMAGE_MIMES.has(mime)) {
    throw new Error("Item and batch photos must be a JPEG, PNG, WebP or GIF.");
  }
  if (kind === "purchase-bill" && !IMAGE_MIMES.has(mime) && mime !== "application/pdf") {
    throw new Error("The purchase bill must be a photo or a PDF.");
  }
  return mime;
}

function sniffMime(bytes: Buffer): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 6) {
    const head = bytes.subarray(0, 6).toString("ascii");
    if (head === "GIF87a" || head === "GIF89a") return "image/gif";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (bytes.length >= 4 && bytes.subarray(0, 4).toString("ascii") === "%PDF") return "application/pdf";
  return null;
}

export function fileMetaForItems(itemIds: string[]): Map<string, InventoryFileMeta> {
  const meta = new Map<string, InventoryFileMeta>();
  for (const id of itemIds) {
    meta.set(id, { itemImageMime: null, batchImageMime: null, purchaseBillMime: null });
  }
  if (itemIds.length === 0) return meta;
  const placeholders = itemIds.map(() => "?").join(",");
  const rows = getDb()
    .prepare(`SELECT item_id, kind, mime FROM inventory_files WHERE item_id IN (${placeholders})`)
    .all(...itemIds) as Array<{ item_id: string; kind: string; mime: string }>;
  for (const row of rows) {
    const current = meta.get(row.item_id);
    if (!current) continue;
    if (row.kind === "item-image") current.itemImageMime = row.mime;
    if (row.kind === "batch-image") current.batchImageMime = row.mime;
    if (row.kind === "purchase-bill") current.purchaseBillMime = row.mime;
  }
  return meta;
}

export function getInventoryFile(itemId: string, kind: InventoryFileKind): InventoryFile | null {
  if (!itemExists(itemId)) return null;
  const row = getDb()
    .prepare(`SELECT mime, bytes FROM inventory_files WHERE item_id = ? AND kind = ?`)
    .get(itemId, kind) as { mime: string; bytes: Buffer } | undefined;
  return row ? { mime: row.mime, bytes: Buffer.from(row.bytes) } : null;
}

export function putInventoryFile(itemId: string, kind: InventoryFileKind, bytes: Buffer): InventoryFileMeta {
  if (!itemExists(itemId)) throw new Error("Item not found");
  const mime = sniffInventoryFile(bytes, kind);
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO inventory_files (item_id, kind, mime, bytes, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(item_id, kind) DO UPDATE SET mime = excluded.mime, bytes = excluded.bytes, created_at = excluded.created_at`
    )
    .run(itemId, kind, mime, bytes, now);
  getDb().prepare(`UPDATE inventory_items SET updated_at = ? WHERE id = ?`).run(now, itemId);
  return fileMetaForItems([itemId]).get(itemId)!;
}

export function deleteInventoryFile(itemId: string, kind: InventoryFileKind): void {
  if (!itemExists(itemId)) throw new Error("Item not found");
  getDb().prepare(`DELETE FROM inventory_files WHERE item_id = ? AND kind = ?`).run(itemId, kind);
  getDb()
    .prepare(`UPDATE inventory_items SET updated_at = ? WHERE id = ?`)
    .run(new Date().toISOString(), itemId);
}

export function billCheck(
  hasPurchaseBill: boolean,
  purchaseBillAmountPaise: number | null,
  bulkCostPaise: number | null
): "match" | "mismatch" | "need_amount" | null {
  if (!hasPurchaseBill) return null;
  if (purchaseBillAmountPaise == null || bulkCostPaise == null) return "need_amount";
  return purchaseBillAmountPaise === bulkCostPaise ? "match" : "mismatch";
}
