import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  getStorageSettings,
  runSecondaryBackup,
  updateStorageSettings,
} from "../services/storage.js";

const updateSchema = z.object({
  mode: z.enum(["local_only", "local_replica"]).optional(),
  secondaryPath: z.string().min(1).max(1024).nullable().optional(),
});

export async function storageRoutes(app: FastifyInstance) {
  app.get("/api/merchant/storage", async () => ({ storage: getStorageSettings() }));

  app.put("/api/merchant/storage", async (req, reply) => {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      return { storage: updateStorageSettings(parsed.data) };
    } catch (err) {
      return reply.code(400).send({ error: "update_failed", message: (err as Error).message });
    }
  });

  app.post("/api/merchant/storage/backup", async () => {
    const backup = await runSecondaryBackup();
    return { backup, storage: getStorageSettings() };
  });
}
