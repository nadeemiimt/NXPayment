"use client";

import type { ChartPoint } from "@/lib/api";

export function SimpleBarChart({
  title,
  points,
  formatValue,
  labelEvery = 1,
}: {
  title: string;
  points: ChartPoint[];
  formatValue?: (n: number) => string;
  /** Show every nth label when there are too many to fit. */
  labelEvery?: number;
}) {
  const max = Math.max(1, ...points.map((p) => p.value));
  const fmt = formatValue ?? ((n: number) => String(n));

  return (
    <div>
      <h3 className="font-display text-lg">{title}</h3>
      <div className="mt-4 flex h-40 gap-1">
        {points.map((p, i) => (
          <div key={p.key} className="flex h-full min-w-0 flex-1 flex-col gap-1">
            <div className="flex min-h-0 flex-1 items-end justify-center">
              <div
                className="w-full max-w-24 rounded-t bg-[var(--nx-accent)]/80 transition-all"
                style={{ height: `${Math.max(2, (p.value / max) * 100)}%` }}
                title={`${p.label}: ${fmt(p.value)}`}
              />
            </div>
            <span className="h-4 whitespace-nowrap text-center text-[10px] text-[var(--nx-muted)]">
              {i % labelEvery === 0 ? p.label : ""}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
