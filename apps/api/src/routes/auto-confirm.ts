import type { FastifyError, FastifyInstance } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { countAlertsToReview, dismissAlerts, listAlerts } from "../services/alerts.js";
import { getAutoConfirmSettings, updateAutoConfirmSettings } from "../services/auto-confirm-settings.js";
import { listCredits } from "../services/credits.js";
import {
  checkGmail,
  disconnectGmail,
  getGmailStatus,
  removeGoogleApp,
  saveGoogleApp,
  startGmailConnect,
} from "../services/gmail.js";
import { listObserverDevices, pairObserverDevice, revokeObserverDevice } from "../services/observer-devices.js";
import { secretStatus, setSecret } from "../services/secret-store.js";
import { listTillSales, recordTillSale } from "../services/till.js";
import { connectWhatsApp, disconnectWhatsApp, getWhatsAppStatus, invitePayment } from "../services/whatsapp.js";

const secret = z.string().trim().min(4).max(2048);

const setupStatus = () => ({
  settings: getAutoConfirmSettings(),
  gmail: getGmailStatus(),
  phones: listObserverDevices(),
  whatsapp: getWhatsAppStatus(),
  webhookSecret: secretStatus("WEBHOOK_SECRET"),
});

function httpOrigin(origin: string | undefined): string | null {
  return origin && /^https?:\/\/[^/\s]+$/.test(origin) ? origin : null;
}

/**
 * Every merchant-only route for auto-confirm, WhatsApp, alerts and the till.
 *
 * They all live in this one plugin, under /api/merchant/, so one login check covers them.
 * Routes that verify callers another way are in `verified-callers.ts`.
 */
export async function autoConfirmRoutes(app: FastifyInstance) {
  app.setErrorHandler((err: FastifyError, _req, reply) => {
    if (err instanceof z.ZodError) {
      const [issue] = err.issues;
      return reply.code(400).send({
        error: "invalid_body",
        message: `${issue?.path.join(".") || "Request"}: ${issue?.message ?? "invalid"}`,
      });
    }
    const status = err.statusCode ?? (err.name === "Error" || err.name === "GmailError" ? 400 : 500);
    if (status >= 500) app.log.error({ name: err.name, message: err.message }, "merchant route failed");
    return reply.code(status).send({
      error: "request_failed",
      message: status === 500 ? "Something went wrong. Try again." : err.message,
    });
  });

  app.get("/api/merchant/auto-confirm", async () => setupStatus());

  app.put("/api/merchant/auto-confirm", async (req) => {
    const body = z
      .object({
        autoConfirm: z.boolean(),
        trustedSenders: z.array(z.string().trim().regex(/^[A-Za-z0-9.-]{3,64}$/)).max(20),
        onePaymentAtATime: z.boolean(),
        hideNxChrome: z.boolean(),
        phoneCheck: z.boolean(),
      })
      .partial()
      .strict()
      .parse(req.body);
    updateAutoConfirmSettings(body);
    return setupStatus();
  });

  app.put("/api/merchant/webhook-secret", async (req) => {
    const { secret: value } = z.object({ secret: z.string().trim().min(16).max(256) }).parse(req.body);
    setSecret("WEBHOOK_SECRET", value);
    return setupStatus();
  });

  app.get("/api/merchant/credits", async () => ({ credits: listCredits() }));

  /* Gmail */
  app.put("/api/merchant/gmail/app", async (req) => {
    const body = z
      .object({ clientId: secret.optional(), clientSecret: secret.optional(), json: z.string().max(10_000).optional() })
      .parse(req.body);
    saveGoogleApp(body);
    return setupStatus();
  });

  app.delete("/api/merchant/gmail/app", async () => {
    removeGoogleApp();
    return setupStatus();
  });

  app.post("/api/merchant/gmail/connect", async (req) =>
    startGmailConnect(httpOrigin(req.headers.origin) ?? config.webUrl)
  );

  app.post("/api/merchant/gmail/disconnect", async () => {
    await disconnectGmail();
    return setupStatus();
  });

  app.post("/api/merchant/gmail/check", async () => {
    await checkGmail();
    return setupStatus();
  });

  /* Phones that read bank SMS */
  app.post("/api/merchant/phones", async (req, reply) => {
    const { name } = z.object({ name: z.string().trim().min(1).max(40) }).parse(req.body);
    return reply.code(201).header("Cache-Control", "no-store").send(pairObserverDevice(name));
  });

  app.delete("/api/merchant/phones/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!revokeObserverDevice(id)) return reply.code(404).send({ error: "not_found" });
    return setupStatus();
  });

  /* WhatsApp */
  app.put("/api/merchant/whatsapp", async (req) => {
    const body = z
      .object({
        token: secret.optional(),
        phoneId: secret.optional(),
        templateName: z.string().trim().regex(/^[a-z0-9_]{1,128}$/).optional(),
        templateLang: z.string().trim().regex(/^[a-zA-Z_]{2,16}$/).optional(),
      })
      .parse(req.body);
    await connectWhatsApp(body);
    return setupStatus();
  });

  app.delete("/api/merchant/whatsapp", async () => {
    disconnectWhatsApp();
    return setupStatus();
  });

  app.post("/api/merchant/payments/:id/whatsapp", async (req) => {
    const { id } = req.params as { id: string };
    const { phone } = z.object({ phone: z.string().max(24) }).parse(req.body);
    return invitePayment(id, phone);
  });

  /* Alerts */
  app.get("/api/merchant/alerts", async () => ({ alerts: listAlerts(), toReview: countAlertsToReview() }));

  app.post("/api/merchant/alerts/dismiss", async (req) => {
    const { id } = z.object({ id: z.string().optional() }).parse(req.body ?? {});
    dismissAlerts(id);
    return { alerts: listAlerts(), toReview: countAlertsToReview() };
  });

  /* Till */
  app.get("/api/merchant/till", async () => ({ sales: listTillSales() }));

  app.post("/api/merchant/till", async (req, reply) => {
    const body = z
      .object({
        amountPaise: z.number().int().positive().max(100_000_000_00),
        method: z.enum(["cash", "card_counter"]),
        note: z.string().max(256).optional(),
        idempotencyKey: z.string().min(8).max(128).optional(),
      })
      .parse(req.body);
    return reply.code(201).send({ payment: await recordTillSale(body) });
  });
}
