import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  generateAgentKey,
  getAgentKeyStatus,
  revokeAgentKey,
  revokeAllAgentKeys,
} from "../services/agent-keys.js";
import { PLACEHOLDER_VPA } from "../config.js";
import { isExampleWebhookSecret } from "../db/schema.js";
import { getMerchantConfig, rotateWebhookSecret, updateMerchantConfig } from "../services/merchant.js";
import {
  getProviderSettings,
  updateProviderSettings,
} from "../services/providers.js";
import { listWebhookDeliveries } from "../services/webhooks.js";

const updateSchema = z.object({
  primaryVpa: z
    .string()
    .regex(/^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$/)
    .optional(),
  displayName: z.string().min(1).max(64).optional(),
  brandName: z.string().min(1).max(64).optional(),
  webhookUrl: z
    .string()
    .url()
    .regex(/^https?:/i)
    .nullable().optional(),
});

const view = (c: ReturnType<typeof getMerchantConfig>) => ({
  primaryVpa: c.primaryVpa,
  displayName: c.displayName,
  brandName: c.brandName,
  webhookUrl: c.webhookUrl,
  webhookSecretIsExample: isExampleWebhookSecret(c.webhookSecret),
  webhookSecretUnreadable: c.webhookSecretUnreadable,
  upiIdReady: c.primaryVpa.toLowerCase() !== PLACEHOLDER_VPA,
  paymentTtlMs: c.paymentTtlMs,
  updatedAt: c.updatedAt,
});

export async function merchantRoutes(app: FastifyInstance) {
  app.get("/api/merchant/config", async () => {
    const config = getMerchantConfig();
    return { config: view(config) };
  });

  app.put("/api/merchant/config", async (req, reply) => {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    const config = updateMerchantConfig(parsed.data);
    return { config: view(config) };
  });

  app.get("/api/merchant/webhook-secret", async () => ({
    secret: getMerchantConfig().webhookSecret,
  }));

  app.post("/api/merchant/webhook-secret/rotate", async () => ({
    secret: rotateWebhookSecret().webhookSecret,
  }));

  app.get("/api/merchant/webhooks", async () => {
    return { deliveries: listWebhookDeliveries() };
  });

  app.get("/api/merchant/providers", async () => {
    return { providers: getProviderSettings() };
  });

  app.put("/api/merchant/providers", async (req, reply) => {
    const parsed = z
      .object({
        upiEnabled: z.boolean().optional(),
        cardsEnabled: z.boolean().optional(),
        otherEnabled: z.boolean().optional(),
        primaryProvider: z.string().optional(),
        backupProvider: z.string().nullable().optional(),
        agentsEnabled: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    return { providers: updateProviderSettings(parsed.data) };
  });

  app.get("/api/merchant/agents", async () => {
    return getAgentKeyStatus();
  });

  app.post("/api/merchant/agents/keys", async (req, reply) => {
    const parsed = z
      .object({ name: z.string().min(1).max(64).optional() })
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    const settings = getProviderSettings();
    if (!settings.agentsEnabled) {
      updateProviderSettings({ agentsEnabled: true });
    }
    const generated = generateAgentKey(parsed.data.name ?? "default");
    return reply.code(201).send({
      ...generated,
      warning: "Copy the apiKey now — it is shown once and never stored in plaintext.",
    });
  });

  app.post("/api/merchant/agents/keys/:id/revoke", async (req, reply) => {
    const { id } = req.params as { id: string };
    const key = revokeAgentKey(id);
    if (!key) return reply.code(404).send({ error: "not_found" });
    return { key };
  });

  app.post("/api/merchant/agents/revoke-all", async () => {
    const revoked = revokeAllAgentKeys();
    return { revoked, ...getAgentKeyStatus() };
  });
}
