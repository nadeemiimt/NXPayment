"use client";

import { api, type AutoConfirmStatus } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ToggleRow } from "@/components/setup/fields";
import { SecretForm } from "@/components/setup/secret-form";
import type { RunChange } from "@/components/setup/auto-confirm-setup";

export function WhatsAppSetup({ status, run }: { status: AutoConfirmStatus; run: RunChange }) {
  const { whatsapp, settings } = status;

  return (
    <section className="mt-10 border-t border-[var(--nx-mist)] pt-8" data-testid="whatsapp">
      <h2 className="font-display text-xl font-semibold">WhatsApp</h2>
      <p className="mt-1 text-sm text-[var(--nx-muted)]">
        You can already send a payment from Confirm with your own WhatsApp. Connect a WhatsApp
        Business account to send the QR directly and to check customers&apos; numbers.
      </p>
      <div className="mt-4 space-y-3">
        {whatsapp.connected && (
          <div className="flex items-center justify-between gap-3 rounded-md border border-[var(--nx-mist)] px-3 py-3 text-sm">
            <span>
              Connected
              {whatsapp.tokenLast4 && (
                <span className="text-[var(--nx-muted)]"> · token ends in {whatsapp.tokenLast4}</span>
              )}
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => run(api.disconnectWhatsApp, "WhatsApp is disconnected.")}
            >
              Disconnect
            </Button>
          </div>
        )}
        <details className="rounded-md border border-[var(--nx-mist)] px-3 py-3 text-sm">
          <summary className="cursor-pointer font-medium">
            {whatsapp.connected ? "Change WhatsApp details" : "Connect WhatsApp Business"}
          </summary>
          <SecretForm
            fields={[
              { name: "token", label: "Access token", secret: true, optional: whatsapp.connected },
              { name: "phoneId", label: "Phone number ID", optional: whatsapp.connected },
              {
                name: "templateName",
                label: "Code template name (optional)",
                optional: true,
                placeholder: whatsapp.templateName,
              },
              {
                name: "templateLang",
                label: "Template language (optional)",
                optional: true,
                placeholder: whatsapp.templateLang,
              },
            ]}
            submitLabel="Check and save"
            onSubmit={(v) => run(() => api.connectWhatsApp(v), "WhatsApp is connected.")}
          />
        </details>
        <ToggleRow
          label="Check the customer's number before checkout"
          hint={
            whatsapp.connected
              ? "Customers enter a code sent to their WhatsApp"
              : "Connect WhatsApp Business first"
          }
          checked={settings.phoneCheck && whatsapp.connected}
          onChange={(on) => run(() => api.updateAutoConfirm({ phoneCheck: on }))}
        />
      </div>
    </section>
  );
}
