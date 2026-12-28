"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { LOGIN_REQUIRED, api, type AuthStatus, type Role } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const RoleContext = createContext<Role>("cashier");
export const useRole = () => useContext(RoleContext);

/** Shows the merchant pages only to someone who is logged in. The API makes the real check. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await api.authStatus());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
    window.addEventListener(LOGIN_REQUIRED, refresh);
    return () => window.removeEventListener(LOGIN_REQUIRED, refresh);
  }, [refresh]);

  if (error && !status) {
    return (
      <Panel title="NXPayment is not answering">
        <p className="text-[var(--nx-muted)]">{error}</p>
        <Button className="mt-5" onClick={refresh}>
          Try again
        </Button>
      </Panel>
    );
  }
  if (!status) return <p className="px-5 pt-10 text-center text-[var(--nx-muted)]">Loading…</p>;
  if (!status.claimed) return <FirstPassword status={status} onDone={refresh} />;
  if (!status.role) return <Login onDone={refresh} />;
  return (
    <RoleContext.Provider value={status.role}>
      {children}
    </RoleContext.Provider>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-4 pb-16 pt-6 sm:px-5">
      <h1 className="font-display text-3xl font-semibold">{title}</h1>
      <div className="mt-3">{children}</div>
    </div>
  );
}

function FirstPassword({ status, onDone }: { status: AuthStatus; onDone: () => Promise<void> }) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [setupCode, setSetupCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!status.canClaim) {
    return (
      <Panel title="Not set up yet">
        <p className="text-[var(--nx-muted)]">
          Set the owner password on the computer that runs NXPayment first. Then come back to this
          device and log in.
        </p>
      </Panel>
    );
  }

  return (
    <Panel title="Set your owner password">
      <p className="text-[var(--nx-muted)]">
        Only people with this password can confirm payments or change where money goes. Your existing
        sales and settings stay as they are.
      </p>
      <form
        className="mt-6 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (password !== again) return setError("The two passwords are not the same.");
          setBusy(true);
          setError(null);
          try {
            await api.claim({ password, setupCode: setupCode || undefined });
            await onDone();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {status.needsSetupCode && (
          <label className="block text-sm font-medium">
            Setup code from the server log
            <Input className="mt-1.5" value={setupCode} onChange={(e) => setSetupCode(e.target.value)} required />
          </label>
        )}
        <label className="block text-sm font-medium">
          New password (8 characters or more)
          <Input
            className="mt-1.5"
            type="password"
            autoComplete="new-password"
            minLength={8}
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        <label className="block text-sm font-medium">
          Same password again
          <Input
            className="mt-1.5"
            type="password"
            autoComplete="new-password"
            value={again}
            onChange={(e) => setAgain(e.target.value)}
            required
          />
        </label>
        {error && <p className="text-sm text-[#9B2C2C]">{error}</p>}
        <Button size="lg" className="w-full" disabled={busy}>
          {busy ? "Saving…" : "Set password"}
        </Button>
      </form>
    </Panel>
  );
}

function Login({ onDone }: { onDone: () => Promise<void> }) {
  const [secret, setSecret] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <Panel title="Log in">
      <form
        className="mt-4 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api.login(secret);
            await onDone();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block text-sm font-medium">
          Owner password or cashier PIN
          <Input
            className="mt-1.5"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            required
          />
        </label>
        {error && <p className="text-sm text-[#9B2C2C]">{error}</p>}
        <Button size="lg" className="w-full" disabled={busy}>
          {busy ? "Checking…" : "Log in"}
        </Button>
        <p className="text-sm text-[var(--nx-muted)]">
          Forgot the owner password? On the shop computer, run <code>npm run reset-login</code> in the
          NXPayment folder. Sales data is kept.
        </p>
      </form>
    </Panel>
  );
}
