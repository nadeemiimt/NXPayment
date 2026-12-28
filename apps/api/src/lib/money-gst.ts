/** GST math helpers — amounts in integer paise, rates in percent (e.g. 18). */

import { istDate, istMidnight } from "./ist.js";

export type GstSplitMode = "cgst_sgst" | "igst";
export type GstPriceMode = "inclusive" | "exclusive";

export interface GstBreakdown {
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  grossPaise: number;
  ratePercent: number;
  splitMode: GstSplitMode;
  priceMode: GstPriceMode;
}

/** Split a final price, tax included, into taxable value and tax. CGST and SGST are always equal. */
export function splitGross(
  grossPaise: number,
  ratePercent: number,
  splitMode: GstSplitMode
): Omit<GstBreakdown, "priceMode"> {
  const rate = Math.max(0, ratePercent);
  const gross = Math.max(0, Math.trunc(grossPaise));
  const tax = (gross * rate) / (100 + rate);
  const half = splitMode === "igst" ? 0 : Math.round(tax / 2);
  const igst = splitMode === "igst" ? Math.round(tax) : 0;
  const total = half * 2 + igst;
  return {
    taxablePaise: gross - total,
    cgstPaise: half,
    sgstPaise: half,
    igstPaise: igst,
    totalTaxPaise: total,
    grossPaise: gross,
    ratePercent: rate,
    splitMode,
  };
}

/** Final price for a shelf price that leaves GST out. `splitGross` gives the same tax back. */
export function addTax(taxablePaise: number, ratePercent: number, splitMode: GstSplitMode): number {
  const tax = (taxablePaise * Math.max(0, ratePercent)) / 100;
  return taxablePaise + (splitMode === "igst" ? Math.round(tax) : 2 * Math.round(tax / 2));
}

export function computeGst(opts: {
  amountPaise: number;
  ratePercent: number;
  splitMode: GstSplitMode;
  priceMode: GstPriceMode;
}): GstBreakdown {
  const amount = Math.max(0, Math.trunc(opts.amountPaise));
  const gross =
    opts.priceMode === "exclusive" ? addTax(amount, opts.ratePercent, opts.splitMode) : amount;
  return { ...splitGross(gross, opts.ratePercent, opts.splitMode), priceMode: opts.priceMode };
}

/** Last instant of a period whose next period starts at `next`. */
const justBefore = (next: Date) => new Date(next.getTime() - 1);

/** India financial year: Apr (month 4) to Mar. `fyStartMonth` is 1–12. */
export function financialYearBounds(
  ref: Date = new Date(),
  fyStartMonth = 4
): { from: Date; to: Date; label: string } {
  const start = Math.min(12, Math.max(1, fyStartMonth));
  const [y, m] = istDate(ref).split("-").map(Number) as [number, number];
  const year = m >= start ? y : y - 1;
  return {
    from: istMidnight(year, start, 1),
    to: justBefore(istMidnight(year + 1, start, 1)),
    label: start === 4 ? `FY ${year}-${String(year + 1).slice(-2)}` : `FY ${year}`,
  };
}

export function dayBounds(isoDate: string): { from: string; to: string } {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number) as [number, number, number];
  return {
    from: istMidnight(y, m, d).toISOString(),
    to: justBefore(istMidnight(y, m, d + 1)).toISOString(),
  };
}

export function monthBounds(year: number, month1to12: number): { from: string; to: string } {
  return {
    from: istMidnight(year, month1to12, 1).toISOString(),
    to: justBefore(istMidnight(year, month1to12 + 1, 1)).toISOString(),
  };
}
