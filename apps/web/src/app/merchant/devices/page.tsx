"use client";

import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  api,
  type Device,
  type DisplaySession,
  type NetworkStatus,
  type Role,
} from "@/lib/api";
import { usePoll } from "@/lib/use-poll";
import { copyText, formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function DevicesPage() {
  const [network, setNetwork] = useState<NetworkStatus | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [displays, setDisplays] = useState<DisplaySession[]>([]);
  const [hasPin, setHasPin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [qr, setQr] = useState<{ title: string; url: string; note: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [n, d, s] = await Promise.all([api.getNetwork(), api.listDevices(), api.listDisplaySessions()]);
    setNetwork(n.network);
    setDevices(d.devices);
    setHasPin(d.hasCashierPin);
    setDisplays(s.sessions);
  }, []);
  usePoll(
    () =>
      load().then(
        () => setOffline(null),
        (e) => setOffline((e as Error).message)
      ),
    5000
  );

  async function run(task: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await task();
      await load();
      if (done) setMsg(done);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const base = network?.enabled ? network.urls[0] : undefined;

  const pair = (role: Role) =>
    run(async () => {
      const { code } = await api.createPairCode(role);
      setQr({
        title: role === "owner" ? "Connect your own phone" : "Connect a cashier's phone",
        url: `${base}/connect#${code}`,
        note: "Scan with the phone's camera. Works once, for 10 minutes. Do not share a photo of it.",
      });
    });

  const showDisplay = (d: DisplaySession) =>
    setQr({
      title: `Counter display ${d.code}`,
      url: `${base ?? window.location.origin}${d.urlPath}`,
      note: base
        ? "Scan with the tablet that faces the customer. It only shows the amount and the QR."
        : "This works on this computer only until you turn on network access.",
    });

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold">Devices</h1>
      <p className="mt-2 max-w-2xl text-[var(--nx-muted)]">
        Connect phones and a counter display, and decide who can log in.
      </p>
      {(error ?? offline) && <p className="mt-3 text-sm text-[#9B2C2C]">{error ?? offline}</p>}
      {msg && <p className="mt-3 text-sm text-[var(--nx-accent)]">{msg}</p>}

      <section className="mt-8 max-w-2xl rounded-2xl border border-[var(--nx-line)] bg-white/70 p-5">
        <label className="flex cursor-pointer items-start justify-between gap-4">
          <span>
            <span className="font-display block text-xl">Network access</span>
            <span className="mt-1 block text-sm text-[var(--nx-muted)]">
              {network?.enabled
                ? "On. Devices on the shop's Wi-Fi can open NXPayment and must log in."
                : "Off. Only this computer can open NXPayment."}
            </span>
          </span>
          <input
            type="checkbox"
            aria-label="Network access"
            className="mt-1 h-6 w-6 accent-[var(--nx-accent)]"
            checked={network?.enabled ?? false}
            disabled={!network || busy}
            onChange={(e) => {
              const on = e.target.checked;
              setQr(null);
              void run(() => api.setNetwork(on));
            }}
          />
        </label>
        {network?.enabled && !network.running && (
          <p className="mt-3 text-sm text-[#9B2C2C]">
            Port {network.port} could not be opened. Close the program that uses it, then turn this off and on.
          </p>
        )}
        {network?.enabled && !base && (
          <p className="mt-3 text-sm text-[#9B2C2C]">This computer is not connected to a network.</p>
        )}
        {base && (
          <>
            <p className="mt-3 text-sm">
              Address: <span className="break-all font-medium">{base}</span>
            </p>
            <p className="mt-1 text-xs text-[var(--nx-muted)]">
              Use your own password-protected Wi-Fi, not the one customers use. Your computer may ask to
              allow incoming connections the first time.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={() => pair("cashier")}>
                Connect cashier phone
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => pair("owner")}>
                Connect my own phone
              </Button>
            </div>
          </>
        )}
      </section>

      <section className="mt-10 max-w-2xl">
        <h2 className="font-display text-2xl">Counter display</h2>
        <p className="mt-1 text-sm text-[var(--nx-muted)]">
          A phone or tablet facing the customer that shows the amount and the UPI QR. It needs no login.
        </p>
        <Button
          className="mt-4"
          disabled={busy}
          onClick={() =>
            run(async () => showDisplay((await api.createDisplaySession({ label: "Counter" })).session))
          }
        >
          New display
        </Button>
        <ul className="mt-4 space-y-2">
          {displays.map((d) => (
            <li key={d.code} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                <span className="font-mono">{d.code}</span>{" "}
                <span className="text-[var(--nx-muted)]">since {formatDateTime(d.createdAt)}</span>
              </span>
              <span className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => showDisplay(d)}>
                  Show QR
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    if (window.confirm(`Stop display ${d.code}?`)) void run(() => api.deleteDisplaySession(d.code));
                  }}
                >
                  Remove
                </Button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {qr && (
        <section className="mt-8 max-w-2xl rounded-2xl border border-[var(--nx-line)] bg-white p-5 text-center">
          <h2 className="font-display text-xl">{qr.title}</h2>
          <div className="mt-4 flex justify-center">
            <QRCodeSVG value={qr.url} size={220} level="M" marginSize={4} />
          </div>
          <p className="mt-2 text-sm text-[var(--nx-muted)]">{qr.note}</p>
          <p className="mt-2 break-all text-xs">
            <a className="underline" href={qr.url} target="_blank" rel="noreferrer">
              {qr.url}
            </a>
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={async () => setMsg((await copyText(qr.url)) ? "Link copied." : "Could not copy the link.")}
            >
              Copy link
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setQr(null)}>
              Done
            </Button>
          </div>
        </section>
      )}

      <CashierPin hasPin={hasPin} busy={busy} run={run} />

      <section className="mt-10 max-w-2xl">
        <h2 className="font-display text-2xl">Logged in now</h2>
        <ul className="mt-4 space-y-3">
          {devices.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                <span className="font-medium">
                  {d.label} · {d.role}
                  {d.current ? " · this one" : ""}
                </span>
                <span className="block text-[var(--nx-muted)]">
                  last used {formatDateTime(d.lastSeenAt)}
                  {d.smsLastSeenAt ? ` · reads bank SMS, last ${formatDateTime(d.smsLastSeenAt)}` : ""}
                </span>
              </span>
              {!d.current && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (window.confirm(`Log out ${d.label}?`)) void run(() => api.removeDevice(d.id));
                  }}
                >
                  Log out
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <ChangePassword busy={busy} run={run} />
    </div>
  );
}

type Run = (task: () => Promise<unknown>, done?: string) => Promise<boolean>;

function CashierPin({ hasPin, busy, run }: { hasPin: boolean; busy: boolean; run: Run }) {
  const [pin, setPin] = useState("");
  return (
    <section className="mt-10 max-w-2xl">
      <h2 className="font-display text-2xl">Cashier PIN</h2>
      <p className="mt-1 text-sm text-[var(--nx-muted)]">
        A cashier can sell, confirm and print. They cannot see costs or reports, or change the UPI ID,
        shops or backup.
      </p>
      <form
        className="mt-4 flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => api.setCashierPin(pin), "Cashier PIN saved. Cashiers must log in again.")) setPin("");
        }}
      >
        <label className="text-sm font-medium">
          {hasPin ? "New PIN" : "PIN"} (6 digits or more)
          <Input
            className="mt-1.5 w-48"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            minLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            required
          />
        </label>
        <Button disabled={busy}>Save PIN</Button>
        {hasPin && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              if (window.confirm("Remove the cashier login? All cashiers are logged out."))
                void run(() => api.setCashierPin(null), "Cashier login removed.");
            }}
          >
            Remove
          </Button>
        )}
      </form>
    </section>
  );
}

function ChangePassword({ busy, run }: { busy: boolean; run: Run }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  return (
    <section className="mt-10 max-w-2xl">
      <h2 className="font-display text-2xl">Owner password</h2>
      <form
        className="mt-4 flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => api.changePassword(current, next), "Password changed. Other owner devices are logged out.")) {
            setCurrent("");
            setNext("");
          }
        }}
      >
        <label className="text-sm font-medium">
          Current password
          <Input
            className="mt-1.5"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
        </label>
        <label className="text-sm font-medium">
          New password
          <Input
            className="mt-1.5"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            required
          />
        </label>
        <Button disabled={busy}>Change</Button>
      </form>
    </section>
  );
}
