"use client";

import { useEffect, useState } from "react";
import { api, type Tally } from "@/lib/api";
import { formatInr } from "@/lib/utils";

export default function TallyPage() {
  const [tally, setTally] = useState<Tally | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = () =>
      api
        .tally()
        .then((r) => setTally(r.tally))
        .catch((e) => setError(e.message));
    void load();
    window.addEventListener("nx-shop-changed", load);
    return () => window.removeEventListener("nx-shop-changed", load);
  }, []);

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold">Tally</h1>
      <p className="mt-2 text-[var(--nx-muted)]">
        The last 30 days for the active shop. See Reports for other dates and GST.
      </p>
      {error && <p className="mt-3 text-sm text-[#9B2C2C]">{error}</p>}

      {tally && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Paid" value={String(tally.successCount)} />
          <Metric label="Rejected" value={String(tally.failedCount)} />
          <Metric label="Timed out" value={String(tally.expiredCount)} />
          <Metric label="Total sales" value={formatInr(tally.totalSalesPaise)} accent />
          <Metric label="Cash sales" value={formatInr(tally.cashSalesPaise ?? 0)} />
          <Metric label="UPI sales" value={formatInr(tally.upiSalesPaise ?? 0)} />
          <Metric label="Cash count" value={String(tally.cashCount ?? 0)} />
          <Metric label="UPI count" value={String(tally.upiCount ?? 0)} />
        </div>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-xl border border-[var(--nx-line)] bg-white/60 px-4 py-5">
      <p className="text-xs uppercase tracking-wider text-[var(--nx-muted)]">{label}</p>
      <p
        className={`font-display mt-2 text-3xl ${accent ? "text-[var(--nx-accent)]" : ""}`}
      >
        {value}
      </p>
    </div>
  );
}
