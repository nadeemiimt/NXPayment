"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, type InventoryItem } from "@/lib/api";
import { formatInr } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type BillLine = {
  item: InventoryItem;
  qty: string;
};

function qtyNumber(line: BillLine): number | null {
  const n = Number(line.qty);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (line.item.saleMode !== "weight" && !Number.isInteger(n)) return null;
  return n;
}

export function billLinesReady(lines: BillLine[]): Array<{ itemId: string; qty: number }> | null {
  if (lines.length === 0) return [];
  const ready: Array<{ itemId: string; qty: number }> = [];
  for (const line of lines) {
    const qty = qtyNumber(line);
    if (qty == null) return null;
    ready.push({ itemId: line.item.id, qty });
  }
  return ready;
}

export function ItemBill(props: {
  lines: BillLine[];
  setLines: (lines: BillLine[]) => void;
  totalPaise: number | null;
  quoteError: string | null;
  disabled?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [catalog, setCatalog] = useState<InventoryItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async (q: string) => {
    try {
      const page = await api.listInventory({ pageSize: 8, q: q.trim() || undefined });
      setCatalog(page.items);
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(search), 150);
    return () => clearTimeout(t);
  }, [load, search]);

  function add(item: InventoryItem) {
    const existing = props.lines.find((l) => l.item.id === item.id);
    if (existing) {
      const next = Number(existing.qty);
      const bump = item.saleMode === "weight" ? (Number.isFinite(next) ? next : 0) + 1 : (Number.isInteger(next) ? next : 0) + 1;
      props.setLines(props.lines.map((l) => (l.item.id === item.id ? { ...l, qty: String(bump) } : l)));
      return;
    }
    props.setLines([...props.lines, { item, qty: "1" }]);
  }

  function setQty(id: string, qty: string) {
    props.setLines(props.lines.map((l) => (l.item.id === id ? { ...l, qty } : l)));
  }

  function bump(id: string, delta: number) {
    props.setLines(
      props.lines.map((l) => {
        if (l.item.id !== id) return l;
        const n = Number(l.qty);
        const next = (Number.isFinite(n) ? n : 0) + delta;
        if (l.item.saleMode === "weight") return { ...l, qty: next > 0 ? String(next) : l.qty };
        return { ...l, qty: String(Math.max(1, Math.round(next))) };
      })
    );
  }

  return (
    <div className="mt-4">
      <p className="text-sm font-medium">Items</p>
      <label className="mt-1.5 block text-sm">
        <span className="sr-only">Search items</span>
        <Input
          className="h-12"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search or pick an item"
          aria-label="Search items"
          disabled={props.disabled}
        />
      </label>
      {loadError && <p className="mt-2 text-sm text-[#9B2C2C]">{loadError}</p>}
      {loaded && catalog.length === 0 && !loadError && (
        <p className="mt-2 text-sm text-[var(--nx-muted)]">
          {search.trim() ? "No item matches that search." : "No items in inventory yet."}{" "}
          <Link className="underline" href="/merchant/inventory">
            Open Inventory
          </Link>
        </p>
      )}
      {catalog.length > 0 && (
        <ul className="mt-2 divide-y divide-[var(--nx-line)] rounded-md border border-[var(--nx-line)]">
          {catalog.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{item.name}</p>
                <p className="text-xs text-[var(--nx-muted)]">
                  {item.unitPricePaise != null ? formatInr(item.unitPricePaise) : "No price"}
                  {item.saleMode === "weight" ? ` / ${item.weightUnit}` : " each"}
                  {" · "}
                  {item.saleMode === "weight" ? `${item.qtyDisplay ?? 0} ${item.weightUnit}` : item.qty} in stock
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={props.disabled || item.unitPricePaise == null}
                onClick={() => add(item)}
              >
                Add {item.name}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {props.lines.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-medium">Bill</p>
          <ul className="mt-2 space-y-2">
            {props.lines.map((line) => (
              <li
                key={line.item.id}
                className="rounded-md border border-[var(--nx-line)] px-3 py-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{line.item.name}</p>
                  <button
                    type="button"
                    className="text-sm underline"
                    disabled={props.disabled}
                    onClick={() => props.setLines(props.lines.filter((l) => l.item.id !== line.item.id))}
                  >
                    Remove {line.item.name}
                  </button>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={`Fewer ${line.item.name}`}
                    disabled={props.disabled}
                    onClick={() => bump(line.item.id, line.item.saleMode === "weight" ? -0.1 : -1)}
                  >
                    −
                  </Button>
                  <Input
                    className="h-11 w-24 text-center"
                    inputMode="decimal"
                    aria-label={`Quantity for ${line.item.name}`}
                    value={line.qty}
                    disabled={props.disabled}
                    onChange={(e) => setQty(line.item.id, e.target.value.replace(/[^\d.]/g, ""))}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={`More ${line.item.name}`}
                    disabled={props.disabled}
                    onClick={() => bump(line.item.id, line.item.saleMode === "weight" ? 0.1 : 1)}
                  >
                    +
                  </Button>
                  <span className="ml-auto text-sm text-[var(--nx-muted)]">
                    {line.item.saleMode === "weight" ? line.item.weightUnit : "pcs"}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {props.quoteError && <p className="mt-2 text-sm text-[#9B2C2C]">{props.quoteError}</p>}
          <p className="mt-3 flex items-baseline justify-between text-sm">
            <span className="font-medium">Bill total</span>
            <span className="font-display text-2xl" aria-label="Bill total">
              {props.totalPaise == null ? "—" : formatInr(props.totalPaise)}
            </span>
          </p>
        </div>
      )}
    </div>
  );
}
