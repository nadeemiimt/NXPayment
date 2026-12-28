"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, type AutoConfirmStatus } from "@/lib/api";
import { ToggleRow } from "@/components/setup/fields";
import { BankAlerts } from "@/components/setup/bank-alerts";
import { SecretForm } from "@/components/setup/secret-form";
import { WhatsAppSetup } from "@/components/setup/whatsapp-setup";

/** Runs a change, shows its result, and reports whether it worked. */
export type RunChange = (change: () => Promise<AutoConfirmStatus>, done?: string) => Promise<boolean>;

function readGmailResult(): { ok: boolean; text: string } | null {
  const params = new URLSearchParams(window.location.search);
  const result = params.get("gmail");
  if (!result) return null;
  window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  return result === "connected"
    ? { ok: true, text: "Gmail is connected." }
    : { ok: false, text: `Gmail was not connected. ${params.get("reason") ?? ""}`.trim() };
}

export function AutoConfirmSetup() {
  const [status, setStatus] = useState<AutoConfirmStatus | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api
      .getAutoConfirm()
      .then((next) => {
        setStatus(next);
        setMessage(readGmailResult());
        if (window.location.hash === "#auto-confirm") {
          requestAnimationFrame(() => top.current?.scrollIntoView());
        }
      })
      .catch((err: Error) => setMessage({ ok: false, text: err.message }));

    // The desktop app connects Gmail in the normal browser, so look again on return.
    const refresh = () => api.getAutoConfirm().then(setStatus).catch(() => undefined);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  const run: RunChange = useCallback(async (change, done) => {
    setMessage(null);
    try {
      setStatus(await change());
      if (done) setMessage({ ok: true, text: done });
      return true;
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "That did not work" });
      return false;
    }
  }, []);

  const set = (body: Parameters<typeof api.updateAutoConfirm>[0]) =>
    run(() => api.updateAutoConfirm(body));

  return (
    <div id="auto-confirm" ref={top} className="scroll-mt-4">
      <section className="mt-10 border-t border-[var(--nx-mist)] pt-8">
        <h2 className="font-display text-xl font-semibold">Auto-confirm</h2>
        <p className="mt-1 text-sm text-[var(--nx-muted)]">
          Confirms a payment when your bank reports the money. If two payments could match, it
          waits for you. You can always confirm by hand.
        </p>
        {message && (
          <p
            role="status"
            className={`sticky top-2 z-10 mt-3 rounded-md border bg-[var(--nx-paper)] px-3 py-2 text-sm ${
              message.ok
                ? "border-[var(--nx-accent)] text-[var(--nx-accent)]"
                : "border-[#9B2C2C] text-[#9B2C2C]"
            }`}
          >
            {message.text}
          </p>
        )}
        {status && <BankAlerts status={status} run={run} />}
      </section>

      {status && (
        <>
          <WhatsAppSetup status={status} run={run} />

          <section className="mt-10 border-t border-[var(--nx-mist)] pt-8">
            <h2 className="font-display text-xl font-semibold">Checkout options</h2>
            <div className="mt-4 space-y-3">
              <ToggleRow
                label="One payment at a time"
                hint="Warns before a second payment starts while one is waiting"
                checked={status.settings.onePaymentAtATime}
                onChange={(on) => set({ onePaymentAtATime: on })}
              />
              <ToggleRow
                label="Hide NXPayment branding"
                hint="Customers see only your brand name at checkout"
                checked={status.settings.hideNxChrome}
                onChange={(on) => set({ hideNxChrome: on })}
              />
              <details className="rounded-md border border-[var(--nx-mist)] px-3 py-3 text-sm">
                <summary className="cursor-pointer font-medium">
                  Webhook signing secret
                  {status.webhookSecret.last4 && (
                    <span className="ml-2 font-normal text-[var(--nx-muted)]">
                      saved, ends in {status.webhookSecret.last4}
                    </span>
                  )}
                </summary>
                <SecretForm
                  fields={[{ name: "secret", label: "New secret (16 characters or more)", secret: true }]}
                  submitLabel="Replace secret"
                  onSubmit={(v) => run(() => api.saveWebhookSecret(v.secret!), "Webhook secret replaced.")}
                />
              </details>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
