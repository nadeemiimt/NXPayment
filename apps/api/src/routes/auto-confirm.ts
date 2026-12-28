import type { FastifyError, FastifyInstance } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { isViaLan } from "../lib/access.js";
import { parseCreditAlert } from "../lib/credit-parser.js";
import { phoneSourceTrust } from "../lib/credit-sources.js";
import { countAlertsToReview, dismissAlerts, listAlerts } from "../services/alerts.js";
import { listSessions, markReadingSms } from "../services/auth.js";
import { getAutoConfirmSettings, updateAutoConfirmSettings } from "../services/auto-confirm-settings.js";
import { listCredits, recordCredit } from "../services/credits.js";
import {
  checkGmail,
  disconnectGmail,
  getGmailStatus,
  removeGoogleApp,
  saveGoogleApp,
  startGmailConnect,
} from "../services/gmail.js";
import { secretStatus } from "../services/secret-store.js";
import { connectWhatsApp, disconnectWhatsApp, getWhatsAppStatus, invitePayment } from "../services/whatsapp.js";

const secret = z.string().trim().min(4).max(2048);

const STAFF = { config: { access: "staff" as const } };

const setupStatus = () => ({
  settings: getAutoConfirmSettings(),
  gmail: getGmailStatus(),
  phones: listSessions()
    .filter((s) => s.smsLastSeenAt)
    .map((s) => ({ id: s.id, name: s.label, lastSeenAt: s.smsLastSeenAt })),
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

  app.get("/api/merchant/matching", async () => setupStatus());

  app.put("/api/merchant/matching", async (req) => {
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

  app.post("/api/merchant/gmail/connect", async (req, reply) => {
    if (isViaLan(req)) {
      return reply.code(403).send({
        error: "local_only",
        message: "Connect Gmail on the computer that runs NXPayment.",
      });
    }
    return startGmailConnect(httpOrigin(req.headers.origin) ?? config.webUrl);
  });

  app.post("/api/merchant/gmail/disconnect", async () => {
    await disconnectGmail();
    return setupStatus();
  });

  app.post("/api/merchant/gmail/check", async () => {
    await checkGmail();
    return setupStatus();
  });

  /* A logged-in phone posts bank SMS here. The login is the one from Devices. */
  app.get("/api/merchant/sms", STAFF, async (req) => {
    markReadingSms(req.session!.id);
    return { ok: true, name: req.session!.label, autoConfirm: getAutoConfirmSettings().autoConfirm };
  });

  app.post("/api/merchant/sms", STAFF, async (req, reply) => {
    const parsed = z
      .object({
        app: z.string().max(200),
        sender: z.string().max(200).default(""),
        text: z.string().max(4000),
        postedAt: z.number().int().positive(),
        sentAt: z.number().int().positive(),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
    markReadingSms(req.session!.id);
    const { app: packageName, sender, text, postedAt, sentAt } = parsed.data;
    const trust = phoneSourceTrust(packageName, sender, getAutoConfirmSettings().trustedSenders);
    const credit = trust === "ignore" ? null : parseCreditAlert(text);
    if (!credit) return { status: "ignored" };
    const age = Math.max(0, sentAt - postedAt);
    const result = await recordCredit({
      ...credit,
      observedAt: new Date(Date.now() - age).toISOString(),
      source: `phone:${req.session!.label}`,
      externalId: `phone:${req.session!.id}:${packageName}:${postedAt}:${credit.amountPaise}`,
      trusted: trust === "trusted",
    });
    return { status: result.repeated ? "repeated" : result.credit.outcome };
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

  app.post("/api/merchant/payments/:id/whatsapp", STAFF, async (req) => {
    const { id } = req.params as { id: string };
    const { phone } = z.object({ phone: z.string().max(24) }).parse(req.body);
    return invitePayment(id, phone);
  });

  /* Alerts */
  app.get("/api/merchant/alerts", STAFF, async () => ({ alerts: listAlerts(), toReview: countAlertsToReview() }));

  app.post("/api/merchant/alerts/dismiss", STAFF, async (req) => {
    const { id } = z.object({ id: z.string().optional() }).parse(req.body ?? {});
    dismissAlerts(id);
    return { alerts: listAlerts(), toReview: countAlertsToReview() };
  });
}
