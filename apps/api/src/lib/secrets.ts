import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";

const ALGO = "aes-256-gcm";
const PREFIX = "v1";
const MERCHANT_SALT = "nxpayment-merchant-secrets-v1";
const LEGACY_SALT = createHash("sha256").update("nxpayment-storage-v1").digest();

/** Keys earlier builds fell back to when nothing was configured. Only ever used to read. */
const OLD_DEFAULT_KEYS = ["dev-secrets-key", "dev-admin-token"];

const derived = new Map<string, Buffer>();

function derive(material: string, salt: string | Buffer): Buffer {
  const id = createHash("sha256").update(material).update("\0").update(salt).digest("hex");
  let key = derived.get(id);
  if (!key) {
    key = scryptSync(material, salt, 32);
    derived.set(id, key);
  }
  return key;
}

/**
 * SECRETS_KEY when set, otherwise a random key kept beside the database.
 * The file means an install with no configuration never encrypts with a key
 * that is printed in this public repository.
 */
function currentKeyMaterial(): string {
  if (config.secretsKey) return config.secretsKey;
  const file = `${config.dbPath}.key`;
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try {
      fs.writeFileSync(file, randomBytes(32).toString("base64url"), { mode: 0o600, flag: "wx" });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    }
  }
  const material = fs.readFileSync(file, "utf8").trim();
  if (material.length < 32) throw new Error(`Secrets key file is damaged: ${file}`);
  return material;
}

function open(key: Buffer, iv: Buffer, tag: Buffer, data: Buffer): string {
  const decipher = createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

/** Encrypt a UTF-8 string for storage. Returns `v1:iv:tag:ciphertext` (base64url). */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, derive(currentKeyMaterial(), MERCHANT_SALT), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [PREFIX, ...[iv, cipher.getAuthTag(), enc].map((b) => b.toString("base64url"))].join(":");
}

/** Reads the current format and the `iv:tag:ciphertext` hex format used by older storage settings. */
export function decryptSecret(packed: string): string {
  const parts = packed.split(":");
  const isCurrent = parts.length === 4 && parts[0] === PREFIX;
  const [iv, tag, data] = (isCurrent ? parts.slice(1) : parts).map((p) =>
    Buffer.from(p, isCurrent ? "base64url" : "hex")
  );
  if (iv?.length !== 12 || tag?.length !== 16 || !data) throw new Error("invalid_secret_blob");

  const salt = isCurrent ? MERCHANT_SALT : LEGACY_SALT;
  const materials = new Set([
    ...(isCurrent ? [currentKeyMaterial()] : []),
    ...(config.legacyAdminToken ? [config.legacyAdminToken] : []),
    ...(config.secretsKey ? [config.secretsKey] : []),
    ...OLD_DEFAULT_KEYS,
  ]);
  for (const material of materials) {
    try {
      return open(derive(material, salt), iv, tag, data);
    } catch {
      /* wrong key — try the next one */
    }
  }
  throw new Error("secret_key_mismatch");
}

export function tryDecryptSecret(packed: string | null | undefined): string | null {
  if (!packed) return null;
  try {
    return decryptSecret(packed);
  } catch {
    return null;
  }
}

export function isEncryptedWithCurrentKey(packed: string): boolean {
  const parts = packed.split(":");
  if (parts.length !== 4 || parts[0] !== PREFIX) return false;
  try {
    const [iv, tag, data] = parts.slice(1).map((p) => Buffer.from(p, "base64url"));
    open(derive(currentKeyMaterial(), MERCHANT_SALT), iv!, tag!, data!);
    return true;
  } catch {
    return false;
  }
}

/** Hash for short codes, which a plain hash would not protect if the database leaked. */
export function keyedHash(value: string): string {
  return createHmac("sha256", derive(currentKeyMaterial(), MERCHANT_SALT)).update(value).digest("hex");
}

/** Last four characters, for "which one did I paste?" — nothing for short values. */
export function last4(value: string): string {
  const body = value.trim().replace(/\.apps\.googleusercontent\.com$/i, "");
  return body.length >= 8 ? body.slice(-4) : "";
}
