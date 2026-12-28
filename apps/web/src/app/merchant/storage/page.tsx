"use client";

import { useEffect, useState } from "react";
import { api, type StorageSettings } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const size = (bytes: number | null) => (bytes == null ? "" : ` (${Math.max(1, Math.round(bytes / 1024))} KB)`);

export default function BackupPage() {
  const [storage, setStorage] = useState<StorageSettings | null>(null);
  const [path, setPath] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .getStorage()
      .then(({ storage: s }) => {
        setStorage(s);
        setPath(s.secondaryPath ?? "");
      })
      .catch((e) => setError(e.message));
  }, []);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function backupNow() {
    const r = await api.runBackup();
    setStorage(r.storage);
    if (!r.backup.ok) throw new Error(`Backup failed: ${r.backup.error}`);
    setMsg(`Backup saved and checked: ${r.backup.copiedTo}`);
  }

  const on = storage?.mode === "local_replica";
  const minutes = Math.round((storage?.backupIntervalMs ?? 0) / 60_000);

  return (
    <div className="max-w-2xl">
      <h1 className="font-display text-3xl font-semibold">Backup</h1>
      <p className="mt-2 text-[var(--nx-muted)]">
        Sales are saved in one file on this computer. Keep a copy on a USB drive or another disk, so a
        broken computer does not lose them.
      </p>
      {error && <p className="mt-3 text-sm text-[#9B2C2C]">{error}</p>}
      {!error && storage?.lastBackupError && (
        <p className="mt-3 text-sm text-[#9B2C2C]">The last backup failed: {storage.lastBackupError}</p>
      )}
      {msg && <p className="mt-3 break-all text-sm text-[var(--nx-accent)]">{msg}</p>}

      <form
        className="mt-8"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const r = await api.updateStorage({ mode: "local_replica", secondaryPath: path.trim() });
            setStorage(r.storage);
            await backupNow();
          });
        }}
      >
        <label className="block text-sm font-medium">
          Save the backup to
          <Input
            className="mt-1.5"
            placeholder="/Volumes/USB/nxpayment-backup.sqlite"
            value={path}
            disabled={!storage}
            onChange={(e) => setPath(e.target.value)}
            required
          />
        </label>
        <p className="mt-1.5 text-xs text-[var(--nx-muted)]">
          A full path on this computer that ends in .sqlite. The copy holds customer phone numbers, so keep
          the drive safe.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button disabled={busy || !storage}>{on ? "Save and back up now" : "Turn on backup"}</Button>
          {on && (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                if (!window.confirm("Stop making backups? Existing copies stay where they are.")) return;
                void run(async () => {
                  setStorage((await api.updateStorage({ mode: "local_only" })).storage);
                  setMsg("Backups are off.");
                });
              }}
            >
              Turn off
            </Button>
          )}
        </div>
      </form>

      {storage && (
        <dl className="mt-10 grid gap-4 text-sm">
          <Row label="Status">
            {on ? `On. A new copy every ${minutes} minutes, plus one for each of the last 7 days.` : "Off"}
          </Row>
          <Row label="Last good backup">
            {storage.lastBackupAt ? formatDateTime(storage.lastBackupAt) : "None yet"}
            {size(storage.secondarySizeBytes)}
          </Row>
          <Row label="Live file">
            {storage.primaryPath}
            {size(storage.primarySizeBytes)}
          </Row>
          {storage.dailyCopies.length > 0 && (
            <Row label="Daily copies">
              {storage.dailyCopies.map((f) => (
                <span key={f} className="block">
                  {f}
                </span>
              ))}
            </Row>
          )}
          <Row label="Encryption key">
            This backup does not include the key file next to the database. Copy that file, or SECRETS_KEY, with
            the database. Restoring on a new computer without the key cannot read Gmail, WhatsApp or webhook
            secrets.
          </Row>
          <Row label="To restore">
            Stop NXPayment, then run <code>npm run restore -- /path/to/backup.sqlite</code> in its folder. The
            current data is kept beside it.
          </Row>
        </dl>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-[var(--nx-muted)]">{label}</dt>
      <dd className="mt-1 break-all">{children}</dd>
    </div>
  );
}
