import { randomInt } from "node:crypto";
import type { PaymentDto } from "@nxpayment/shared";
import { getDb } from "../db/schema.js";
import { getMerchantConfig } from "./merchant.js";
import { getPayment, listPendingConfirms } from "./payments.js";
import { getActiveShop, getShop } from "./shops.js";

export type DisplayPaymentView = Pick<
  PaymentDto,
  "id" | "amountPaise" | "status" | "upiUri" | "receivingName" | "expiresAt" | "updatedAt" | "method"
>;

export interface DisplaySessionDto {
  code: string;
  shopId: string | null;
  label: string | null;
  createdAt: string;
  updatedAt: string;
  urlPath: string;
}

export interface DisplayStateDto {
  code: string;
  merchantName: string;
  brandName: string;
  shopName: string | null;
  status: "idle" | "waiting" | "paid" | "expired" | "failed";
  amountPaise: number | null;
  payment: DisplayPaymentView | null;
  updatedAt: string;
}

interface SessionRow {
  code: string;
  shop_id: string | null;
  label: string | null;
  created_at: string;
  updated_at: string;
}

const toSession = (r: SessionRow): DisplaySessionDto => ({
  code: r.code,
  shopId: r.shop_id,
  label: r.label,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  urlPath: `/display/${r.code}`,
});

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

const toView = (p: PaymentDto): DisplayPaymentView => ({
  id: p.id,
  amountPaise: p.amountPaise,
  status: p.status,
  upiUri: p.method === "cash" ? "" : p.upiUri,
  receivingName: p.receivingName,
  method: p.method,
  expiresAt: p.expiresAt,
  updatedAt: p.updatedAt,
});

export function listDisplaySessions(): DisplaySessionDto[] {
  return (
    getDb().prepare(`SELECT * FROM display_sessions ORDER BY created_at DESC`).all() as SessionRow[]
  ).map(toSession);
}

export function getDisplaySession(code: string): DisplaySessionDto | null {
  const row = getDb()
    .prepare(`SELECT * FROM display_sessions WHERE code = ?`)
    .get(code.toUpperCase()) as SessionRow | undefined;
  return row ? toSession(row) : null;
}

export function createDisplaySession(input?: {
  shopId?: string | null;
  label?: string | null;
}): DisplaySessionDto {
  const shopId = input?.shopId ?? getActiveShop()?.id ?? null;
  if (shopId && !getShop(shopId)) throw new Error("Shop not found");
  const code = makeCode();
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO display_sessions (code, shop_id, label, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(code, shopId, input?.label ?? null, now, now);
  return getDisplaySession(code)!;
}

export function deleteDisplaySession(code: string): boolean {
  return getDb().prepare("DELETE FROM display_sessions WHERE code = ?").run(code).changes > 0;
}

export function getDisplayState(code: string): DisplayStateDto | null {
  const session = getDisplaySession(code);
  if (!session) return null;
  const merchant = getMerchantConfig();
  const shop = session.shopId ? getShop(session.shopId) : getActiveShop();
  const base = {
    code: session.code,
    merchantName: merchant.displayName,
    brandName: merchant.brandName,
    shopName: shop?.name ?? null,
    updatedAt: new Date().toISOString(),
  };

  const open = listPendingConfirms(session.shopId)[0];
  if (open) {
    return { ...base, status: "waiting", amountPaise: open.amountPaise, payment: toView(open) };
  }

  const recentRow = getDb()
    .prepare(
      `SELECT id FROM payments
       WHERE status IN ('SUCCESS','FAILED','EXPIRED') AND updated_at >= ?
         AND (? IS NULL OR shop_id = ? OR shop_id IS NULL)
       ORDER BY updated_at DESC LIMIT 1`
    )
    .get(new Date(Date.now() - 60_000).toISOString(), session.shopId, session.shopId) as
    | { id: string }
    | undefined;
  const recent = recentRow ? getPayment(recentRow.id) : null;
  const status =
    recent?.status === "SUCCESS"
      ? "paid"
      : recent?.status === "EXPIRED"
        ? "expired"
        : recent?.status === "FAILED"
          ? "failed"
          : "idle";
  return {
    ...base,
    status,
    amountPaise: recent?.amountPaise ?? null,
    payment: recent ? toView(recent) : null,
  };
}
