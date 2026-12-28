"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { api, type ApiError, type Payment } from "@/lib/api";
import { usePoll } from "@/lib/use-poll";
import { formatInr } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const CLOSED: Partial<Record<Payment["status"], string>> = {
  EXPIRED: "The time ran out before this was confirmed.",
  FAILED: "This payment was rejected.",
  CANCELLED: "This sale was cancelled.",
};

/** QR and Confirm on one screen, so a counter sale does not need the Confirm page. */
export default function SalePage() {
  const { paymentId } = useParams<{ paymentId: string }>();
  const router = useRouter();
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  usePoll(
    async () => {
      try {
        const { payment: p } = await api.getPayment(paymentId);
        setPayment(p);
        setError(null);
        return p.status === "SUCCESS" || p.status in CLOSED;
      } catch (e) {
        setError((e as Error).message);
        return (e as ApiError).status === 404;
      }
    },
    2000,
    paymentId
  );

  async function act(run: () => Promise<{ payment: Payment }>) {
    setBusy(true);
    setError(null);
    try {
      const { payment: p } = await run();
      setPayment(p);
      if (p.status === "SUCCESS") router.replace(`/merchant/receipts/${p.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!payment) {
    return <p className={error ? "text-[#9B2C2C]" : "text-[var(--nx-muted)]"}>{error ?? "Opening sale…"}</p>;
  }
  const closed = CLOSED[payment.status];

  return (
    <div className="mx-auto max-w-md text-center">
      <h1 className="font-display text-5xl font-semibold">{formatInr(payment.amountPaise)}</h1>
      <p className="mt-2 break-words text-[var(--nx-muted)]">
        {payment.note ? `${payment.note} · ` : ""}to {payment.receivingVpa}
      </p>
      {error && <p className="mt-3 text-sm text-[#9B2C2C]">{error}</p>}

      {payment.status === "SUCCESS" ? (
        <>
          <p className="font-display mt-8 text-3xl text-[var(--nx-accent)]">Paid</p>
          <div className="mt-6 flex justify-center gap-3">
            <Button asChild>
              <Link href={`/merchant/receipts/${payment.id}`}>Receipt</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/merchant">New payment</Link>
            </Button>
          </div>
        </>
      ) : closed ? (
        <>
          <p className="mt-8">{closed} Stock and points were given back.</p>
          <MarkPaid payment={payment} busy={busy} onConfirm={() => act(() => api.confirm(payment.id, { late: true }))} />
          <Button asChild className="mt-4 w-full" variant="outline">
            <Link href="/merchant">New payment</Link>
          </Button>
        </>
      ) : (
        <>
          <div className="mt-6 flex justify-center rounded-2xl bg-white p-4">
            <QRCodeSVG value={payment.upiUri} size={240} level="M" marginSize={4} />
          </div>
          <Countdown until={payment.expiresAt} />
          <Button size="lg" className="mt-5 w-full" disabled={busy} onClick={() => act(() => api.confirm(payment.id))}>
            Money received — confirm
          </Button>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={busy} onClick={() => act(() => api.payInPerson(payment.id, "cash"))}>
              Paid in cash
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => act(() => api.payInPerson(payment.id, "card_counter"))}
            >
              Paid by card
            </Button>
          </div>
          <p className="mt-2 text-xs text-[var(--nx-muted)]">
            Tap only after your bank or UPI app shows {formatInr(payment.amountPaise)}.
          </p>
          <Button
            variant="ghost"
            className="mt-3 w-full"
            disabled={busy}
            onClick={() => act(() => api.cancel(payment.id))}
          >
            Cancel sale
          </Button>
        </>
      )}
    </div>
  );
}

function MarkPaid(props: { payment: Payment; busy: boolean; onConfirm: () => void }) {
  return (
    <Button
      size="lg"
      className="mt-6 w-full"
      disabled={props.busy}
      onClick={() => {
        const amount = formatInr(props.payment.amountPaise);
        if (window.confirm(`Mark ${amount} as paid? Do this only if the money is in your bank.`)) props.onConfirm();
      }}
    >
      The money did arrive — mark as paid
    </Button>
  );
}

function Countdown({ until }: { until: string }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil((new Date(until).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [until]);
  if (left === null) return null;
  return (
    <p className="mt-3 text-sm text-[var(--nx-muted)]">
      Open for {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
    </p>
  );
}
