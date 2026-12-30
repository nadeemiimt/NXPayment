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
        provider: z.string().optional(),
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

  app.get("/api/merchant/inventory/:id/price-compare", STAFF, async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const compare = await compareItemPrice(id);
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
