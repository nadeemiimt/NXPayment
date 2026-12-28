import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { nanoid } from "nanoid";
import { getDb } from "../db/schema.js";

export type Role = "owner" | "cashier";

export interface Session {
  id: string;
  role: Role;
  label: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  /** Set when this login has posted a bank SMS. */
  smsLastSeenAt: string | null;
}

export class AuthError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export const OWNER_MIN_LENGTH = 8;
export const CASHIER_MIN_LENGTH = 6;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const PAIR_MS = 10 * 60 * 1000;
const TOUCH_MS = 60 * 1000;

function hashSecret(secret: string): string {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(secret, salt, 32).toString("hex")}`;
}

function matchesSecret(secret: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  return timingSafeEqual(scryptSync(secret, Buffer.from(salt, "hex"), 32), expected);
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function credential(role: Role): string | null {
  const row = getDb()
    .prepare("SELECT secret_hash FROM auth_credentials WHERE role = ?")
    .get(role) as { secret_hash: string } | undefined;
  return row?.secret_hash ?? null;
}

export const isClaimed = () => credential("owner") !== null;
export const hasCashierPin = () => credential("cashier") !== null;

function requireLength(secret: string, min: number, what: string) {
  if (secret.length < min || secret.length > 200) {
    throw new AuthError("weak_secret", `${what} must be at least ${min} characters`);
  }
}

/** Set the first owner password. The caller decides who may do this (see `canClaim`). */
export function claimOwner(password: string): void {
  requireLength(password, OWNER_MIN_LENGTH, "Password");
  const now = new Date().toISOString();
  const res = getDb()
    .prepare(
      `INSERT INTO auth_credentials (role, secret_hash, updated_at) VALUES ('owner', ?, ?)
       ON CONFLICT(role) DO NOTHING`
    )
    .run(hashSecret(password), now);
  if (res.changes === 0) {
    throw new AuthError("already_claimed", "An owner password is already set. Log in instead.", 409);
  }
}

export function changeOwnerPassword(current: string, next: string, keepSessionId: string): void {
  const stored = credential("owner");
  if (!stored || !matchesSecret(current, stored)) {
    throw new AuthError("wrong_password", "Current password is not right", 403);
  }
  requireLength(next, OWNER_MIN_LENGTH, "Password");
  const cashier = credential("cashier");
  if (cashier && matchesSecret(next, cashier)) {
    throw new AuthError("same_secret", "Choose something different from the cashier PIN");
  }
  getDb()
    .prepare("UPDATE auth_credentials SET secret_hash = ?, updated_at = ? WHERE role = 'owner'")
    .run(hashSecret(next), new Date().toISOString());
  getDb().prepare("DELETE FROM auth_sessions WHERE role = 'owner' AND id <> ?").run(keepSessionId);
}

/** Set or remove the cashier PIN. Either way every cashier device must log in again. */
export function setCashierPin(pin: string | null): void {
  if (pin !== null) {
    requireLength(pin, CASHIER_MIN_LENGTH, "Cashier PIN");
    const owner = credential("owner");
    if (owner && matchesSecret(pin, owner)) {
      throw new AuthError("same_secret", "Choose something different from the owner password");
    }
  }
  const db = getDb();
  db.transaction(() => {
    db.prepare("DELETE FROM auth_credentials WHERE role = 'cashier'").run();
    if (pin !== null) {
      db.prepare(
        "INSERT INTO auth_credentials (role, secret_hash, updated_at) VALUES ('cashier', ?, ?)"
      ).run(hashSecret(pin), new Date().toISOString());
    }
    db.prepare("DELETE FROM auth_sessions WHERE role = 'cashier'").run();
  })();
}

/** One field for everyone: the secret itself decides the role. */
export function roleForSecret(secret: string): Role | null {
  for (const role of ["owner", "cashier"] as const) {
    const stored = credential(role);
    if (stored && matchesSecret(secret, stored)) return role;
  }
  return null;
}

interface SessionRow {
  id: string;
  token_hash: string;
  role: Role;
  label: string;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  sms_last_seen_at: string | null;
}

const toSession = (r: SessionRow): Session => ({
  id: r.id,
  role: r.role,
  label: r.label,
  createdAt: r.created_at,
  lastSeenAt: r.last_seen_at,
  expiresAt: r.expires_at,
  smsLastSeenAt: r.sms_last_seen_at ?? null,
});

export function markReadingSms(sessionId: string): void {
  getDb()
    .prepare(`UPDATE auth_sessions SET sms_last_seen_at = ? WHERE id = ?`)
    .run(new Date().toISOString(), sessionId);
}

export function createSession(role: Role, label: string): { token: string; session: Session } {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const row: SessionRow = {
    id: `dev_${nanoid(10)}`,
    token_hash: hashToken(token),
    role,
    label: label.slice(0, 64) || "Device",
    created_at: iso,
    last_seen_at: iso,
    expires_at: new Date(now + SESSION_MS).toISOString(),
    sms_last_seen_at: null,
  };
  const db = getDb();
  db.prepare("DELETE FROM auth_sessions WHERE expires_at <= ?").run(iso);
  db.prepare(
    `INSERT INTO auth_sessions (id, token_hash, role, label, created_at, last_seen_at, expires_at, sms_last_seen_at)
     VALUES (@id, @token_hash, @role, @label, @created_at, @last_seen_at, @expires_at, @sms_last_seen_at)`
  ).run(row);
  return { token, session: toSession(row) };
}

export function resolveSession(token: string | null): Session | null {
  if (!token) return null;
  const row = getDb()
    .prepare("SELECT * FROM auth_sessions WHERE token_hash = ?")
    .get(hashToken(token)) as SessionRow | undefined;
  const now = Date.now();
  if (!row || Date.parse(row.expires_at) <= now) return null;
  if (now - Date.parse(row.last_seen_at) > TOUCH_MS) {
    getDb()
      .prepare("UPDATE auth_sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?")
      .run(new Date(now).toISOString(), new Date(now + SESSION_MS).toISOString(), row.id);
  }
  return toSession(row);
}

export function listSessions(): Session[] {
  const rows = getDb()
    .prepare("SELECT * FROM auth_sessions WHERE expires_at > ? ORDER BY last_seen_at DESC")
    .all(new Date().toISOString()) as SessionRow[];
  return rows.map(toSession);
}

export function revokeSession(id: string): boolean {
  return getDb().prepare("DELETE FROM auth_sessions WHERE id = ?").run(id).changes > 0;
}

/** One-time links shown as a QR code. Kept in memory: they last ten minutes. */
const pairCodes = new Map<string, { role: Role; expiresAt: number }>();

export function createPairCode(role: Role): { code: string; expiresAt: string } {
  const now = Date.now();
  for (const [k, v] of pairCodes) if (v.expiresAt <= now) pairCodes.delete(k);
  const code = randomBytes(18).toString("base64url");
  pairCodes.set(hashToken(code), { role, expiresAt: now + PAIR_MS });
  return { code, expiresAt: new Date(now + PAIR_MS).toISOString() };
}

export function takePairCode(code: string): Role | null {
  const key = hashToken(code);
  const found = pairCodes.get(key);
  pairCodes.delete(key);
  return found && found.expiresAt > Date.now() ? found.role : null;
}

/** Forgotten password: run on the shop computer. Sales data is not touched. */
export function resetLogin(): void {
  const db = getDb();
  db.transaction(() => {
    db.prepare("DELETE FROM auth_credentials").run();
    db.prepare("DELETE FROM auth_sessions").run();
  })();
}
