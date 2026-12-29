"use client";

import { useState } from "react";
import { formatInr } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const NOTES = [2000, 500, 200, 100, 50, 20, 10] as const;
const COINS = [5, 2, 1] as const;
const DENOMS = [...NOTES, ...COINS];
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"] as const;

type Counts = Partial<Record<(typeof DENOMS)[number], number>>;

export function rupeesToPaise(text: string): number | null {
  if (!text || text === ".") return null;
  if (!/^\d+(\.\d{0,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

function paiseToTender(paise: number): string {
  if (paise <= 0) return paise === 0 ? "0" : "";
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

function countsTotalPaise(counts: Counts): number {
  return DENOMS.reduce((sum, n) => sum + n * (counts[n] ?? 0), 0) * 100;
}

export function CashTender(props: {
  billPaise: number;
  tender: string;
  setTender: (value: string) => void;
  changePaise: number | null;
  short: boolean;
  busy: boolean;
  onConfirm: () => void;
}) {
  const [counts, setCounts] = useState<Counts>({});
  const [manual, setManual] = useState(false);

  const applyTyped = (value: string) => {
    setManual(true);
    setCounts({});
    props.setTender(value);
  };

  const addDenom = (n: (typeof DENOMS)[number]) => {
    const next = { ...counts, [n]: (counts[n] ?? 0) + 1 };
    setCounts(next);
    if (manual) {
      const current = rupeesToPaise(props.tender) ?? 0;
      props.setTender(paiseToTender(current + n * 100));
      return;
    }
    props.setTender(paiseToTender(countsTotalPaise(next)));
  };

  const removeDenom = (n: (typeof DENOMS)[number]) => {
    const have = counts[n] ?? 0;
    if (have <= 0) return;
    const next = { ...counts, [n]: have - 1 };
    setCounts(next);
    if (manual) {
      const current = rupeesToPaise(props.tender) ?? 0;
      props.setTender(paiseToTender(Math.max(0, current - n * 100)));
      return;
    }
    const total = countsTotalPaise(next);
    props.setTender(total === 0 ? "" : paiseToTender(total));
  };

  const press = (key: (typeof KEYS)[number]) => {
    if (key === "⌫") {
      applyTyped(props.tender.slice(0, -1));
      return;
    }
    if (key === ".") {
      if (props.tender.includes(".")) return;
      applyTyped(props.tender ? `${props.tender}.` : "0.");
      return;
    }
    const next = props.tender === "0" ? key : `${props.tender}${key}`;
    if (!/^\d+(\.\d{0,2})?$/.test(next)) return;
    applyTyped(next);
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
          if (next === "" || /^\d+(\.\d{0,2})?$/.test(next)) applyTyped(next);
        }}
        placeholder="0"
        autoComplete="off"
      />
      <p className="mt-3 text-sm text-[var(--nx-muted)]">Tap a note or coin for each one the customer gave.</p>
      <Button
        type="button"
        variant="outline"
        className="mt-2 w-full"
        onClick={() => applyTyped((props.billPaise / 100).toFixed(2))}
      >
        Exact
      </Button>
      <DenomGroup title="Notes" values={NOTES} counts={counts} onAdd={addDenom} onRemove={removeDenom} />
      <DenomGroup title="Coins" values={COINS} counts={counts} onAdd={addDenom} onRemove={removeDenom} />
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
      <Button
        type="button"
        size="lg"
        className="mt-5 w-full"
        disabled={props.busy || props.short || props.changePaise == null}
        onClick={props.onConfirm}
      >
        {props.busy ? "Recording…" : "Confirm cash"}
      </Button>
    </div>
  );
}

function DenomGroup(props: {
  title: string;
  values: readonly (typeof DENOMS)[number][];
  counts: Counts;
  onAdd: (n: (typeof DENOMS)[number]) => void;
  onRemove: (n: (typeof DENOMS)[number]) => void;
}) {
  return (
    <div className="mt-3">
      <p className="text-xs uppercase tracking-wider text-[var(--nx-muted)]">{props.title}</p>
      <div className="mt-2 grid gap-2">
        {props.values.map((n) => {
          const count = props.counts[n] ?? 0;
          return (
            <div
              key={n}
              className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-md border border-[var(--nx-line)] px-2 py-1.5"
            >
              <Button
                type="button"
                variant={count > 0 ? "secondary" : "outline"}
                className="h-11 justify-start px-3"
                onClick={() => props.onAdd(n)}
              >
                ₹{n}
                {count > 0 ? ` × ${count}` : ""}
              </Button>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={`Remove one ₹${n}`}
                  disabled={count <= 0}
                  onClick={() => props.onRemove(n)}
                >
                  −
                </Button>
                <span className="w-8 text-center font-medium" aria-label={`₹${n} count`}>
                  {count}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={`Add one ₹${n}`}
                  onClick={() => props.onAdd(n)}
                >
                  +
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
