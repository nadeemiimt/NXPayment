"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  api,
  type ApiError,
  type CheckoutConfig,
  type StorageSettings,
  type Tally,
} from "@/lib/api";
import { formatInr, newKey, parseRupees } from "@/lib/utils";
import { useRole } from "@/components/auth-gate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function MerchantHome() {
  const owner = useRole() === "owner";
  const [config, setConfig] = useState<CheckoutConfig | null>(null);
  const [tally, setTally] = useState<Tally | null>(null);
  const [storage, setStorage] = useState<StorageSettings | null>(null);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [c, p, t, s] = await Promise.all([
        api.checkoutConfig(),
        api.pending(),
        owner ? api.tally() : null,
        owner ? api.getStorage() : null,
      ]);
      setConfig(c);
      setPendingCount(p.payments.length);
      setTally(t?.tally ?? null);
      setStorage(s?.storage ?? null);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [owner]);

  useEffect(() => {
    void refresh();
    window.addEventListener("nx-shop-changed", refresh);
    return () => window.removeEventListener("nx-shop-changed", refresh);
  }, [refresh]);

  return (
    <div>
      <p className="text-sm uppercase tracking-[0.2em] text-[var(--nx-accent)]">Merchant</p>
      <h1 className="font-display mt-2 text-4xl font-semibold">{config?.shopName ?? "NXPayment"}</h1>
      {config?.ready && (
        <p className="mt-2 max-w-xl text-[var(--nx-muted)]">
          Customers pay <strong className="text-[var(--nx-ink)]">{config.receivingVpa}</strong> directly.
        </p>
      )}
      {error && <p className="mt-3 text-sm text-[#9B2C2C]">{error}</p>}

      {config && !config.ready && (
        <Notice>
          <strong>Add your UPI ID before the first sale.</strong>{" "}
          {owner ? (
            <Link className="underline" href="/merchant/onboarding">
              Open Setup
            </Link>
          ) : (
            "Ask the owner to do this in Setup."
          )}
        </Notice>
      )}
      {storage?.lastBackupError && (
        <Notice>
          <strong>The last backup failed:</strong> {storage.lastBackupError}{" "}
          <Link className="underline" href="/merchant/storage">
            Open Backup
          </Link>
        </Notice>
      )}
      {storage?.mode === "local_only" && config?.ready && (
        <Notice>
          Your sales are saved on this computer only.{" "}
          <Link className="underline" href="/merchant/storage">
            Set up a backup
          </Link>
        </Notice>
      )}

      {config?.ready && <TakePayment />}

      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        <Stat label="Waiting to confirm" value={String(pendingCount ?? "—")} href="/merchant/pending" />
        {owner && (
          <>
            <Stat
              label="Paid, last 30 days"
              value={String(tally?.successCount ?? "—")}
              href="/merchant/reports"
            />
            <Stat
              label="Sales, last 30 days"
              value={tally ? formatInr(tally.totalSalesPaise) : "—"}
              href="/merchant/reports"
            />
          </>
        )}
      </div>

      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild size="lg" variant="outline">
          <Link href="/merchant/pending">Review pending</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/merchant/inventory">Inventory</Link>
        </Button>
        {owner && (
          <Button asChild size="lg" variant="ghost">
            <Link href="/merchant/devices">Phones and counter display</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

function TakePayment() {
  const router = useRouter();
  const [rupees, setRupees] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(confirmDuplicate = false): Promise<void> {
    const amountPaise = parseRupees(rupees);
    if (amountPaise === null) return setError("Enter an amount like 120 or 120.50.");
    setBusy(true);
    setError(null);
    try {
      const { payment } = await api.createPayment({
        amountPaise,
        note: note.trim() || undefined,
        confirmDuplicate,
        idempotencyKey: newKey("counter"),
      });
      router.push(`/merchant/sale/${payment.id}`);
    } catch (err) {
      const e = err as ApiError;
      setBusy(false);
      if (e.code === "same_amount_in_progress" && !confirmDuplicate) {
        const ok = window.confirm(
          `Another payment of ${formatInr(amountPaise)} is still open, so the two will look the same in your bank messages.\n\nStart this one too?`
        );
        if (ok) return start(true);
        return;
      }
      setError(e.message);
    }
  }

  return (
    <form
      className="mt-8 max-w-xl rounded-2xl border border-[var(--nx-line)] bg-white/70 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        void start();
      }}
    >
      <h2 className="font-display text-2xl">Take a payment</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Amount (₹)
          <Input
            className="mt-1.5 h-12 text-lg"
            inputMode="decimal"
            value={rupees}
            onChange={(e) => setRupees(e.target.value)}
            required
          />
        </label>
        <label className="block text-sm font-medium">
          Note (optional)
          <Input
            className="mt-1.5 h-12"
            maxLength={80}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Bill 42"
          />
        </label>
      </div>
      {error && <p className="mt-3 text-sm text-[#9B2C2C]">{error}</p>}
      <Button className="mt-4 w-full sm:w-auto" size="lg" disabled={busy}>
        {busy ? "Opening…" : "Show QR"}
      </Button>
    </form>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-5 max-w-xl rounded-md border border-[#e5c98a] bg-[#fff6e5] px-4 py-3 text-sm text-[#6b4700]">
      {children}
    </p>
  );
}

function Stat({ label, value, href }: { label: string; value: string; href: string }) {
  return (
    <Link
      href={href}
      className="block border-b border-[var(--nx-line)] px-1 py-4 transition hover:border-[var(--nx-accent)]"
    >
      <p className="text-xs uppercase tracking-wider text-[var(--nx-muted)]">{label}</p>
      <p className="font-display mt-2 text-3xl">{value}</p>
    </Link>
  );
}
