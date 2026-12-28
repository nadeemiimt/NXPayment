import { nanoid } from "nanoid";
import { getDb } from "../db/schema.js";

export type AlertKind =
  | "auto_confirmed"
  | "credit_review"
  | "credit_late"
  | "payment_expired"
  | "high_risk"
  | "gmail_disconnected";

export interface MerchantAlert {
  id: string;
  kind: string;
  severity: "info" | "warning" | "critical";
  title: string;
  body: string | null;
  paymentId: string | null;
  createdAt: string;
}

export function pushAlert(input: {
  kind: AlertKind;
  severity: MerchantAlert["severity"];
  title: string;
  body?: string;
  paymentId?: string;
}): void {
  getDb()
    .prepare(
      `INSERT INTO merchant_alerts (id, kind, severity, title, body, payment_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      nanoid(12),
      input.kind,
      input.severity,
      input.title,
      input.body ?? null,
      input.paymentId ?? null,
      new Date().toISOString()
    );
}

export function listAlerts(limit = 100): MerchantAlert[] {
  return getDb()
    .prepare(
      `SELECT id, kind, severity, title, body, payment_id AS paymentId, created_at AS createdAt
       FROM merchant_alerts WHERE dismissed = 0 ORDER BY created_at DESC, rowid DESC LIMIT ?`
    )
    .all(limit) as MerchantAlert[];
}

/** Alerts that need a person. Routine ones such as "auto-confirmed" are not counted. */
export function countAlertsToReview(): number {
  const row = getDb()
    .prepare(`SELECT COUNT(*) AS c FROM merchant_alerts WHERE dismissed = 0 AND severity <> 'info'`)
    .get() as { c: number };
  return row.c;
}

export function dismissAlerts(id?: string): number {
  const sql = `UPDATE merchant_alerts SET dismissed = 1, read = 1 WHERE dismissed = 0`;
  return id
    ? getDb().prepare(`${sql} AND id = ?`).run(id).changes
    : getDb().prepare(sql).run().changes;
}
