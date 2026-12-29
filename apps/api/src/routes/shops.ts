import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  createInventoryItem,
  deleteInventoryItem,
  getInventoryItem,
  listInventory,
  previewPricing,
  updateInventoryItem,
  type InventoryItemDto,
} from "../services/inventory.js";
import {
  deleteInventoryFile,
  getInventoryFile,
  isInventoryFileKind,
  putInventoryFile,
} from "../services/inventory-files.js";
import { SameAmountInProgressError } from "../services/payments.js";
import { createSale, MarginGuardError, quickSale, quoteSale } from "../services/sales.js";
import {
  createLocation,
  createShop,
  deleteLocation,
  deleteShop,
  getActiveShop,
  getShop,
  listLocations,
  listShops,
  setActiveShop,
  updateLocation,
  updateShop,
} from "../services/shops.js";

const businessTypes = [
  "retail",
  "restaurant",
  "pharmacy",
  "mall_kiosk",
  "supermarket",
] as const;

const shopSchema = z.object({
  name: z.string().min(1).max(128),
  businessType: z.enum(businessTypes).optional(),
  vpaOverride: z
    .string()
    .regex(/^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$/)
    .nullable()
    .optional(),
  minMarginPercent: z.number().min(0).max(100).optional(),
  underMarginMode: z.enum(["warn", "block"]).optional(),
});

const locationSchema = z.object({
  name: z.string().min(1).max(128),
  shopId: z.string().min(1).optional(),
});

const inventorySchema = z.object({
  shopId: z.string().min(1).optional(),
  name: z.string().min(1).max(256),
  sku: z.string().max(64).nullable().optional(),
  qty: z.number().nonnegative().optional(),
  qtyDisplay: z.number().nonnegative().optional(),
  unitPricePaise: z.number().int().nonnegative(),
  bulkQty: z.number().positive(),
  bulkCostPaise: z.number().int().nonnegative(),
  locationId: z.string().nullable().optional(),
  packSize: z.string().max(64).nullable().optional(),
  batchNo: z.string().max(64).nullable().optional(),
  expiryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable().optional(),
  saleMode: z.enum(["unit", "weight"]).optional(),
  weightUnit: z.enum(["kg", "g", "L", "ml"]).nullable().optional(),
  purchaseBillAmountPaise: z.number().int().nonnegative().nullable().optional(),
});

const inventoryUpdateSchema = inventorySchema.partial().extend({
  unitPricePaise: z.number().int().nonnegative().optional(),
  bulkQty: z.number().positive().optional(),
  bulkCostPaise: z.number().int().nonnegative().optional(),
});

function resolveShopId(explicit?: string | null): string {
  if (explicit) {
    const s = getShop(explicit);
    if (!s) throw new Error("Shop not found");
    return s.id;
  }
  const active = getActiveShop();
  if (!active) throw new Error("No active shop");
  return active.id;
}

const STAFF = { config: { access: "staff" as const } };

const isOwner = (req: FastifyRequest) => req.session?.role === "owner";

/** Cashiers see price and stock, not what the shop paid. */
function forRole(req: FastifyRequest, item: InventoryItemDto): InventoryItemDto {
  if (isOwner(req)) return item;
  return {
    ...item,
    bulkQty: null,
    bulkCostPaise: null,
    pricing: null,
    projectedProfit: null,
    hasBatchImage: false,
    hasPurchaseBill: false,
    batchImageMime: null,
    purchaseBillMime: null,
    purchaseBillAmountPaise: null,
    billCheck: null,
  };
}

function fileBytes(body: unknown): Buffer {
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  throw new Error("Send the file as the request body.");
}

export async function shopRoutes(app: FastifyInstance) {
  app.get("/api/merchant/shops", STAFF, async () => {
    return { shops: listShops(), activeShopId: getActiveShop()?.id ?? null };
  });

  app.post("/api/merchant/shops", async (req, reply) => {
    const parsed = shopSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    const shop = createShop(parsed.data);
    return reply.code(201).send({ shop });
  });

  app.put("/api/merchant/shops/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = shopSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      const shop = updateShop(id, parsed.data);
      return { shop };
    } catch (err) {
      return reply.code(404).send({ error: "not_found", message: (err as Error).message });
    }
  });

  app.post("/api/merchant/shops/:id/activate", async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const shop = setActiveShop(id);
      return { shop };
    } catch (err) {
      return reply.code(404).send({ error: "not_found", message: (err as Error).message });
    }
  });

  app.delete("/api/merchant/shops/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      deleteShop(id);
      return { ok: true, shops: listShops(), activeShopId: getActiveShop()?.id ?? null };
    } catch (err) {
      return reply.code(400).send({ error: "delete_failed", message: (err as Error).message });
    }
  });

  app.get("/api/merchant/locations", STAFF, async (req, reply) => {
    const q = req.query as { shopId?: string };
    try {
      const shopId = resolveShopId(q.shopId);
      return { locations: listLocations(shopId), shopId };
    } catch (err) {
      return reply.code(400).send({ error: "bad_shop", message: (err as Error).message });
    }
  });

  app.post("/api/merchant/locations", async (req, reply) => {
    const parsed = locationSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      const shopId = resolveShopId(parsed.data.shopId);
      const location = createLocation(shopId, parsed.data.name);
      return reply.code(201).send({ location });
    } catch (err) {
      return reply.code(400).send({ error: "create_failed", message: (err as Error).message });
    }
  });

  app.put("/api/merchant/locations/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z.object({ name: z.string().min(1).max(128) }).safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      return { location: updateLocation(id, parsed.data.name) };
    } catch (err) {
      return reply.code(404).send({ error: "not_found", message: (err as Error).message });
    }
  });

  app.delete("/api/merchant/locations/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      deleteLocation(id);
      return { ok: true };
    } catch (err) {
      return reply.code(404).send({ error: "not_found", message: (err as Error).message });
    }
  });

  app.get("/api/merchant/inventory", STAFF, async (req, reply) => {
    const q = req.query as {
      shopId?: string;
      page?: string;
      pageSize?: string;
      q?: string;
    };
    try {
      const shopId = resolveShopId(q.shopId);
      const page = listInventory(shopId, {
        page: q.page ? Number(q.page) : 1,
        pageSize: q.pageSize ? Number(q.pageSize) : 25,
        q: q.q,
      });
      return { ...page, items: page.items.map((i) => forRole(req, i)) };
    } catch (err) {
      return reply.code(400).send({ error: "bad_shop", message: (err as Error).message });
    }
  });

  app.post("/api/merchant/inventory", async (req, reply) => {
    const parsed = inventorySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      const shopId = resolveShopId(parsed.data.shopId);
      const item = createInventoryItem({ ...parsed.data, shopId });
      return reply.code(201).send({ item });
    } catch (err) {
      return reply.code(400).send({ error: "create_failed", message: (err as Error).message });
    }
  });

  app.get("/api/merchant/inventory/:id", STAFF, async (req, reply) => {
    const { id } = req.params as { id: string };
    const q = req.query as { sellQty?: string };
    const sellQty = q.sellQty ? Number(q.sellQty) : undefined;
    const item = getInventoryItem(id, sellQty);
    if (!item) return reply.code(404).send({ error: "not_found" });
    return { item: forRole(req, item) };
  });

  app.put("/api/merchant/inventory/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = inventoryUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      const item = updateInventoryItem(id, parsed.data);
      return { item };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const code = message === "Item not found" ? 404 : 400;
      return reply.code(code).send({ error: code === 404 ? "not_found" : "update_failed", message });
    }
  });

  app.delete("/api/merchant/inventory/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      deleteInventoryItem(id);
      return { ok: true };
    } catch (err) {
      return reply.code(404).send({ error: "not_found", message: (err as Error).message });
    }
  });

  app.get("/api/merchant/inventory/:id/files/:kind", STAFF, async (req, reply) => {
    const { id, kind } = req.params as { id: string; kind: string };
    if (!isInventoryFileKind(kind)) return reply.code(404).send({ error: "not_found" });
    if (kind !== "item-image" && !isOwner(req)) {
      return reply.code(403).send({ error: "owner_only", message: "Only the shop owner can do this." });
    }
    const file = getInventoryFile(id, kind);
    if (!file) return reply.code(404).send({ error: "not_found" });
    return reply
      .header("Cache-Control", "private, no-store")
      .header("Content-Disposition", "inline")
      .type(file.mime)
      .send(file.bytes);
  });

  app.put("/api/merchant/inventory/:id/files/:kind", async (req, reply) => {
    const { id, kind } = req.params as { id: string; kind: string };
    if (!isInventoryFileKind(kind)) {
      return reply.code(400).send({ error: "invalid_kind", message: "Unknown file kind." });
    }
    try {
      putInventoryFile(id, kind, fileBytes(req.body));
      const item = getInventoryItem(id);
      return { item };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const code = message === "Item not found" ? 404 : 400;
      return reply.code(code).send({ error: code === 404 ? "not_found" : "upload_failed", message });
    }
  });

  app.delete("/api/merchant/inventory/:id/files/:kind", async (req, reply) => {
    const { id, kind } = req.params as { id: string; kind: string };
    if (!isInventoryFileKind(kind)) {
      return reply.code(400).send({ error: "invalid_kind", message: "Unknown file kind." });
    }
    try {
      deleteInventoryFile(id, kind);
      return { item: getInventoryItem(id) };
    } catch (err) {
      return reply.code(404).send({ error: "not_found", message: (err as Error).message });
    }
  });

  app.post("/api/merchant/inventory/preview-pricing", async (req, reply) => {
    const parsed = z
      .object({
        bulkQty: z.number().positive(),
        bulkCostPaise: z.number().int().nonnegative(),
        unitPricePaise: z.number().int().nonnegative(),
        sellQty: z.number().nonnegative().optional(),
        saleMode: z.enum(["unit", "weight"]).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      return previewPricing(parsed.data);
    } catch (err) {
      return reply.code(400).send({ error: "preview_failed", message: (err as Error).message });
    }
  });

  app.post("/api/merchant/inventory/:id/quick-sale", STAFF, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z
      .object({
        qty: z.number().positive().optional(),
        weightDisplay: z.number().positive().optional(),
        confirmDuplicate: z.boolean().optional(),
        note: z.string().max(256).optional(),
        customerId: z.string().optional(),
        pointsToRedeem: z.number().int().nonnegative().optional(),
        acceptMarginWarning: z.boolean().optional(),
        idempotencyKey: z.string().min(8).max(128).optional(),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      const { margin, item, ...sale } = await quickSale({ inventoryItemId: id, ...parsed.data });
      return reply.code(201).send({
        ...sale,
        item: item && forRole(req, item),
        margin: isOwner(req) ? margin : null,
      });
    } catch (err) {
      if (err instanceof MarginGuardError) {
        const block = err.margin.action === "block";
        return reply.code(block ? 400 : 409).send({
          error: "margin_guard",
          message: isOwner(req)
            ? err.margin.message
            : block
              ? "The price is too low to sell. Ask the owner."
              : "The profit on this sale is below the shop's minimum.",
          margin: isOwner(req) ? err.margin : { action: err.margin.action },
        });
      }
      if (err instanceof SameAmountInProgressError) {
        return reply.code(409).send({
          error: "same_amount_in_progress",
          message: "Another payment of this amount is still open.",
          existing: err.existing,
        });
      }
      return reply
        .code(400)
        .send({ error: "quick_sale_failed", message: (err as Error).message });
    }
  });

  const saleLines = z
    .array(z.object({ itemId: z.string().min(1), qty: z.number().positive() }))
    .min(1)
    .max(50);

  app.post("/api/merchant/sales/quote", STAFF, async (req, reply) => {
    const parsed = z.object({ lines: saleLines }).safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      return { quote: quoteSale(parsed.data.lines) };
    } catch (err) {
      return reply.code(400).send({ error: "quote_failed", message: (err as Error).message });
    }
  });

  app.post("/api/merchant/sales", STAFF, async (req, reply) => {
    const parsed = z
      .object({
        lines: saleLines,
        confirmDuplicate: z.boolean().optional(),
        note: z.string().max(256).optional(),
        acceptMarginWarning: z.boolean().optional(),
        idempotencyKey: z.string().min(8).max(128).optional(),
        method: z.enum(["upi", "cash"]).optional(),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      const { margin, ...sale } = await createSale(parsed.data);
      return reply.code(201).send({
        ...sale,
        margin: isOwner(req) ? margin : null,
      });
    } catch (err) {
      if (err instanceof MarginGuardError) {
        const block = err.margin.action === "block";
        return reply.code(block ? 400 : 409).send({
          error: "margin_guard",
          message: isOwner(req)
            ? err.margin.message
            : block
              ? "The price is too low to sell. Ask the owner."
              : "The profit on this sale is below the shop's minimum.",
          margin: isOwner(req) ? err.margin : { action: err.margin.action },
        });
      }
      if (err instanceof SameAmountInProgressError) {
        return reply.code(409).send({
          error: "same_amount_in_progress",
          message: "Another payment of this amount is still open.",
          existing: err.existing,
        });
      }
      return reply.code(400).send({ error: "sale_failed", message: (err as Error).message });
    }
  });
}
