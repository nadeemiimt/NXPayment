import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { parseCreditAlert } from "../lib/credit-parser.js";
import { phoneSourceTrust } from "../lib/credit-sources.js";
import { RateLimiter } from "../lib/rate-limiter.js";
import { getAutoConfirmSettings, getStorefront } from "../services/auto-confirm-settings.js";
import { recordCredit } from "../services/credits.js";
import { finishGmailConnect, GmailError, takeOAuthState } from "../services/gmail.js";
import { authenticateObserverDevice } from "../services/observer-devices.js";
import { sendPhoneCode, verifyPhoneCode, WhatsAppError } from "../services/whatsapp.js";

/**
 * Routes a merchant login cannot protect, because the caller is not a signed-in merchant.
 * Each one checks its caller itself: a paired phone by its device key, Google by the
 * one-time `state` we issued. The buyer routes are public, limited, and return no secrets.
 */
export async function verifiedCallerRoutes(app: FastifyInstance) {
  /* Paired phone: Authorization: Bearer <device key> */
  const badKeys = new RateLimiter(20, 60_000);

  function requirePhone(req: FastifyRequest, reply: FastifyReply) {
    if (badKeys.isBlocked(req.ip)) {
      reply.code(429).send({ error: "too_many_attempts" });
      return null;
    }
    const device = authenticateObserverDevice(req.headers.authorization);
    if (!device) {
      badKeys.hit(req.ip);
      reply.code(401).send({ error: "invalid_device_key", message: "Pair this phone again from Setup." });
    }
    return device;
  }

  app.get("/api/observer/status", async (req, reply) => {
    const device = requirePhone(req, reply);
    if (!device) return reply;
    return { ok: true, name: device.name, autoConfirm: getAutoConfirmSettings().autoConfirm };
  });

  app.post("/api/observer/credits", async (req, reply) => {
    const device = requirePhone(req, reply);
    if (!device) return reply;
    const parsed = z
      .object({
        app: z.string().max(200),
        sender: z.string().max(200).default(""),
        text: z.string().max(4000),
        postedAt: z.number().int().positive(),
        /** The phone's clock when it sent this, used to correct a clock that is wrong. */
        sentAt: z.number().int().positive(),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });

    const { app: packageName, sender, text, postedAt, sentAt } = parsed.data;
    const trust = phoneSourceTrust(packageName, sender, getAutoConfirmSettings().trustedSenders);
    const credit = trust === "ignore" ? null : parseCreditAlert(text);
    if (!credit) return { status: "ignored" };

    const age = Math.max(0, sentAt - postedAt);
    const result = await recordCredit({
      ...credit,
      observedAt: new Date(Date.now() - age).toISOString(),
      source: `phone:${device.name}`,
      externalId: `phone:${device.id}:${packageName}:${postedAt}:${credit.amountPaise}`,
      trusted: trust === "trusted",
    });
    return { status: result.repeated ? "repeated" : result.credit.outcome };
  });

  /* Google sign-in return: `state` must be one we issued, unused and under 10 minutes old.
     Request logging is off because the URL carries the one-time code. */
  app.get("/api/oauth/google/callback", { logLevel: "silent" }, async (req, reply) => {
    const { state, code, error } = req.query as Record<string, unknown>;
    reply.header("Cache-Control", "no-store").header("Referrer-Policy", "no-referrer");

    const issued = typeof state === "string" ? takeOAuthState(state) : null;
    if (!issued) {
      return reply
        .code(400)
        .type("text/plain; charset=utf-8")
        .send("This sign-in link is not valid or has expired. Go back to Setup and connect Gmail again.");
    }

    const back = new URL("/merchant/onboarding", issued.returnOrigin ?? config.webUrl);
    back.hash = "auto-confirm";
    try {
      if (typeof code !== "string" || error) throw new GmailError("Gmail was not connected.");
      await finishGmailConnect(code, issued.verifier);
      back.searchParams.set("gmail", "connected");
    } catch (err) {
      back.searchParams.set("gmail", "failed");
      back.searchParams.set("reason", err instanceof GmailError ? err.message : "Something went wrong. Try again.");
    }
    return reply.redirect(back.toString());
  });

  /* Buyer checkout */
  const codeRequests = new RateLimiter(10, 10 * 60_000);
  const codeGuesses = new RateLimiter(30, 10 * 60_000);

  app.get("/api/public/storefront", async () => ({ storefront: getStorefront() }));

  async function limited(limiter: RateLimiter, req: FastifyRequest, reply: FastifyReply, run: () => unknown) {
    if (limiter.isBlocked(req.ip)) {
      return reply.code(429).send({ error: "too_many_attempts", message: "Too many tries. Wait a few minutes." });
    }
    limiter.hit(req.ip);
    try {
      return await run();
    } catch (err) {
      if (!(err instanceof WhatsAppError)) throw err;
      // Meta's own wording can describe the merchant's account, so buyers get a plain message.
      const message = err.statusCode >= 500 ? "The code could not be sent. Try again or ask the shop." : err.message;
      return reply.code(err.statusCode).send({ error: "phone_check_failed", message });
    }
  }

  app.post("/api/public/phone-check/send", async (req, reply) => {
    const parsed = z.object({ phone: z.string().max(24) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
    if (!getAutoConfirmSettings().phoneCheck) return reply.code(404).send({ error: "not_found" });
    return limited(codeRequests, req, reply, () => sendPhoneCode(parsed.data.phone));
  });

  app.post("/api/public/phone-check/verify", async (req, reply) => {
    const parsed = z.object({ challengeId: z.string().max(64), code: z.string().max(12) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
    return limited(codeGuesses, req, reply, () => verifyPhoneCode(parsed.data.challengeId, parsed.data.code));
  });
}
