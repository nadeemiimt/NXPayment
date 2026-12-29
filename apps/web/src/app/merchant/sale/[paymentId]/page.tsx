"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { api, serverNow, type ApiError, type Payment } from "@/lib/api";
import { usePoll } from "@/lib/use-poll";
import { formatCountdown, formatInr } from "@/lib/utils";
import { CashTender, rupeesToPaise } from "@/components/cash-tender";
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
  const [cash, setCash] = useState(false);
  const [tender, setTender] = useState("");
  const seeded = useRef(false);

  usePoll(
    async () => {
      try {
        const { payment: p } = await api.getPayment(paymentId);
        setPayment(p);
        if (!seeded.current) {
          seeded.current = true;
          setCash(p.method === "cash");
        }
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
  const tenderedPaise = rupeesToPaise(tender);
  const changePaise = tenderedPaise == null ? null : tenderedPaise - payment.amountPaise;
  const short = changePaise != null && changePaise < 0;

  return (
    <div className="mx-auto max-w-md text-center">
      <h1 className="font-display text-5xl font-semibold">{formatInr(payment.amountPaise)}</h1>
      <p className="mt-2 break-words text-[var(--nx-muted)]">
        {payment.note ? `${payment.note} · ` : ""}
        {cash ? "Cash sale" : `to ${payment.receivingVpa}`}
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
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={cash ? "outline" : "secondary"}
              disabled={busy}
              onClick={() => {
                setCash(false);
                setTender("");
                if (payment.method === "cash") void act(() => api.payInPerson(payment.id, "upi"));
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
                void act(() => api.payInPerson(payment.id, "cash"));
              }}
            >
              Cash
            </Button>
          </div>

          {cash ? (
            <CashTender
              billPaise={payment.amountPaise}
              tender={tender}
              setTender={setTender}
              changePaise={changePaise}
              short={short}
              busy={busy}
              onConfirm={() => {
                if (tenderedPaise == null) {
                  setError("Enter the cash the customer gave.");
                  return;
                }
                if (tenderedPaise < payment.amountPaise) {
                  setError("The customer gave less than the bill.");
                  return;
                }
                void act(() => api.payInPerson(payment.id, "cash", tenderedPaise));
              }}
            />
          ) : (
            <>
              {payment.upiUri ? (
                <div className="mt-6 flex justify-center rounded-2xl bg-white p-4" data-testid="upi-qr">
                  <QRCodeSVG value={payment.upiUri} size={240} level="M" marginSize={4} />
                </div>
              ) : null}
              <Button size="lg" className="mt-5 w-full" disabled={busy} onClick={() => act(() => api.confirm(payment.id))}>
                Money received — confirm
              </Button>
              <Button
                variant="outline"
                className="mt-3 w-full"
                disabled={busy}
                onClick={() => act(() => api.payInPerson(payment.id, "card_counter"))}
              >
                Paid by card
              </Button>
              <p className="mt-2 text-xs text-[var(--nx-muted)]">
                Tap only after your bank or UPI app shows {formatInr(payment.amountPaise)}.
              </p>
            </>
          )}

          <Countdown until={payment.expiresAt} />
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
    const tick = () => setLeft(new Date(until).getTime() - serverNow());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [until]);
  if (left === null) return null;
  return (
    <p className="mt-3 text-sm text-[var(--nx-muted)]">
      Open for {formatCountdown(left)}
    </p>
  );
}
