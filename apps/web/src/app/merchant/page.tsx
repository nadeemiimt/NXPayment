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
import { CashTender, rupeesToPaise } from "@/components/cash-tender";
import { billLinesReady, ItemBill, type BillLine } from "@/components/item-bill";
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
  const [cash, setCash] = useState(false);
  const [tender, setTender] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lines, setLines] = useState<BillLine[]>([]);
  const [itemTotalPaise, setItemTotalPaise] = useState<number | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [saleKey, setSaleKey] = useState(() => newKey("sale"));

  const billed = lines.length > 0;
  const readyLines = billLinesReady(lines);
  const readyKey = readyLines ? JSON.stringify(readyLines) : "";
  const amountPaise = billed ? itemTotalPaise : parseRupees(rupees);
  const tenderedPaise = rupeesToPaise(tender);
  const changePaise = amountPaise == null || tenderedPaise == null ? null : tenderedPaise - amountPaise;
  const short = changePaise != null && changePaise < 0;

  useEffect(() => {
    if (!billed) {
      setItemTotalPaise(null);
      setQuoteError(null);
      return;
    }
    if (!readyKey) {
      setItemTotalPaise(null);
      setQuoteError("Enter a quantity for each item.");
      return;
    }
    const quoted = JSON.parse(readyKey) as Array<{ itemId: string; qty: number }>;
    let cancelled = false;
    const t = setTimeout(() => {
      api
        .quoteSale(quoted)
        .then(({ quote }) => {
          if (cancelled) return;
          setItemTotalPaise(quote.totalPaise);
          setQuoteError(null);
        })
        .catch((e) => {
          if (cancelled) return;
          setItemTotalPaise(null);
          setQuoteError((e as Error).message);
        });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [billed, readyKey]);

  function changeLines(next: BillLine[]) {
    setLines(next);
    setSaleKey(newKey("sale"));
    setError(null);
  }

  async function startSale(
    method: "upi" | "cash",
    accepted: { margin?: boolean; duplicate?: boolean } = {}
  ): Promise<{ id: string } | null> {
    if (!readyLines || readyLines.length === 0) {
      setError("Add an item and a quantity.");
      return null;
    }
    const { payment } = await api.createSale({
      lines: readyLines,
      note: note.trim() || undefined,
      confirmDuplicate: accepted.duplicate,
      acceptMarginWarning: accepted.margin,
      idempotencyKey: saleKey,
      method,
    });
    return payment;
  }

  async function startUpi(confirmDuplicate = false, acceptMargin = false): Promise<void> {
    if (billed) {
      if (amountPaise == null) return setError(quoteError ?? "Wait for the bill total.");
      setBusy(true);
      setError(null);
      try {
        const payment = await startSale("upi", { duplicate: confirmDuplicate, margin: acceptMargin });
        if (payment) router.push(`/merchant/sale/${payment.id}`);
        else setBusy(false);
      } catch (err) {
        await handleSaleError(err, amountPaise, confirmDuplicate, acceptMargin, (next) =>
          startUpi(next.duplicate, next.margin)
        );
      }
      return;
    }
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
        if (ok) return startUpi(true);
        return;
      }
      setError(e.message);
    }
  }

  async function confirmCash(confirmDuplicate = false, acceptMargin = false): Promise<void> {
    if (amountPaise === null) {
      return setError(billed ? (quoteError ?? "Wait for the bill total.") : "Enter an amount like 120 or 120.50.");
    }
    if (tenderedPaise == null) return setError("Enter the cash the customer gave.");
    if (tenderedPaise < amountPaise) return setError("The customer gave less than the bill.");
    setBusy(true);
    setError(null);
    try {
      const payment = billed
        ? await startSale("cash", { duplicate: confirmDuplicate, margin: acceptMargin })
        : (
            await api.createPayment({
              amountPaise,
              note: note.trim() || undefined,
              confirmDuplicate,
              method: "cash",
              idempotencyKey: newKey("cash"),
            })
          ).payment;
      if (!payment) {
        setBusy(false);
        return;
      }
      try {
        const paid = await api.payInPerson(payment.id, "cash", tenderedPaise);
        router.push(`/merchant/receipts/${paid.payment.id}`);
      } catch (settleErr) {
        setBusy(false);
        setError((settleErr as Error).message);
        router.push(`/merchant/sale/${payment.id}`);
      }
    } catch (err) {
      if (billed) {
        await handleSaleError(err, amountPaise, confirmDuplicate, acceptMargin, (next) =>
          confirmCash(next.duplicate, next.margin)
        );
        return;
      }
      const e = err as ApiError;
      setBusy(false);
      if (e.code === "same_amount_in_progress" && !confirmDuplicate) {
        const ok = window.confirm(
          `Another payment of ${formatInr(amountPaise)} is still open.\n\nRecord this cash sale too?`
        );
        if (ok) return confirmCash(true);
        return;
      }
      setError(e.message);
    }
  }

  async function handleSaleError(
    err: unknown,
    billPaise: number,
    confirmDuplicate: boolean,
    acceptMargin: boolean,
    retry: (next: { duplicate: boolean; margin: boolean }) => Promise<void>
  ) {
    const e = err as ApiError;
    setBusy(false);
    if (e.status === 409 && e.code === "margin_guard" && !acceptMargin) {
      if (window.confirm(`${e.message}\n\nSell anyway?`)) {
        return retry({ duplicate: confirmDuplicate, margin: true });
      }
      return;
    }
    if (e.code === "same_amount_in_progress" && !confirmDuplicate) {
      const ok = window.confirm(
        `Another payment of ${formatInr(billPaise)} is still open, so the two will look the same in your bank messages.\n\nStart this one too?`
      );
      if (ok) return retry({ duplicate: true, margin: acceptMargin });
      return;
    }
    setError(e.message);
  }

  return (
    <form
      className="mt-8 max-w-xl rounded-2xl border border-[var(--nx-line)] bg-white/70 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (cash) void confirmCash();
        else void startUpi();
      }}
    >
      <h2 className="font-display text-2xl">Take a payment</h2>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant={cash ? "outline" : "secondary"}
          disabled={busy}
          onClick={() => {
            setCash(false);
            setTender("");
            setError(null);
          }}
        >
          UPI
        </Button>
        <Button
          type="button"
          variant={cash ? "secondary" : "outline"}
          disabled={busy}
          onClick={() => {
            setCash(true);
            setError(null);
          }}
        >
          Cash
        </Button>
      </div>
      <ItemBill
        lines={lines}
        setLines={changeLines}
        totalPaise={itemTotalPaise}
        quoteError={quoteError}
        disabled={busy}
      />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {!billed && (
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
        )}
        <label className={`block text-sm font-medium ${billed ? "sm:col-span-2" : ""}`}>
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
      {cash ? (
        amountPaise == null ? (
          <p className="mt-4 text-sm text-[var(--nx-muted)]">
            {billed ? "Set the item quantities, then the cash the customer gave." : "Enter the bill, then the cash the customer gave."}
          </p>
        ) : (
          <CashTender
            billPaise={amountPaise}
            tender={tender}
            setTender={setTender}
            changePaise={changePaise}
            short={short}
            busy={busy}
            onConfirm={() => void confirmCash()}
          />
        )
      ) : (
        <Button className="mt-4 w-full sm:w-auto" size="lg" disabled={busy || (billed && amountPaise == null)}>
          {busy ? "Opening…" : "Show QR"}
        </Button>
      )}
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
