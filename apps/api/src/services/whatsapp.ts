import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { nanoid } from "nanoid";
import QRCode from "qrcode";
import { formatInr } from "@nxpayment/shared";
import { config } from "../config.js";
import { getDb } from "../db/schema.js";
import { keyedHash } from "../lib/secrets.js";
import { getPayment } from "./payments.js";
import { deleteSecret, getSecret, secretStatus, setSecret } from "./secret-store.js";

const CODE_TTL_MS = 10 * 60 * 1000;
const PASS_TTL_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_PHONE = 3;
const MAX_CODES_PER_HOUR = 200;
const META_TIMEOUT_MS = 10_000;

/** An error whose message is safe and useful to show as it is. */
export class WhatsAppError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400
  ) {
    super(message);
    this.name = "WhatsAppError";
  }
}

export function whatsappConfigured(): boolean {
  return !!getSecret("WHATSAPP_TOKEN") && !!getSecret("WHATSAPP_PHONE_ID");
}

export function getWhatsAppStatus() {
  return {
    connected: whatsappConfigured(),
    tokenLast4: secretStatus("WHATSAPP_TOKEN").last4,
    templateName: getSecret("WHATSAPP_TEMPLATE_NAME") ?? "nxpayment_otp",
    templateLang: getSecret("WHATSAPP_TEMPLATE_LANG") ?? "en",
  };
}

export function normalizePhone(input: string): string {
  const digits = input.replace(/[^\d+]/g, "").replace(/^00/, "+");
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^\+[1-9]\d{7,14}$/.test(digits)) return digits;
  throw new WhatsAppError("Enter a 10-digit mobile number, or start with + and the country code.");
}

async function callMeta(
  path: string,
  init: { method?: string; body?: string | FormData; token?: string } = {}
): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(`${config.metaGraphUrl}/${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${init.token ?? getSecret("WHATSAPP_TOKEN")}`,
        ...(typeof init.body === "string" ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body,
      signal: AbortSignal.timeout(META_TIMEOUT_MS),
    });
  } catch {
    throw new WhatsAppError("WhatsApp did not respond. Try again.", 502);
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message = (data.error as { message?: string } | undefined)?.message;
    throw new WhatsAppError(`WhatsApp refused the request: ${message ?? `HTTP ${res.status}`}`, 502);
  }
  return data;
}

/** Checks the credentials with Meta before saving them. */
export async function connectWhatsApp(input: {
  token?: string;
  phoneId?: string;
  templateName?: string;
  templateLang?: string;
}): Promise<void> {
  const token = input.token?.trim() || getSecret("WHATSAPP_TOKEN");
  const phoneId = input.phoneId?.trim() || getSecret("WHATSAPP_PHONE_ID");
  if (!token || !phoneId) throw new WhatsAppError("Enter both the access token and the phone number ID.");
  if (!/^\d{5,32}$/.test(phoneId)) throw new WhatsAppError("The phone number ID is digits only.");

  await callMeta(`${phoneId}?fields=id`, { token });
  setSecret("WHATSAPP_TOKEN", token);
  setSecret("WHATSAPP_PHONE_ID", phoneId);
  if (input.templateName) setSecret("WHATSAPP_TEMPLATE_NAME", input.templateName);
  if (input.templateLang) setSecret("WHATSAPP_TEMPLATE_LANG", input.templateLang);
}

export function disconnectWhatsApp(): void {
  deleteSecret("WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID");
}

function sendMessage(to: string, message: Record<string, unknown>) {
  return callMeta(`${getSecret("WHATSAPP_PHONE_ID")}/messages`, {
    method: "POST",
    body: JSON.stringify({ messaging_product: "whatsapp", to: to.slice(1), ...message }),
  });
}

/* ---------- Phone check before checkout ---------- */

function countCodes(sinceMs: number, phone?: string): number {
  const since = new Date(Date.now() - sinceMs).toISOString();
  const sql = `SELECT COUNT(*) AS c FROM whatsapp_otp_challenges WHERE created_at >= ?`;
  const row = phone
    ? getDb().prepare(`${sql} AND phone_e164 = ?`).get(since, phone)
    : getDb().prepare(sql).get(since);
  return (row as { c: number }).c;
}

export async function sendPhoneCode(phoneInput: string): Promise<{ challengeId: string }> {
  const phone = normalizePhone(phoneInput);
  if (!whatsappConfigured()) throw new WhatsAppError("WhatsApp is not connected.", 409);
  if (countCodes(CODE_TTL_MS, phone) >= MAX_CODES_PER_PHONE || countCodes(3_600_000) >= MAX_CODES_PER_HOUR) {
    throw new WhatsAppError("Too many codes were sent. Wait a few minutes and try again.", 429);
  }

  const id = nanoid(24);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const now = Date.now();
  getDb()
    .prepare(
      `INSERT INTO whatsapp_otp_challenges (id, phone_e164, code_hash, purpose, expires_at, created_at)
       VALUES (?, ?, ?, 'checkout', ?, ?)`
    )
    .run(id, phone, keyedHash(`${id}:${code}`), new Date(now + CODE_TTL_MS).toISOString(), new Date(now).toISOString());

  const { templateName, templateLang } = getWhatsAppStatus();
  await sendMessage(phone, {
    type: "template",
    template: {
      name: templateName,
      language: { code: templateLang },
      components: [
        { type: "body", parameters: [{ type: "text", text: code }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
      ],
    },
  });
  return { challengeId: id };
}

/** Returns a pass that lets this browser create one payment. */
export function verifyPhoneCode(challengeId: string, code: string): { phonePass: string } {
  const wrong = () => new WhatsAppError("That code is wrong or has expired.");
  // Counting the attempt in the same statement as the limit keeps parallel guesses from slipping past it.
  const attempt = getDb()
    .prepare(
      `UPDATE whatsapp_otp_challenges SET attempts = attempts + 1
       WHERE id = ? AND verified_at IS NULL AND attempts < ? AND expires_at > ?`
    )
    .run(challengeId, MAX_ATTEMPTS, new Date().toISOString());
  if (attempt.changes === 0) throw wrong();

  const { code_hash } = getDb()
    .prepare(`SELECT code_hash FROM whatsapp_otp_challenges WHERE id = ?`)
    .get(challengeId) as { code_hash: string };
  const given = Buffer.from(keyedHash(`${challengeId}:${code.trim()}`));
  const expected = Buffer.from(code_hash);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw wrong();

  const phonePass = randomBytes(24).toString("base64url");
  getDb()
    .prepare(`UPDATE whatsapp_otp_challenges SET verified_at = ?, pass_hash = ? WHERE id = ?`)
    .run(new Date().toISOString(), keyedHash(phonePass), challengeId);
  return { phonePass };
}

export function usePhonePass(phonePass: string): boolean {
  const now = Date.now();
  return (
    getDb()
      .prepare(
        `UPDATE whatsapp_otp_challenges SET used_at = ?
         WHERE pass_hash = ? AND used_at IS NULL AND verified_at > ?`
      )
      .run(new Date(now).toISOString(), keyedHash(phonePass), new Date(now - PASS_TTL_MS).toISOString())
      .changes === 1
  );
}

/** Gives the pass back when no payment was created, for example on a same-amount warning. */
export function releasePhonePass(phonePass: string): void {
  getDb()
    .prepare(`UPDATE whatsapp_otp_challenges SET used_at = NULL WHERE pass_hash = ?`)
    .run(keyedHash(phonePass));
}

/* ---------- Payment request to a customer ---------- */

export interface PaymentInvite {
  sent: boolean;
  /** Opens WhatsApp with the message ready, so it also works without a Meta account. */
  shareUrl: string;
}

export async function invitePayment(paymentId: string, phoneInput: string): Promise<PaymentInvite> {
  const phone = normalizePhone(phoneInput);
  const payment = getPayment(paymentId);
  if (!payment) throw new WhatsAppError("Payment not found.", 404);
  if (payment.method !== "upi" || (payment.status !== "ACTIVE" && payment.status !== "PROCESSING")) {
    throw new WhatsAppError("This payment is no longer open.", 409);
  }

  const publicSite = !/^https?:\/\/(localhost|127\.|\[::1\])/.test(config.webUrl);
  const text = [
    `Pay ${formatInr(payment.amountPaise)} to ${payment.receivingName}`,
    `UPI ID: ${payment.receivingVpa}`,
    publicSite ? `Pay here: ${config.webUrl}/checkout/${payment.id}` : payment.upiUri,
  ].join("\n");
  const shareUrl = `https://wa.me/${phone.slice(1)}?text=${encodeURIComponent(text)}`;
  if (!whatsappConfigured()) return { sent: false, shareUrl };

  const png = await QRCode.toBuffer(payment.upiUri, { width: 512, margin: 2 });
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", "image/png");
  form.append("file", new Blob([new Uint8Array(png)], { type: "image/png" }), "upi-qr.png");
  const media = await callMeta(`${getSecret("WHATSAPP_PHONE_ID")}/media`, { method: "POST", body: form });
  await sendMessage(phone, { type: "image", image: { id: media.id, caption: text } });
  return { sent: true, shareUrl };
}
