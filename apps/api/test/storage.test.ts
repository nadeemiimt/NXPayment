import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import Database from "better-sqlite3";
import { createPayment, getPayment, merchantConfirm } from "../src/services/payments.js";
import { getDb, resetDbForTests } from "../src/db/schema.js";
import { getStorageSettings, runSecondaryBackup, updateStorageSettings } from "../src/services/storage.js";
import { freshDb } from "./helpers.js";

let dir = "";
let live = "";
let backup = "";
let freePort = 0;

before(async () => {
  const s = net.createServer().listen(0, "127.0.0.1");
  await new Promise((r) => s.once("listening", r));
  freePort = (s.address() as net.AddressInfo).port;
  s.close();
});
beforeEach(() => {
  dir = freshDb().dir;
  live = path.join(dir, "shop.sqlite");
  backup = path.join(dir, "usb", "backup.sqlite");
});

const restore = (from: string) =>
  spawnSync(process.execPath, ["--import", "tsx", "src/cli/restore-backup.ts", from], {
    cwd: path.join(import.meta.dirname, ".."),
    env: { ...process.env, DB_PATH: live, API_PORT: String(freePort), INIT_CWD: dir },
    encoding: "utf8",
  });

describe("backup", () => {
  it("holds every payment in one file, and restores", async () => {
    for (let i = 1; i <= 60; i++) await merchantConfirm((await createPayment({ amountPaise: 1000 + i })).id);
    updateStorageSettings({ mode: "local_replica", secondaryPath: backup });
    assert.equal((await runSecondaryBackup()).ok, true);
    assert.deepEqual(fs.readdirSync(path.dirname(backup)).filter((f) => /part|wal|shm/.test(f)), []);
    assert.equal(getStorageSettings().dailyCopies.length, 1);

    const late = await createPayment({ amountPaise: 5 * 1000 });
    getDb().close();
    const r = restore(backup);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Restored 60 payments/);

    resetDbForTests(live);
    assert.equal((getDb().prepare("SELECT COUNT(*) c FROM payments WHERE status='SUCCESS'").get() as { c: number }).c, 60);
    const kept = fs.readdirSync(dir).find((f) => f.includes(".before-restore-"))!;
    const old = new Database(path.join(dir, kept), { readonly: true });
    assert.ok(old.prepare("SELECT 1 FROM payments WHERE id = ?").get(late.id));
    old.close();
  });

  it("refuses to restore a file that is not a backup", () => {
    getDb().close();
    const junk = path.join(dir, "junk.sqlite");
    fs.writeFileSync(junk, "hello");
    assert.equal(restore(junk).status, 1);
    assert.ok(new Database(live).prepare("SELECT 1 FROM payments").all());
  });

  it("refuses the live file, by any name, and other people's files", async () => {
    const p = await createPayment({ amountPaise: 1000 });
    fs.symlinkSync(dir, path.join(dir, "link"));
    fs.linkSync(live, path.join(dir, "hard.sqlite"));
    fs.writeFileSync(path.join(dir, "photo.db"), "not a database at all");
    for (const f of ["shop.sqlite", "link/shop.sqlite", "hard.sqlite", "photo.db", "notes.txt"]) {
      assert.throws(() => updateStorageSettings({ mode: "local_replica", secondaryPath: path.join(dir, f) }), f);
    }
    assert.ok(getPayment(p.id));
  });

  it("reports a failure and keeps the last good copy", async () => {
    updateStorageSettings({ mode: "local_replica", secondaryPath: backup });
    await runSecondaryBackup();
    const good = fs.readFileSync(backup);
    const at = getStorageSettings().lastBackupAt;
    fs.renameSync(path.dirname(backup), path.join(dir, "unplugged"));
    fs.writeFileSync(path.dirname(backup), "");
    const r = await runSecondaryBackup();
    assert.equal(r.ok, false);
    assert.ok(getStorageSettings().lastBackupError);
    assert.equal(getStorageSettings().lastBackupAt, at);
    assert.deepEqual(fs.readFileSync(path.join(dir, "unplugged", "backup.sqlite")), good);
  });
});
