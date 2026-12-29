import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { clientIp } from "../lib/access.js";
import { RateLimiter } from "../lib/rate-limit.js";
import { getAutoConfirmSettings, isPhoneCheckRequired } from "../services/auto-confirm-settings.js";
import { getPendingWithAssists, recordObservedCredit, CreditError } from "../services/credits.js";
import { releasePhonePass, usePhonePass } from "../services/whatsapp.js";
import { getMerchantConfig, resolveReceivingVpa } from "../services/merchant.js";
import {
  IdempotencyMismatchError,
  PaymentInProgressError,
  PaymentStateError,
  SameAmountInProgressError,
  UpiIdMissingError,
  cancelPayment,
  createPayment,
  getPayment,
  CashTenderError,
  settleInPerson,
  listPayments,
  listPendingConfirms,
  merchantConfirm,
  merchantReject,
  toPublicPayment,
} from "../services/payments.js";
import { PLACEHOLDER_VPA } from "../config.js";
import { getActiveShop } from "../services/shops.js";

const PUBLIC = { config: { access: "public" as const } };

/** UPI's own limit for one payment is lower; this only stops typing mistakes and overflow. */
const MAX_PAISE = 10_00_00_000;

const createSchema = z.object({
  amountPaise: z.number().int().positive().max(MAX_PAISE),
  merchantOrderId: z.string().min(1).max(128).optional(),
  note: z.string().max(256).optional(),
  idempotencyKey: z.string().min(8).max(128).optional(),
  confirmDuplicate: z.boolean().optional(),
  shopId: z.string().min(1).optional(),
  phonePass: z.string().max(128).optional(),
  method: z.enum(["upi", "cash"]).optional(),
});

function actionFailed(reply: FastifyReply, error: string, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  if (err instanceof PaymentStateError) {
    return reply.code(409).send({ error, message, status: err.status });
  }
  if (err instanceof CashTenderError) {
    return reply.code(400).send({ error: err.code, message: err.message });
  }
  if (err instanceof CreditError) return reply.code(409).send({ error, message });
  return reply.code(message === "Payment not found" ? 404 : 400).send({ error, message });
}

export async function paymentRoutes(app: FastifyInstance) {
  /** Buyers open these pages without a login, so this shows only what a QR already shows. */
  app.get("/api/checkout/config", PUBLIC, async () => {
    const receiving = resolveReceivingVpa();
    const settings = getAutoConfirmSettings();
    return {
      shopName: receiving.name,
      brandName: getMerchantConfig().brandName,
      receivingVpa: receiving.vpa,
      ready: receiving.vpa.toLowerCase() !== PLACEHOLDER_VPA,
      logoUrl: getMerchantConfig().logoUrl,
      hideNxChrome: settings.hideNxChrome,
      phoneCheckRequired: isPhoneCheckRequired(),
    };
  });

  const newPayments = new RateLimiter(30, 60_000);

  app.post("/api/payments", PUBLIC, async (req, reply) => {
    if (!req.session && !newPayments.hit(clientIp(req))) {
      return reply
        .code(429)
        .send({ error: "too_many", message: "Too many new payments. Wait a minute." });
    }
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    const phonePass = parsed.data.phonePass ?? "";
    if (!req.session && isPhoneCheckRequired()) {
      if (!phonePass || !usePhonePass(phonePass)) {
        return reply.code(403).send({
          error: "phone_check_required",
          message: "Check the customer's number first.",
        });
      }
    }
    try {
      const { phonePass: _pass, method, ...paymentInput } = parsed.data;
      if (method === "cash" && !req.session) {
        return reply.code(401).send({
          error: "login_required",
          message: "Cash is taken at the counter.",
        });
      }
      const payment = await createPayment({
        ...paymentInput,
        shopId: parsed.data.shopId ?? getActiveShop()?.id ?? null,
        method: method === "cash" ? "cash" : "upi",
      });
      return reply.code(201).send({ payment: req.session ? payment : toPublicPayment(payment) });
    } catch (err) {
      if (phonePass) releasePhonePass(phonePass);
      if (err instanceof PaymentInProgressError) {
        return reply.code(409).send({
          error: err.code,
          message: "Another payment is in progress. Confirm to start this one anyway.",
          existing: req.session ? err.existing : [],
          requireConfirmDuplicate: true,
        });
      }
      if (err instanceof SameAmountInProgressError) {
        return reply.code(409).send({
          error: err.code,
          message: "A payment with this amount is already in progress. Confirm to start another.",
          existing: req.session ? err.existing : [],
          requireConfirmDuplicate: true,
        });
      }
      if (err instanceof IdempotencyMismatchError) {
        return reply.code(409).send({ error: "idempotency_mismatch", message: err.message });
      }
      if (err instanceof UpiIdMissingError) {
        return reply.code(409).send({
          error: "upi_id_missing",
          message: req.session ? err.message : "This shop is not ready to take payments yet.",
        });
      }
      const message = err instanceof Error ? err.message : String(err);
      return reply.code(400).send({ error: "create_failed", message });
    }
  });

  app.get("/api/payments", async (req, reply) => {
    const q = z
      .object({
        status: z
          .enum(["INITIATED", "ACTIVE", "PROCESSING", "SUCCESS", "FAILED", "EXPIRED", "CANCELLED"])
          .optional(),
        limit: z.coerce.number().int().min(1).max(500).optional(),
      })
      .safeParse(req.query);
    if (!q.success) {
      return reply.code(400).send({ error: "invalid_query", details: q.error.flatten() });
    }
    return { payments: listPayments(q.data) };
  });

  app.get("/api/payments/pending", async () => {
    return { payments: listPendingConfirms() };
  });

  app.get("/api/payments/pending/assist", async () => {
    return getPendingWithAssists();
  });

  app.post("/api/payments/observed-credits", async (req, reply) => {
    const parsed = z
      .object({
        amountPaise: z.number().int().positive().max(MAX_PAISE),
        observedAt: z.string().optional(),
        utr: z.string().max(64).nullable().optional(),
        source: z.string().max(64).nullable().optional(),
        note: z.string().max(256).nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    try {
      const credit = await recordObservedCredit(parsed.data);
      return reply.code(201).send({ credit, assist: getPendingWithAssists() });
    } catch (err) {
      if (!(err instanceof CreditError)) throw err;
      return reply.code(409).send({ error: "credit_rejected", message: err.message });
    }
  });

  app.get("/api/payments/:id", PUBLIC, async (req, reply) => {
    const { id } = req.params as { id: string };
    const payment = getPayment(id);
    if (!payment) return reply.code(404).send({ error: "not_found", message: "Payment not found" });
    return { payment: req.session ? payment : toPublicPayment(payment) };
  });

  app.post("/api/payments/:id/pay-in-person", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z
      .object({
        method: z.enum(["cash", "card_counter", "upi"]),
        tenderedPaise: z.number().int().nonnegative().optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body", details: body.error.flatten() });
    try {
      return { payment: await settleInPerson(id, body.data.method, body.data.tenderedPaise) };
    } catch (err) {
      return actionFailed(reply, "confirm_failed", err);
    }
  });

  app.post("/api/payments/:id/confirm", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z
      .object({ creditId: z.string().max(64).optional(), late: z.boolean().optional() })
      .safeParse(req.body ?? {});
    if (!body.success) {
      return reply.code(400).send({ error: "invalid_body", details: body.error.flatten() });
    }
    try {
      return { payment: await merchantConfirm(id, body.data) };
    } catch (err) {
      return actionFailed(reply, "confirm_failed", err);
    }
  });

  app.post("/api/payments/:id/reject", async (req, reply) => {
    const { id } = req.params as { id: string };
    const reason = z.string().max(256).optional().catch(undefined).parse(
      (req.body as { reason?: unknown } | undefined)?.reason
    );
    try {
      const payment = await merchantReject(id, reason);
      return { payment };
    } catch (err) {
      return actionFailed(reply, "reject_failed", err);
    }
  });

  app.post("/api/payments/:id/cancel", async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const payment = await cancelPayment(id);
      return { payment };
    } catch (err) {
      return actionFailed(reply, "cancel_failed", err);
    }
  });
}
