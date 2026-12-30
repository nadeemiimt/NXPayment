import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { compareItemPrice } from "../services/price-compare.js";
import {
  getPriceCompareSettings,
  updatePriceCompareSettings,
} from "../services/price-compare-settings.js";

const STAFF = { config: { access: "staff" as const } };

const settingsFor = (req: FastifyRequest) => {
  const settings = getPriceCompareSettings();
  if (req.session?.role === "owner") return settings;
  return { ...settings, keyLast4: null };
};

export async function priceCompareRoutes(app: FastifyInstance) {
  app.get("/api/merchant/price-compare/settings", STAFF, async (req) => {
    return { settings: settingsFor(req) };
  });

  app.put("/api/merchant/price-compare/settings", async (req, reply) => {
    const parsed = z
      .object({
        enabled: z.boolean().optional(),
        apiKey: z.string().max(256).nullable().optional(),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      return { settings: updatePriceCompareSettings(parsed.data) };
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      return reply.code(status).send({ error: "bad_request", message: (err as Error).message });
    }
  });

  app.post("/api/merchant/inventory/:id/price-compare", STAFF, async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = z
      .object({
        latitude: z.number().min(-90).max(90).optional(),
        longitude: z.number().min(-180).max(180).optional(),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      const compare = await compareItemPrice(id, parsed.data);
      return {
        compare: {
          ...compare,
          settings: settingsFor(req),
        },
      };
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode ?? 400;
      return reply.code(status).send({
        error: status === 404 ? "not_found" : "bad_request",
        message: (err as Error).message,
      });
    }
  });
}
