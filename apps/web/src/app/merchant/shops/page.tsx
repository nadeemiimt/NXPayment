"use client";

import { useCallback, useEffect, useState } from "react";
import {
  api,
  type BusinessType,
  type Location,
  type Shop,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const TYPES: Record<BusinessType, string> = {
  retail: "Retail",
  restaurant: "Restaurant / café",
  pharmacy: "Pharmacy",
  mall_kiosk: "Mall kiosk",
  supermarket: "Supermarket",
};

export default function ShopsPage() {
  const [shops, setShops] = useState<Shop[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [businessType, setBusinessType] = useState<BusinessType>("retail");
  const [vpa, setVpa] = useState("");
  const [locations, setLocations] = useState<Location[]>([]);
  const [locName, setLocName] = useState("");
  const [minMargin, setMinMargin] = useState("0");
  const [underMode, setUnderMode] = useState<"warn" | "block">("warn");
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api.listShops();
    setShops(r.shops);
    setActiveId(r.activeShopId);
    const active = r.shops.find((s) => s.id === r.activeShopId);
    if (active) {
      setMinMargin(String(active.minMarginPercent ?? 0));
      setUnderMode(active.underMarginMode ?? "warn");
    }
    if (r.activeShopId) {
      const loc = await api.listLocations(r.activeShopId);
      setLocations(loc.locations);
    }
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e.message));
    const onChange = () => load().catch(() => undefined);
    window.addEventListener("nx-shop-changed", onChange);
    return () => window.removeEventListener("nx-shop-changed", onChange);
  }, [load]);

  async function run(task: () => Promise<unknown>, done?: string) {
    setError(null);
    setMsg(null);
    try {
      await task();
      await load();
      window.dispatchEvent(new Event("nx-shop-changed"));
      if (done) setMsg(done);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold">Shops & locations</h1>
      <p className="mt-2 max-w-2xl text-[var(--nx-muted)]">
        Sales, stock and the counter display follow the active shop. Pharmacies also get pack size and expiry
        fields.
      </p>
      {error && <p className="mt-3 text-sm text-[#9B2C2C]">{error}</p>}
      {msg && <p className="mt-3 text-sm text-[var(--nx-accent)]">{msg}</p>}

      <form
        className="mt-8 grid max-w-2xl gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api.createShop({ name, businessType, vpaOverride: vpa.trim() || null });
            setName("");
            setVpa("");
          }, "Shop added.");
        }}
      >
        <Input
          required
          placeholder="Shop / outlet name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <select
          className="h-11 rounded-md border border-[var(--nx-line)] bg-white/80 px-3"
          value={businessType}
          onChange={(e) => setBusinessType(e.target.value as BusinessType)}
        >
          {Object.entries(TYPES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <Input
          className="sm:col-span-2"
          placeholder="Its own UPI ID (optional; otherwise the one in Setup)"
          value={vpa}
          onChange={(e) => setVpa(e.target.value)}
        />
        <Button type="submit">Add shop</Button>
      </form>

      <ul className="mt-8 space-y-3">
        {shops.map((s) => (
          <li
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--nx-line)] py-3"
          >
            <div>
              <p className="font-medium">
                {s.name}{" "}
                {s.isActive && (
                  <span className="text-xs text-[var(--nx-accent)]">active</span>
                )}
              </p>
              <p className="text-sm text-[var(--nx-muted)]">
                {TYPES[s.businessType]}
                {s.vpaOverride ? ` · ${s.vpaOverride}` : ""}
                {s.minMarginPercent ? ` · minimum margin ${s.minMarginPercent}%` : ""}
              </p>
            </div>
            <div className="flex gap-2">
              {!s.isActive && (
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  onClick={() => run(() => api.activateShop(s.id))}
                >
                  Make active
                </Button>
              )}
              {shops.length > 1 && (
                <Button
                  size="sm"
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Delete ${s.name}? Its past sales stay in reports.`))
                      void run(() => api.deleteShop(s.id));
                  }}
                >
                  Delete
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <h2 className="font-display mt-12 text-2xl">Loss guard for {shops.find((s) => s.id === activeId)?.name ?? "this shop"}</h2>
      <p className="mt-1 max-w-xl text-sm text-[var(--nx-muted)]">
        A sale below cost is always stopped. Below the minimum profit you choose, NXPayment warns or stops.
      </p>
      <form
        className="mt-4 flex max-w-xl flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!activeId) return;
          void run(
            () =>
              api.updateShop(activeId, {
                minMarginPercent: Number(minMargin),
                underMarginMode: underMode,
              }),
            "Loss guard saved."
          );
        }}
      >
        <label className="text-sm font-medium">
          Minimum profit (%)
          <Input
            className="mt-1.5 w-40"
            type="number"
            step="any"
            min={0}
            max={100}
            value={minMargin}
            onChange={(e) => setMinMargin(e.target.value)}
          />
        </label>
        <select
          aria-label="What to do below it"
          className="h-11 rounded-md border border-[var(--nx-line)] bg-white/80 px-3"
          value={underMode}
          onChange={(e) => setUnderMode(e.target.value as "warn" | "block")}
        >
          <option value="warn">Warn below this %</option>
          <option value="block">Stop below this %</option>
        </select>
        <Button type="submit">Save</Button>
      </form>

      <h2 className="font-display mt-12 text-2xl">Locations</h2>
      <form
        className="mt-4 flex max-w-md gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!activeId) return;
          void run(async () => {
            await api.createLocation({ name: locName, shopId: activeId });
            setLocName("");
          });
        }}
      >
        <Input
          required
          placeholder="Shelf, kitchen, storefront…"
          value={locName}
          onChange={(e) => setLocName(e.target.value)}
        />
        <Button type="submit">Add</Button>
      </form>
      <ul className="mt-4 space-y-2">
        {locations.map((l) => (
          <li key={l.id} className="flex items-center justify-between text-sm">
            <span>{l.name}</span>
            <button
              type="button"
              className="text-[var(--nx-muted)] underline"
              onClick={() => {
                if (window.confirm(`Remove ${l.name}? Items there stay in stock.`))
                  void run(() => api.deleteLocation(l.id));
              }}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
