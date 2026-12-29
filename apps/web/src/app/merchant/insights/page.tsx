"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Insights, type InsightsSettings } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const PROVIDERS: Array<{ id: InsightsSettings["provider"]; label: string }> = [
  { id: "openai", label: "OpenAI" },
  { id: "gemini", label: "Gemini" },
  { id: "groq", label: "Groq" },
];

export default function InsightsPage() {
  const [insights, setInsights] = useState<Insights | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [provider, setProvider] = useState<InsightsSettings["provider"]>("openai");
  const [apiKey, setApiKey] = useState("");
  const [saved, setSaved] = useState<string | null>(null);

  const apply = (next: Insights) => {
    setInsights(next);
    setEnabled(next.settings.enabled);
    setProvider(next.settings.provider);
  };

  const load = useCallback(async (refresh = false) => {
    const r = await api.insights(undefined, refresh);
    apply(r.insights);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e.message));
    const onChange = () => load().catch(() => undefined);
    window.addEventListener("nx-shop-changed", onChange);
    return () => window.removeEventListener("nx-shop-changed", onChange);
  }, [load]);

  async function saveSettings() {
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      await api.updateInsightsSettings({
        enabled,
        provider,
        apiKey: apiKey.trim() ? apiKey.trim() : undefined,
      });
      setApiKey("");
      await load(true);
      setSaved("Saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const ai = insights?.ai;
  const settings = insights?.settings;

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold">Insights</h1>
      <p className="mt-2 max-w-2xl text-[var(--nx-muted)]">
        What your own sales and stock from the last 30 days show for the active shop.
      </p>
      {error && <p className="mt-3 text-sm text-[#9B2C2C]">{error}</p>}

      <section className="nx-card mt-8 max-w-2xl p-5">
        <h2 className="font-display text-xl">Live AI insights</h2>
        <p className="mt-2 text-sm text-[var(--nx-muted)]">
          Off until this shop turns them on and saves a provider key. NXPayment does not call a model before that.
        </p>
        <label className="mt-4 flex items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[var(--nx-accent)]"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          Use live AI insights
        </label>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Provider
            <select
              className="mt-1.5 flex h-11 w-full rounded-xl border border-[var(--nx-line)] bg-white px-3 font-normal"
              value={provider}
              onChange={(e) => setProvider(e.target.value as InsightsSettings["provider"])}
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Provider key
            <Input
              className="mt-1.5"
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={settings?.keySet ? `Saved · ends ${settings.keyLast4 ?? ""}` : "Paste the key"}
            />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button type="button" disabled={busy} onClick={() => void saveSettings()}>
            {busy ? "Saving…" : "Save"}
          </Button>
          {settings?.ready && (
            <Button type="button" variant="outline" disabled={busy} onClick={() => load(true).catch((e) => setError(e.message))}>
              Refresh live insights
            </Button>
          )}
          {saved && <span className="text-sm text-[var(--nx-muted)]">{saved}</span>}
        </div>
      </section>

      {ai && (
        <section className="mt-8" data-testid="ai-insights">
          {ai.state === "off" && (
            <p className="nx-card max-w-2xl p-5 text-sm text-[var(--nx-muted)]" data-testid="ai-insights-off">
              {ai.message}
            </p>
          )}
          {ai.state === "error" && <p className="mt-2 text-sm text-[#9B2C2C]">{ai.message}</p>}
          {ai.state === "live" && (
            <>
              <h2 className="font-display text-2xl">Live suggestions</h2>
              <p className="mt-1 text-sm text-[var(--nx-muted)]">{ai.message}</p>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {ai.items.map((item) => (
                  <article key={item.id} className="nx-card p-4">
                    <p className="text-xs uppercase tracking-wider text-[var(--nx-muted)]">
                      {item.kind === "watch" ? "Watch" : "Do next"}
                    </p>
                    <h3 className="font-display mt-2 text-xl">{item.title}</h3>
                    <p className="mt-2 text-sm text-[var(--nx-muted)]">{item.detail}</p>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {insights && (
        <>
          <h2 className="font-display mt-10 text-2xl">Patterns</h2>
          <ul className="mt-4 space-y-3">
            {insights.patterns.map((p) => (
              <li key={p.id} className="nx-card p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-medium">{p.title}</p>
                  {p.metric && <span className="text-sm text-[var(--nx-accent)]">{p.metric}</span>}
                </div>
                <p className="mt-1 text-sm text-[var(--nx-muted)]">{p.detail}</p>
              </li>
            ))}
          </ul>

          <h2 className="font-display mt-10 text-2xl">Suggestions</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {insights.recommendations.map((r) => (
              <article key={r.id} className="nx-card p-4">
                <p className="text-xs uppercase tracking-wider text-[var(--nx-muted)]">
                  {r.kind === "focus" ? "Do more" : "Do less"}
                </p>
                <h3 className="font-display mt-2 text-xl">{r.title}</h3>
                <p className="mt-2 text-sm text-[var(--nx-muted)]">{r.reason}</p>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
