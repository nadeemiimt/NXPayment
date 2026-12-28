import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatInr(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(paise / 100);
}

/** Rupees typed by a person to paise. Null unless it is a positive amount with at most two decimals. */
export function parseRupees(raw: string): number | null {
  const m = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(raw.trim().replace(/,/g, ""));
  if (!m) return null;
  const paise = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return paise > 0 ? paise : null;
}

/** Time left as 4:59, or 1:04:59 when it is an hour or more. */
export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const minutes = Math.floor(s / 60);
  if (minutes < 60) return `${minutes}:${two(s % 60)}`;
  return `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(s % 60)}`;
}

const IST = { timeZone: "Asia/Kolkata" } as const;

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { ...IST, dateStyle: "medium", timeStyle: "short" });

/** Today in India as YYYY-MM-DD, whatever the device's own time zone. */
export const todayIst = () => new Intl.DateTimeFormat("en-CA", IST).format(new Date());

/** `navigator.clipboard` does not exist on plain-HTTP shop-network addresses. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.value = text;
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.append(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  }
}

/** Not `crypto.randomUUID`, which is also missing on plain-HTTP network addresses. */
export function newKey(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `${prefix}-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}
