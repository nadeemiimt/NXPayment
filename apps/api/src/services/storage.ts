import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { config } from "../config.js";
import { getDb } from "../db/schema.js";
import { istDate } from "../lib/ist.js";

/** Older installs may hold "hybrid" or "online_primary"; both ran the same file backup. */
export type StorageMode = "local_only" | "local_replica";

const DAILY_COPIES = 7;

export interface StorageSettingsDto {
  mode: StorageMode;
  secondaryPath: string | null;
  primaryPath: string;
  primarySizeBytes: number | null;
  secondarySizeBytes: number | null;
  /** Older copies kept beside the backup, newest first. */
  dailyCopies: string[];
  lastBackupAt: string | null;
  lastBackupError: string | null;
  backupIntervalMs: number;
  updatedAt: string;
}

interface StorageRow {
  mode: string;
  secondary_path: string | null;
  last_backup_at: string | null;
  last_backup_error: string | null;
  updated_at: string;
}

const row = () =>
  getDb().prepare("SELECT * FROM storage_settings WHERE id = 1").get() as StorageRow;

function sizeOf(p: string): number | null {
  try {
    return fs.statSync(p).size;
  } catch {
    return null;
  }
}

function dailyParts(dest: string) {
  const ext = path.extname(dest);
  return { dir: path.dirname(dest), stem: path.basename(dest, ext), ext };
}

function dailyCopies(dest: string): string[] {
  const { dir, stem, ext } = dailyParts(dest);
  const isDaily = (f: string) =>
    f.startsWith(`${stem}-`) && /^\d{4}-\d{2}-\d{2}$/.test(f.slice(stem.length + 1, f.length - ext.length)) && f.endsWith(ext);
  try {
    return fs.readdirSync(dir).filter(isDaily).sort().reverse().map((f) => path.join(dir, f));
  } catch {
    return [];
  }
}

export function getStorageSettings(): StorageSettingsDto {
  const r = row();
  const dest = r.secondary_path ? path.resolve(r.secondary_path) : null;
  return {
    mode: r.mode === "local_only" ? "local_only" : "local_replica",
    secondaryPath: r.secondary_path,
    primaryPath: path.resolve(config.dbPath),
    // Recent sales sit in the -wal file until SQLite folds them in.
    primarySizeBytes: (sizeOf(config.dbPath) ?? 0) + (sizeOf(`${config.dbPath}-wal`) ?? 0),
    secondarySizeBytes: dest ? sizeOf(dest) : null,
    dailyCopies: dest ? dailyCopies(dest) : [],
    lastBackupAt: r.last_backup_at,
    lastBackupError: r.last_backup_error,
    backupIntervalMs: config.storageBackupIntervalMs,
    updatedAt: r.updated_at,
  };
}

function isSqliteFile(p: string): boolean {
  const fd = fs.openSync(p, "r");
  try {
    const head = Buffer.alloc(16);
    fs.readSync(fd, head, 0, 16, 0);
    return head.toString("latin1").startsWith("SQLite format 3");
  } finally {
    fs.closeSync(fd);
  }
}

/** Follow links in the folder part, so a linked folder cannot hide the live file. */
function realTarget(p: string): string {
  const full = path.resolve(p);
  try {
    return fs.realpathSync(full);
  } catch {
    try {
      return path.join(fs.realpathSync(path.dirname(full)), path.basename(full));
    } catch {
      return full;
    }
  }
}

/** Refuse a backup path that would destroy the shop's data or somebody else's file. */
export function assertSafeBackupPath(input: string): string {
  const dest = path.resolve(input);
  if (!/\.(sqlite|sqlite3|db)$/i.test(dest)) {
    throw new Error("The backup file name must end in .sqlite");
  }
  const live = realTarget(config.dbPath);
  if (realTarget(dest).toLowerCase() === live.toLowerCase()) {
    throw new Error("That is the live database. Choose another folder, best on another disk.");
  }
  if (fs.existsSync(dest)) {
    const [a, b] = [fs.statSync(dest), fs.statSync(config.dbPath)];
    if (a.ino === b.ino && a.dev === b.dev && a.ino !== 0) {
      throw new Error("That is the live database. Choose another folder, best on another disk.");
    }
    if (!a.isFile() || (a.size > 0 && !isSqliteFile(dest))) {
      throw new Error("That file already exists and is not a backup. Choose another name.");
    }
  }
  return dest;
}

export function updateStorageSettings(input: {
  mode?: StorageMode;
  secondaryPath?: string | null;
}): StorageSettingsDto {
  const current = getStorageSettings();
  const secondaryPath =
    input.secondaryPath === undefined ? current.secondaryPath : input.secondaryPath;
  const mode = input.mode ?? current.mode;
  if (secondaryPath) assertSafeBackupPath(secondaryPath);
  if (mode === "local_replica" && !secondaryPath) {
    throw new Error("Choose where to save the backup first.");
  }
  getDb()
    .prepare(
      `UPDATE storage_settings SET mode = ?, secondary_path = ?, last_backup_error = NULL, updated_at = ? WHERE id = 1`
    )
    .run(mode, secondaryPath, new Date().toISOString());
  return getStorageSettings();
}

function removeSidecars(file: string) {
  for (const suffix of ["-wal", "-shm", "-journal"]) fs.rmSync(file + suffix, { force: true });
}

/** Throws unless the file opens, passes SQLite's own check and holds NXPayment data. */
export function assertGoodCopy(file: string): number {
  const copy = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const check = copy.pragma("integrity_check", { simple: true });
    if (check !== "ok") throw new Error(`The copy is damaged: ${String(check)}`);
    return (copy.prepare("SELECT COUNT(*) AS c FROM payments").get() as { c: number }).c;
  } finally {
    copy.close();
  }
}

let running: Promise<BackupResult> | null = null;

export interface BackupResult {
  ok: boolean;
  copiedTo: string | null;
  error: string | null;
  bytes: number | null;
}

/** Copy the live database, check the copy, then swap it in. Never throws. */
export function runSecondaryBackup(): Promise<BackupResult> {
  running ??= backup().finally(() => {
    running = null;
  });
  return running;
}

async function backup(): Promise<BackupResult> {
  const target = row().secondary_path;
  if (!target) {
    return { ok: false, copiedTo: null, error: "Choose where to save the backup first.", bytes: null };
  }
  const tmp = `${path.resolve(target)}.part-${process.pid}`;
  try {
    const dest = assertSafeBackupPath(target);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    // SQLite's own backup includes writes still in the -wal file, so one file is enough to restore.
    await getDb().backup(tmp);
    assertGoodCopy(tmp);
    removeSidecars(tmp);
    fs.renameSync(tmp, dest);
    removeSidecars(dest);

    const { dir, stem, ext } = dailyParts(dest);
    const daily = path.join(dir, `${stem}-${istDate()}${ext}`);
    fs.copyFileSync(dest, `${daily}.part`);
    fs.renameSync(`${daily}.part`, daily);
    for (const old of dailyCopies(dest).slice(DAILY_COPIES)) fs.rmSync(old, { force: true });

    getDb()
      .prepare("UPDATE storage_settings SET last_backup_at = ?, last_backup_error = NULL WHERE id = 1")
      .run(new Date().toISOString());
    return { ok: true, copiedTo: dest, error: null, bytes: sizeOf(dest) };
  } catch (err) {
    try {
      fs.rmSync(tmp, { force: true });
      removeSidecars(tmp);
    } catch {
      // The disk may be gone; the original error is the one worth reporting.
    }
    const message = err instanceof Error ? err.message : String(err);
    getDb().prepare("UPDATE storage_settings SET last_backup_error = ? WHERE id = 1").run(message);
    return { ok: false, copiedTo: null, error: message, bytes: null };
  }
}

export function shouldRunPeriodicBackup(): boolean {
  const s = getStorageSettings();
  return s.mode === "local_replica" && !!s.secondaryPath;
}
