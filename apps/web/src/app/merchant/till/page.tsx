"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, type Payment } from "@/lib/api";
import { formatInr } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const METHODS = [
  { id: "cash", label: "Cash" },
  { id: "card_counter", label: "Card" },
] as const;

const newKey = () => `till-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export default function TillPage() {
  const [rupees, setRupees] = useState("");
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<(typeof METHODS)[number]["id"]>("cash");
  const [sales, setSales] = useState<Payment[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  /** Kept until a sale is saved, so trying again after a lost reply cannot record it twice. */
  const key = useRef(newKey());

  const load = () => api.listTillSales().then((r) => setSales(r.sales));
  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, []);

  async function record(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(null);
    const amountPaise = Math.round(Number(rupees) * 100);
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      setError("Enter a valid amount");
      return;
    }
    setBusy(true);
    try {
      const { payment } = await api.recordTillSale({
        amountPaise,
        method,
        note: note.trim() || undefined,
        idempotencyKey: key.current,
      });
      key.current = newKey();
      setSaved(`${formatInr(payment.amountPaise)} recorded`);
      setRupees("");
      setNote("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record the sale");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-lg">
      <h1 className="font-display text-3xl font-semibold">Till</h1>
      <p className="mt-2 text-[var(--nx-muted)]">
        Record money you have already taken at the counter, so your sales total is complete.
      </p>

      <form className="mt-6 space-y-4" onSubmit={record}>
        <label className="block text-sm font-medium">
          Amount (₹)
          <Input
            className="mt-1.5 h-12 text-base"
            inputMode="decimal"
            required
            value={rupees}
            onChange={(e) => {
              setRupees(e.target.value);
              key.current = newKey();
            }}
          />
        </label>
        <fieldset>
          <legend className="text-sm font-medium">Paid by</legend>
          <div className="mt-1.5 flex gap-2">
            {METHODS.map((m) => (
              <Button
                key={m.id}
                type="button"
                className="flex-1"
                aria-pressed={method === m.id}
                variant={method === m.id ? "secondary" : "outline"}
                onClick={() => setMethod(m.id)}
              >
                {m.label}
              </Button>
            ))}
          </div>
        </fieldset>
        <label className="block text-sm font-medium">
          Note (optional)
          <Input className="mt-1.5" maxLength={256} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {error && <p className="text-sm text-[#9B2C2C]">{error}</p>}
        {saved && <p className="text-sm text-[var(--nx-accent)]">{saved}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? "Saving…" : "Record sale"}
        </Button>
      </form>

      {sales.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-xl font-semibold">Recent counter sales</h2>
          <ul className="mt-3 divide-y divide-[var(--nx-line)]/70 rounded-xl border border-[var(--nx-line)] bg-white/60">
            {sales.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="font-medium">{formatInr(p.amountPaise)}</span>
                  <span className="block truncate text-xs text-[var(--nx-muted)]">
                    {p.method === "cash" ? "Cash" : "Card"} · {new Date(p.createdAt).toLocaleString()}
                    {p.note && ` · ${p.note}`}
                  </span>
                </span>
                <Link className="text-sm text-[var(--nx-accent)] underline" href={`/merchant/receipts/${p.id}`}>
                  Receipt
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
