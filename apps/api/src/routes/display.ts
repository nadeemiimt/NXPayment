import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { clientIp } from "../lib/access.js";
import { RateLimiter } from "../lib/rate-limit.js";
import {
  createDisplaySession,
  deleteDisplaySession,
  getDisplayState,
  listDisplaySessions,
} from "../services/display.js";

export async function displayRoutes(app: FastifyInstance) {
  /** Wrong codes only, so a working display can poll freely. */
  const misses = new RateLimiter(20, 10 * 60 * 1000);

  app.get("/api/merchant/display-sessions", async () => ({ sessions: listDisplaySessions() }));

  app.post("/api/merchant/display-sessions", async (req, reply) => {
    const parsed = z
      .object({
        shopId: z.string().nullable().optional(),
        label: z.string().max(64).nullable().optional(),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      return reply.code(201).send({ session: createDisplaySession(parsed.data) });
    } catch (err) {
      return reply.code(400).send({ error: "create_failed", message: (err as Error).message });
    }
  });

  app.delete("/api/merchant/display-sessions/:code", async (req, reply) => {
    const { code } = req.params as { code: string };
    if (!deleteDisplaySession(code)) return reply.code(404).send({ error: "not_found" });
    return { ok: true };
  });

  app.get("/api/display/:code", { config: { access: "public" } }, async (req, reply) => {
    const ip = clientIp(req);
    if (misses.blocked(ip)) {
      return reply.code(429).send({ error: "too_many_tries", message: "Too many wrong codes. Wait 10 minutes." });
    }
    const display = getDisplayState((req.params as { code: string }).code);
    if (!display) {
      misses.hit(ip);
      return reply
        .code(404)
        .send({ error: "not_found", message: "This display code no longer works. Make a new one." });
    }
    return { display };
  });
}
