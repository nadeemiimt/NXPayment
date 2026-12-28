"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, type Payment } from "@/lib/api";
import { formatDateTime, formatInr } from "@/lib/utils";

const CLOSED = new Set(["EXPIRED", "FAILED", "CANCELLED"]);

export default function PaymentsPage() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      api
        .listPayments()
        .then((r) => setPayments(r.payments))
        .catch((e) => setError(e.message)),
    []
  );
  useEffect(() => void load(), [load]);

  async function markPaid(p: Payment) {
    const ok = window.confirm(
      `Mark ${formatInr(p.amountPaise)} as paid? Do this only if the money is in your bank.`
    );
    if (!ok) return;
    setError(null);
    try {
      await api.confirm(p.id, { late: true });
    } catch (e) {
      setError((e as Error).message);
    }
    await load();
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold">Payments</h1>
      <p className="mt-2 text-[var(--nx-muted)]">
        Newest first. If money arrived after a payment closed, mark it as paid here.
      </p>
      {error && <p className="mt-3 text-sm text-[#9B2C2C]">{error}</p>}

      <div className="mt-6 overflow-x-auto rounded-xl border border-[var(--nx-line)] bg-white/60">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-[var(--nx-line)] text-xs uppercase tracking-wider text-[var(--nx-muted)]">
            <tr>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Order / note</th>
              <th className="px-4 py-3">Created</th>
              <th className="px-4 py-3"> </th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id} className="border-b border-[var(--nx-line)]/70 last:border-0">
                <td className="px-4 py-3 font-medium">{formatInr(p.amountPaise)}</td>
                <td className="px-4 py-3">
                  <StatusPill status={p.status} />
                </td>
                <td className="px-4 py-3 text-[var(--nx-muted)]">
                  {p.merchantOrderId || p.note || "—"}
                </td>
                <td className="px-4 py-3 text-[var(--nx-muted)]">
                  {formatDateTime(p.createdAt)}
                </td>
                <td className="px-4 py-3">
                  {p.status === "SUCCESS" ? (
                    <Link href={`/merchant/receipts/${p.id}`} className="text-[var(--nx-accent)] underline">
                      Receipt
                    </Link>
                  ) : CLOSED.has(p.status) ? (
                    <button
                      type="button"
                      className="text-[var(--nx-accent)] underline"
                      onClick={() => markPaid(p)}
                    >
                      Mark as paid
                    </button>
                  ) : (
                    <Link href={`/merchant/sale/${p.id}`} className="text-[var(--nx-accent)] underline">
                      Open
                    </Link>
                  )}
                </td>
              </tr>
            ))}
            {payments.length === 0 && !error && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-[var(--nx-muted)]">
                  No payments yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const LABELS: Record<string, string> = {
  SUCCESS: "Paid",
  FAILED: "Rejected",
  EXPIRED: "Timed out",
  CANCELLED: "Cancelled",
  ACTIVE: "Waiting",
  PROCESSING: "Waiting",
  INITIATED: "Waiting",
};

function StatusPill({ status }: { status: string }) {
  const tone =
    status === "SUCCESS"
      ? "bg-[var(--nx-mist)] text-[var(--nx-accent)]"
      : status === "FAILED" || status === "EXPIRED" || status === "CANCELLED"
        ? "bg-[#fde8e8] text-[#9B2C2C]"
        : "bg-[#fff6e5] text-[#8a5a00]";
  return (
    <span className={`inline-flex rounded px-2 py-0.5 text-xs font-medium ${tone}`}>
      {LABELS[status] ?? status}
    </span>
  );
}
