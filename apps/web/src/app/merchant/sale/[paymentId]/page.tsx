"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { api, serverNow, type ApiError, type Payment } from "@/lib/api";
import { usePoll } from "@/lib/use-poll";
import { formatCountdown, formatInr } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const CLOSED: Partial<Record<Payment["status"], string>> = {
  EXPIRED: "The time ran out before this was confirmed.",
  FAILED: "This payment was rejected.",
  CANCELLED: "This sale was cancelled.",
};

const NOTES = [10, 20, 50, 100, 200, 500, 2000];
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"] as const;

/** QR and Confirm on one screen, so a counter sale does not need the Confirm page. */
export default function SalePage() {
  const { paymentId } = useParams<{ paymentId: string }>();
  const router = useRouter();
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cash, setCash] = useState(false);
  const [tender, setTender] = useState("");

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
              <div className="mt-6 flex justify-center rounded-2xl bg-white p-4" data-testid="upi-qr">
                <QRCodeSVG value={payment.upiUri} size={240} level="M" marginSize={4} />
              </div>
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

function CashTender(props: {
  billPaise: number;
  tender: string;
  setTender: (value: string) => void;
  changePaise: number | null;
  short: boolean;
  busy: boolean;
  onConfirm: () => void;
}) {
  const press = (key: (typeof KEYS)[number]) => {
    if (key === "⌫") {
      props.setTender(props.tender.slice(0, -1));
      return;
    }
    if (key === ".") {
      if (props.tender.includes(".")) return;
      props.setTender(props.tender ? `${props.tender}.` : "0.");
      return;
    }
    const next = props.tender === "0" ? key : `${props.tender}${key}`;
    if (!/^\d+(\.\d{0,2})?$/.test(next)) return;
    props.setTender(next);
  };

  return (
    <div className="mt-5 text-left">
      <p className="text-center text-sm text-[var(--nx-muted)]">Bill {formatInr(props.billPaise)}</p>
      <label className="mt-3 block text-sm font-medium" htmlFor="cash-given">
        Cash given
      </label>
      <Input
        id="cash-given"
        inputMode="decimal"
        className="mt-1 h-14 text-center font-display text-3xl"
        value={props.tender}
        onChange={(e) => {
          const next = e.target.value.replace(/[^\d.]/g, "");
          if (next === "" || /^\d+(\.\d{0,2})?$/.test(next)) props.setTender(next);
        }}
        placeholder="0"
        autoComplete="off"
      />
      <div className="mt-3 grid grid-cols-4 gap-2">
        <Button type="button" variant="outline" onClick={() => props.setTender((props.billPaise / 100).toFixed(2))}>
          Exact
        </Button>
        {NOTES.map((n) => (
          <Button key={n} type="button" variant="outline" onClick={() => props.setTender(String(n))}>
            ₹{n}
          </Button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {KEYS.map((key) => (
          <Button key={key} type="button" variant="outline" className="h-12 text-lg" onClick={() => press(key)}>
            {key}
          </Button>
        ))}
      </div>
      <p className="mt-5 text-center text-sm text-[var(--nx-muted)]">Change to return</p>
      <p
        className={`font-display text-center text-5xl font-semibold ${
          props.short ? "text-[#9B2C2C]" : "text-[var(--nx-accent)]"
        }`}
      >
        {props.changePaise == null ? "—" : formatInr(Math.max(0, props.changePaise))}
      </p>
      {props.short && (
        <p className="mt-2 text-center text-sm text-[#9B2C2C]">The customer gave less than the bill.</p>
      )}
      <Button size="lg" className="mt-5 w-full" disabled={props.busy || props.short || props.changePaise == null} onClick={props.onConfirm}>
        Confirm cash
      </Button>
    </div>
  );
}

function rupeesToPaise(text: string): number | null {
  if (!text || text === ".") return null;
  if (!/^\d+(\.\d{0,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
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
