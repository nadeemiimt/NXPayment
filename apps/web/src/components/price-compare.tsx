"use client";

import { useEffect, useState } from "react";
import {
  api,
  type InventoryItem,
  type PriceCompare,
  type PriceCompareSettings,
} from "@/lib/api";
import { formatInr } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function readDeviceLocation(): Promise<{ latitude: number; longitude: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 }
    );
  });
}

export function PriceCompareSetup({
  owner,
  onReady,
}: {
  owner: boolean;
  onReady?: (ready: boolean) => void;
}) {
  const [settings, setSettings] = useState<PriceCompareSettings | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const apply = (next: PriceCompareSettings) => {
    setSettings(next);
    setEnabled(next.enabled);
    onReady?.(next.ready);
  };

  useEffect(() => {
    api
      .getPriceCompareSettings()
      .then((r) => apply(r.settings))
      .catch((e) => setError(e.message));
  }, []);

  if (!owner) {
    if (settings?.ready) return null;
    return (
      <p className="mt-4 max-w-2xl text-sm text-[var(--nx-muted)]" data-testid="price-compare-off">
        Web price check is off. The owner turns it on and saves a Gemini key.
      </p>
    );
  }

  return (
    <section className="mt-6 max-w-2xl rounded-2xl border border-[var(--nx-line)] bg-white/60 p-5">
      <h2 className="font-display text-xl">Web price check</h2>
      <p className="mt-2 text-sm text-[var(--nx-muted)]">
        Off until this shop turns it on and saves a Gemini key. NXPayment does not look up public prices before that.
      </p>
      {error && <p className="mt-2 text-sm text-[#9B2C2C]">{error}</p>}
      <label className="mt-4 flex items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          className="h-4 w-4 accent-[var(--nx-accent)]"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        Compare selling prices with the public web
      </label>
      <label className="mt-4 block text-sm font-medium">
        Gemini key
        <Input
          className="mt-1.5"
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={settings?.keySet ? `Saved · ends ${settings.keyLast4 ?? ""}` : "Paste the key"}
        />
      </label>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            setSaved(null);
            try {
              const r = await api.updatePriceCompareSettings({
                enabled,
                apiKey: apiKey.trim() ? apiKey.trim() : undefined,
              });
              setApiKey("");
              apply(r.settings);
              setSaved("Saved.");
            } catch (e) {
              setError(e instanceof Error ? e.message : "Save failed");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Saving…" : "Save"}
        </Button>
        {saved && <span className="text-sm text-[var(--nx-muted)]">{saved}</span>}
      </div>
    </section>
  );
}

export function PriceComparePanel({
  item,
  onClose,
}: {
  item: InventoryItem;
  onClose: () => void;
}) {
  const [compare, setCompare] = useState<PriceCompare | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [askingLocation, setAskingLocation] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setAskingLocation(true);
    setError(null);
    (async () => {
      const settings = await api.getPriceCompareSettings();
      const location = settings.settings.ready ? await readDeviceLocation() : null;
      if (cancelled) return;
      setAskingLocation(false);
      const r = await api.compareItemPrice(item.id, location);
      if (!cancelled) setCompare(r.compare);
    })()
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not look up public prices.");
      })
      .finally(() => {
        if (!cancelled) {
          setAskingLocation(false);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [item.id]);

  const unit = compare?.unitLabel ?? (item.saleMode === "weight" ? item.weightUnit ?? "unit" : "piece");

  return (
    <section className="mt-6 max-w-3xl rounded-2xl border border-[var(--nx-line)] bg-white/60 p-5" data-testid="price-compare">
      <h2 className="font-display text-xl">Web prices for {item.name}</h2>
      {loading && (
        <p className="mt-2 text-sm text-[var(--nx-muted)]">
          {askingLocation ? "Asking for this device’s location…" : "Looking up public prices…"}
        </p>
      )}
      {error && <p className="mt-2 text-sm text-[#9B2C2C]">{error}</p>}
      {compare && (
        <>
          <p className="mt-2 text-sm">
            Your selling price{" "}
            <strong>
              {compare.shopPricePaise != null ? `${formatInr(compare.shopPricePaise)} per ${unit}` : "—"}
            </strong>
            .
          </p>
          {compare.state === "off" && (
            <p className="mt-3 text-sm text-[var(--nx-muted)]" data-testid="price-compare-off">
              {compare.message}
            </p>
          )}
          {compare.state === "error" && <p className="mt-3 text-sm text-[#9B2C2C]">{compare.message}</p>}
          {compare.state === "live" && (
            <>
              <p className="mt-3 text-sm" data-testid="price-compare-verdict">
                {compare.message}
              </p>
              {compare.prices.length > 0 && (
                <ul className="mt-3 space-y-2 text-sm">
                  {compare.prices.map((price) => (
                    <li key={`${price.source}-${price.pricePaise}-${price.title}`} className="flex flex-wrap justify-between gap-2 border-b border-[var(--nx-line)] pb-2">
                      <span>
                        <strong>{price.source}</strong>
                        <span className="text-[var(--nx-muted)]"> · {price.title}</span>
                      </span>
                      <span>{formatInr(price.pricePaise)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
      <Button className="mt-4" type="button" variant="ghost" onClick={onClose}>
        Close
      </Button>
    </section>
  );
}
