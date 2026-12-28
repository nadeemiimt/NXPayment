"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, type MerchantAlert } from "@/lib/api";
import { ALERTS_CHANGED } from "@/components/merchant-nav";
import { Button } from "@/components/ui/button";

const TONE: Record<MerchantAlert["severity"], string> = {
  info: "border-l-[var(--nx-line)]",
  warning: "border-l-[#C58A00]",
  critical: "border-l-[#9B2C2C]",
};

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<MerchantAlert[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const show = useCallback(async (load: ReturnType<typeof api.listAlerts>) => {
    try {
      const next = await load;
      setAlerts(next.alerts);
      setError(null);
      window.dispatchEvent(new CustomEvent(ALERTS_CHANGED, { detail: next.toReview }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load alerts");
    }
  }, []);

  useEffect(() => {
    show(api.listAlerts());
    const timer = setInterval(() => show(api.listAlerts()), 8000);
    return () => clearInterval(timer);
  }, [show]);

  return (
    <div className="max-w-2xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold">Alerts</h1>
          <p className="mt-2 text-[var(--nx-muted)]">
            Credits to check, risky or timed-out payments, and what was confirmed for you.
          </p>
        </div>
        {!!alerts?.length && (
          <Button variant="outline" size="sm" onClick={() => show(api.dismissAlerts())}>
            Clear all
          </Button>
        )}
      </div>
      {error && <p className="mt-4 text-sm text-[#9B2C2C]">{error}</p>}
      {alerts?.length === 0 && (
        <p className="mt-8 rounded-xl border border-dashed border-[var(--nx-line)] px-4 py-10 text-center text-[var(--nx-muted)]">
          Nothing to look at.
        </p>
      )}
      <ul className="mt-6 space-y-3">
        {alerts?.map((a) => (
          <li
            key={a.id}
            className={`flex items-start justify-between gap-3 rounded-md border border-l-4 border-[var(--nx-line)] bg-white/70 px-4 py-3 ${TONE[a.severity]}`}
          >
            <div className="min-w-0">
              <p className="font-medium">{a.title}</p>
              {a.body && <p className="mt-1 text-sm text-[var(--nx-muted)]">{a.body}</p>}
              <p className="mt-1 text-xs text-[var(--nx-muted)]">
                {new Date(a.createdAt).toLocaleString()}
                {a.paymentId && (
                  <>
                    {" · "}
                    <Link className="underline" href={`/merchant/receipts/${a.paymentId}`}>
                      Payment {a.paymentId.slice(0, 8)}
                    </Link>
                  </>
                )}
              </p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => show(api.dismissAlerts(a.id))}>
              Clear
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
