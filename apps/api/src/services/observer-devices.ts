import { createHash, randomBytes } from "node:crypto";
import { nanoid } from "nanoid";
import { getDb } from "../db/schema.js";

export interface ObserverDevice {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string | null;
}

const hashKey = (raw: string) => createHash("sha256").update(raw, "utf8").digest("hex");

const PUBLIC_COLUMNS = `id, name, created_at AS createdAt, last_seen_at AS lastSeenAt`;

export function listObserverDevices(): ObserverDevice[] {
  return getDb()
    .prepare(`SELECT ${PUBLIC_COLUMNS} FROM observer_devices WHERE revoked_at IS NULL ORDER BY created_at DESC`)
    .all() as ObserverDevice[];
}

/** The key is returned once and only its hash is stored. */
export function pairObserverDevice(name: string): { device: ObserverDevice; deviceKey: string } {
  const id = nanoid(12);
  const deviceKey = `nxp_phone_${randomBytes(24).toString("base64url")}`;
  getDb()
    .prepare(`INSERT INTO observer_devices (id, name, key_hash, created_at) VALUES (?, ?, ?, ?)`)
    .run(id, name, hashKey(deviceKey), new Date().toISOString());
  const device = listObserverDevices().find((d) => d.id === id)!;
  return { device, deviceKey };
}

export function revokeObserverDevice(id: string): boolean {
  return (
    getDb()
      .prepare(`UPDATE observer_devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`)
      .run(new Date().toISOString(), id).changes > 0
  );
}

export function authenticateObserverDevice(authorization: string | undefined): ObserverDevice | null {
  const raw = /^Bearer\s+(\S+)$/i.exec(authorization ?? "")?.[1];
  if (!raw) return null;
  const device = getDb()
    .prepare(`SELECT ${PUBLIC_COLUMNS} FROM observer_devices WHERE key_hash = ? AND revoked_at IS NULL`)
    .get(hashKey(raw)) as ObserverDevice | undefined;
  if (!device) return null;
  getDb()
    .prepare(`UPDATE observer_devices SET last_seen_at = ? WHERE id = ?`)
    .run(new Date().toISOString(), device.id);
  return device;
}
