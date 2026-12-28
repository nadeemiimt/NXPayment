"use client";

import { useCallback, useEffect, useState } from "react";
import {
  api,
  type AgentKeyPublic,
  type MerchantConfig,
} from "@/lib/api";
import { copyText, formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AutoConfirmSetup } from "@/components/setup/auto-confirm-setup";

export default function OnboardingPage() {
  const [form, setForm] = useState({
    primaryVpa: "",
    displayName: "",
    brandName: "",
    webhookUrl: "",
  });
  const [saved, setSaved] = useState<MerchantConfig | null>(null);
  const [agentsEnabled, setAgentsEnabled] = useState(false);
  const [hasActiveKey, setHasActiveKey] = useState(false);
  const [keys, setKeys] = useState<AgentKeyPublic[]>([]);
  const [freshApiKey, setFreshApiKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshExtras = useCallback(async () => {
    const a = await api.getAgents();
    setAgentsEnabled(a.agentsEnabled);
    setHasActiveKey(a.hasActiveKey);
    setKeys(a.keys);
  }, []);

  useEffect(() => {
    const load = api.getConfig().then((r) => {
      setSaved(r.config);
      setForm({
        primaryVpa: r.config.upiIdReady ? r.config.primaryVpa : "",
        displayName: r.config.displayName,
        brandName: r.config.brandName,
        webhookUrl: r.config.webhookUrl ?? "",
      });
    });
    Promise.all([load, refreshExtras()]).catch((e) => setError(e.message));
  }, [refreshExtras]);

  async function save() {
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const { config } = await api.updateConfig({
        primaryVpa: form.primaryVpa,
        displayName: form.displayName,
        brandName: form.brandName,
        webhookUrl: form.webhookUrl || null,
      });
      setSaved(config);
      window.dispatchEvent(new Event("nx-shop-changed"));
      setMessage("Saved. Try a ₹1 payment from Home and check that it reaches your bank.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setLoading(false);
    }
  }

  async function toggleAgents(on: boolean) {
    setError(null);
    try {
      await api.setAgentsEnabled(on);
      setAgentsEnabled(on);
      if (!on) {
        setFreshApiKey(null);
        await api.revokeAllAgentKeys();
      }
      await refreshExtras();
      setMessage(on ? "Shopping agents are on." : "Shopping agents are off and their keys no longer work.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    }
  }

  async function createKey() {
    setError(null);
    try {
      const res = await api.createAgentKey();
      setFreshApiKey(res.apiKey);
      setAgentsEnabled(true);
      await refreshExtras();
      setMessage("API key created — copy it now. It will not be shown again.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create key");
    }
  }

  async function revokeKey(id: string) {
    try {
      await api.revokeAgentKey(id);
      setFreshApiKey(null);
      await refreshExtras();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke the key");
    }
  }

  return (
    <div className="max-w-lg pb-16">
      <h1 className="font-display text-3xl font-semibold">Go-live setup</h1>
      <p className="mt-2 text-[var(--nx-muted)]">
        Add the UPI ID that should receive the money, then your shop name.
      </p>

      <fieldset className="mt-8 space-y-4" disabled={!saved}>
        <Field label="Your UPI ID">
          <Input
            value={form.primaryVpa}
            onChange={(e) => setForm({ ...form, primaryVpa: e.target.value })}
            placeholder="shop@upi"
          />
        </Field>
        <Field label="Shop name (customers see this when they pay)">
          <Input
            value={form.displayName}
            onChange={(e) => setForm({ ...form, displayName: e.target.value })}
          />
        </Field>
        <Field label="Brand name">
          <Input
            value={form.brandName}
            onChange={(e) => setForm({ ...form, brandName: e.target.value })}
          />
        </Field>
        <Field label="Webhook URL (optional)">
          <Input
            value={form.webhookUrl}
            onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })}
            placeholder="https://your.store/hooks/nxpayment"
          />
        </Field>
        {saved?.webhookUrl && (
          <WebhookSecret example={saved.webhookSecretIsExample} unreadable={saved.webhookSecretUnreadable} />
        )}
        {error && <p className="text-sm text-[#9B2C2C]">{error}</p>}
        {message && <p className="text-sm text-[var(--nx-accent)]">{message}</p>}
        <Button size="lg" disabled={loading} onClick={save}>
          {loading ? "Saving…" : "Save & continue"}
        </Button>
      </fieldset>

      <section className="mt-10 border-t border-[var(--nx-mist)] pt-8">
        <h2 className="font-display text-xl font-semibold">Shopping agents</h2>
        <p className="mt-1 text-sm text-[var(--nx-muted)]">
          Let AI agents browse your catalog and create UPI payments. One switch, one key.
        </p>
        <div className="mt-4 space-y-3">
          <ToggleRow
            label="Allow shopping agents"
            hint="Off by default"
            checked={agentsEnabled}
            onChange={toggleAgents}
          />
          {agentsEnabled && (
            <div className="rounded-md bg-[var(--nx-mist)] p-4 text-sm">
              {freshApiKey ? (
                <div className="space-y-2">
                  <p className="font-medium text-[var(--nx-ink)]">Copy your API key now</p>
                  <code className="block break-all rounded bg-[var(--nx-paper)] p-2 text-xs">
                    {freshApiKey}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => copyText(freshApiKey)}
                  >
                    Copy
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" onClick={createKey}>
                    {hasActiveKey ? "Rotate API key" : "Create API key"}
                  </Button>
                  {hasActiveKey && (
                    <span className="text-xs text-[var(--nx-muted)]">
                      Active key prefix{" "}
                      {keys.find((k) => k.active)?.keyPrefix ?? "nxp_agent_…"}…
                    </span>
                  )}
                </div>
              )}
              {keys
                .filter((k) => k.active)
                .map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    className="mt-3 text-xs text-[#9B2C2C] underline"
                    onClick={() => revokeKey(k.id)}
                  >
                    Revoke key
                  </button>
                ))}
            </div>
          )}
        </div>
      </section>

      <AutoConfirmSetup />

      {saved && (
        <p className="mt-6 text-xs text-[var(--nx-muted)]">
          A payment stays open for {Math.round(saved.paymentTtlMs / 60_000)} minutes. Last saved{" "}
          {formatDateTime(saved.updatedAt)}.
        </p>
      )}
    </div>
  );
}

/** The other system checks this secret to know a webhook really came from this shop. */
function WebhookSecret({ example, unreadable }: { example: boolean; unreadable?: boolean }) {
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = (get: () => Promise<{ secret: string }>) =>
    get()
      .then((r) => setSecret(r.secret))
      .catch((e) => setError(e.message));

  return (
    <div className="rounded-md bg-[var(--nx-mist)] p-3 text-sm">
      {unreadable && (
        <p className="mb-2 text-[#9B2C2C]">
          The signing key could not be read. Restore the key file next to the database, or set SECRETS_KEY, then
          start again.
        </p>
      )}
      {example && !secret && !unreadable && (
        <p className="mb-2 text-[#9B2C2C]">
          Your webhook uses the public example secret, so anyone could fake it. Make a new one and update
          your store.
        </p>
      )}
      {secret && <code className="mb-2 block break-all text-xs">{secret}</code>}
      {error && <p className="mb-2 text-[#9B2C2C]">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => load(api.getWebhookSecret)}>
          Show webhook secret
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            if (window.confirm("Make a new secret? Your store must be updated with it.")) void load(api.rotateWebhookSecret);
          }}
        >
          Make new
        </Button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-md border border-[var(--nx-mist)] px-3 py-3">
      <span>
        <span className="block text-sm font-medium text-[var(--nx-ink)]">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-[var(--nx-muted)]">{hint}</span>}
      </span>
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 accent-[var(--nx-accent)]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
