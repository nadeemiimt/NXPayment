import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { isPhoneCheckRequired } from "../services/auto-confirm-settings.js";
import { confirmPayment, getPendingWithAssists, recordCredit } from "../services/credits.js";
import {
  SameAmountInProgressError,
  cancelPayment,
  createPayment,
  getPayment,
  getTally,
  listPayments,
  listPendingConfirms,
  merchantReject,
  reconciliationStub,
} from "../services/payments.js";
import { getActiveShop } from "../services/shops.js";
import { sideEffectBreaker } from "../services/webhooks.js";
import { releasePhonePass, usePhonePass } from "../services/whatsapp.js";

const createSchema = z.object({
  amountPaise: z.number().int().positive(),
  merchantOrderId: z.string().min(1).max(128).optional(),
  note: z.string().max(256).optional(),
  idempotencyKey: z.string().min(8).max(128).optional(),
  confirmDuplicate: z.boolean().optional(),
  shopId: z.string().min(1).optional(),
  phonePass: z.string().max(128).optional(),
});

export async function paymentRoutes(app: FastifyInstance) {
  app.post("/api/payments", async (req, reply) => {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    const { phonePass, ...input } = parsed.data;
    const needsPass = isPhoneCheckRequired();
    if (needsPass && !(phonePass && usePhonePass(phonePass))) {
      return reply.code(403).send({
        error: "phone_check_required",
        message: "Verify your WhatsApp number to continue.",
      });
    }
    try {
      const payment = await createPayment({
        ...input,
        shopId: input.shopId ?? getActiveShop()?.id ?? null,
      });
      return reply.code(201).send({ payment });
    } catch (err) {
      if (needsPass) releasePhonePass(phonePass!);
      if (err instanceof SameAmountInProgressError) {
        return reply.code(409).send({
          error: err.code,
          message: err.message,
          existing: err.existing,
          requireConfirmDuplicate: true,
        });
      }
      const message = err instanceof Error ? err.message : String(err);
      return reply.code(400).send({ error: "create_failed", message });
    }
  });

  app.get("/api/payments", async (req) => {
    const q = req.query as { status?: string; limit?: string };
    const payments = listPayments({
      status: q.status as never,
      limit: q.limit ? Number(q.limit) : 50,
    });
    return { payments };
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
        amountPaise: z.number().int().positive(),
        observedAt: z.string().datetime({ offset: true }).optional(),
        utr: z.string().max(64).nullable().optional(),
        note: z.string().max(256).nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_body", details: parsed.error.flatten() });
    }
    const { credit } = await recordCredit({ ...parsed.data, source: "manual", trusted: false });
    return reply.code(201).send({ credit, assist: getPendingWithAssists() });
  });

  app.get("/api/payments/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const payment = getPayment(id);
    if (!payment) return reply.code(404).send({ error: "not_found" });
    return { payment };
  });

  app.post("/api/payments/:id/confirm", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { creditId?: string };
    try {
      const payment = await confirmPayment(id, body.creditId);
      return { payment, circuit: sideEffectBreaker.getStatus() };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return reply.code(400).send({ error: "confirm_failed", message });
    }
  });

  app.post("/api/payments/:id/reject", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { reason?: string };
    try {
      const payment = await merchantReject(id, body.reason);
      return { payment };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return reply.code(400).send({ error: "reject_failed", message });
    }
  });

  app.post("/api/payments/:id/cancel", async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const payment = await cancelPayment(id);
      return { payment };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return reply.code(400).send({ error: "cancel_failed", message });
    }
  });

  app.get("/api/reports/tally", async (req) => {
    const q = req.query as { from?: string; to?: string; shopId?: string };
    const to = q.to ?? new Date().toISOString();
    const from =
      q.from ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const shopId =
      q.shopId === "all" ? null : (q.shopId ?? getActiveShop()?.id ?? null);
    return { tally: getTally(from, to, shopId) };
  });

  app.post("/api/reports/reconciliation", async () => {
    return reconciliationStub();
  });

  app.get("/api/system/circuit", async () => {
    return { circuit: sideEffectBreaker.getStatus() };
  });
}
