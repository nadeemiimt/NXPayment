import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { clientIp } from "../lib/access.js";
import { RateLimiter } from "../lib/rate-limit.js";
import { getAutoConfirmSettings } from "../services/auto-confirm-settings.js";
import { finishGmailConnect, GmailError, takeOAuthState } from "../services/gmail.js";
import { sendPhoneCode, verifyPhoneCode, WhatsAppError } from "../services/whatsapp.js";

const PUBLIC = { config: { access: "public" as const } };

/**
 * Callers that are not a signed-in merchant.
 * Google is checked by the one-time `state` we issued. Phone-check codes are rate limited.
 * A phone that reads bank SMS logs in through Devices and uses /api/merchant/sms.
 */
export async function verifiedCallerRoutes(app: FastifyInstance) {
  app.get("/api/oauth/google/callback", { ...PUBLIC, logLevel: "silent" }, async (req, reply) => {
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

  const codeRequests = new RateLimiter(10, 10 * 60_000);
  const codeGuesses = new RateLimiter(30, 10 * 60_000);

  async function limited(limiter: RateLimiter, req: FastifyRequest, reply: FastifyReply, run: () => unknown) {
    const ip = clientIp(req);
    if (!limiter.hit(ip)) {
      return reply.code(429).send({ error: "too_many_attempts", message: "Too many tries. Wait a few minutes." });
    }
    try {
      return await run();
    } catch (err) {
      if (!(err instanceof WhatsAppError)) throw err;
      const message = err.statusCode >= 500 ? "The code could not be sent. Try again or ask the shop." : err.message;
      return reply.code(err.statusCode).send({ error: "phone_check_failed", message });
    }
  }

  app.post("/api/public/phone-check/send", PUBLIC, async (req, reply) => {
    const parsed = z.object({ phone: z.string().max(24) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
    if (!getAutoConfirmSettings().phoneCheck) return reply.code(404).send({ error: "not_found" });
    return limited(codeRequests, req, reply, () => sendPhoneCode(parsed.data.phone));
  });

  app.post("/api/public/phone-check/verify", PUBLIC, async (req, reply) => {
    const parsed = z.object({ challengeId: z.string().max(64), code: z.string().max(12) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
    return limited(codeGuesses, req, reply, () => verifyPhoneCode(parsed.data.challengeId, parsed.data.code));
  });
}
