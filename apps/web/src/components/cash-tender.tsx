"use client";

import { formatInr } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const NOTES = [10, 20, 50, 100, 200, 500, 2000];
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"] as const;

export function rupeesToPaise(text: string): number | null {
  if (!text || text === ".") return null;
  if (!/^\d+(\.\d{0,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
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
  const press = (key: (typeof KEYS)[number]) => {
    if (key === "⌫") {
      props.setTender(props.tender.slice(0, -1));
      return;
    }
    if (key === ".") {
      if (props.tender.includes(".")) return;
      props.setTender(props.tender ? `${props.tender}.` : "0.");
      return;
    }
    const next = props.tender === "0" ? key : `${props.tender}${key}`;
    if (!/^\d+(\.\d{0,2})?$/.test(next)) return;
    props.setTender(next);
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
          if (next === "" || /^\d+(\.\d{0,2})?$/.test(next)) props.setTender(next);
        }}
        placeholder="0"
        autoComplete="off"
      />
      <div className="mt-3 grid grid-cols-4 gap-2">
        <Button type="button" variant="outline" onClick={() => props.setTender((props.billPaise / 100).toFixed(2))}>
          Exact
        </Button>
        {NOTES.map((n) => (
          <Button key={n} type="button" variant="outline" onClick={() => props.setTender(String(n))}>
            ₹{n}
          </Button>
        ))}
      </div>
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
