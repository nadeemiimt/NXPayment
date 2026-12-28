/** Shop days, months and years run on Indian time, whatever clock the server uses. */
const OFFSET_MS = 330 * 60 * 1000;

/** SQLite expression that shifts an ISO UTC column to Indian time. */
export const istSql = (column: string) => `datetime(${column}, '+330 minutes')`;

const shifted = (at: Date) => new Date(at.getTime() + OFFSET_MS);

export const istDate = (at: Date = new Date()) => shifted(at).toISOString().slice(0, 10);
export const istHour = (iso: string) => shifted(new Date(iso)).getUTCHours();
export const istWeekday = (iso: string) => shifted(new Date(iso)).getUTCDay();

/** UTC instant at which the given Indian calendar day starts. Month is 1–12 and may overflow. */
export const istMidnight = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day) - OFFSET_MS);

export function istDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
