// Date and working-hour utilities anchored to today in `Asia/Ho_Chi_Minh` (UTC+7), so demo data stays fresh on
// every visit while remaining 100% deterministic for any given anchor date.
import type { Rng } from "./rng";

const DAY_MS = 86_400_000;
const VN_OFFSET_MS = 7 * 3_600_000;

/** Returns today's `YYYY-MM-DD` in `Asia/Ho_Chi_Minh` (UTC+7). */
export function todayInHoChiMinh(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + VN_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Parses `YYYY-MM-DD` into UTC midnight epoch ms, or `null` when invalid. */
export function parseDateOnlyMs(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.getTime();
}

/** Formats UTC midnight epoch ms back to `YYYY-MM-DD`. */
export function formatDateOnlyMs(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Adds `offsetDays` (negative for past, positive for future) to a `YYYY-MM-DD` date string. */
export function addDays(anchorDate: string, offsetDays: number): string {
  const base = parseDateOnlyMs(anchorDate);
  if (base === null) throw new Error(`Invalid YYYY-MM-DD date: ${anchorDate}`);
  return formatDateOnlyMs(base + Math.trunc(offsetDays) * DAY_MS);
}

/** Inclusive day difference `to - from` between two `YYYY-MM-DD` strings. */
export function diffDays(fromDate: string, toDate: string): number {
  const from = parseDateOnlyMs(fromDate);
  const to = parseDateOnlyMs(toDate);
  if (from === null || to === null) return 0;
  return Math.round((to - from) / DAY_MS);
}

/** Builds an RFC 3339 timestamp in `Asia/Ho_Chi_Minh` (`+07:00`) at the given hour and minute. */
export function workHoursIso(anchorDate: string, offsetDays: number, hour: number, minute = 0): string {
  const day = addDays(anchorDate, offsetDays);
  const hh = String(Math.max(0, Math.min(23, Math.trunc(hour)))).padStart(2, "0");
  const mm = String(Math.max(0, Math.min(59, Math.trunc(minute)))).padStart(2, "0");
  return `${day}T${hh}:${mm}:00+07:00`;
}

const WORK_SLOTS: readonly (readonly [number, number])[] = [
  [8, 0],
  [8, 30],
  [9, 0],
  [9, 30],
  [10, 0],
  [10, 30],
  [11, 0],
  [13, 30],
  [14, 0],
  [14, 30],
  [15, 0],
  [15, 30],
  [16, 0],
  [16, 30],
  [17, 0],
] as const;

/** Picks a deterministic working-hours timestamp (`08:00`–`11:00` or `13:30`–`17:00` in `+07:00`). */
export function randomWorkHoursIso(rng: Rng, anchorDate: string, offsetDays: number): string {
  const [hour, minute] = rng.pick(WORK_SLOTS);
  return workHoursIso(anchorDate, offsetDays, hour, minute);
}

/** Converts any `YYYY-MM-DD` or RFC 3339 date-time string to its `YYYY-MM-DD` calendar date in `Asia/Ho_Chi_Minh`. */
export function toHoChiMinhDate(isoOrDate: unknown): string | null {
  if (typeof isoOrDate !== "string") return null;
  const trimmed = isoOrDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return parseDateOnlyMs(trimmed) !== null ? trimmed : null;
  }
  const epoch = Date.parse(trimmed);
  if (!Number.isFinite(epoch)) return null;
  return todayInHoChiMinh(new Date(epoch));
}

/** Checks whether a date or RFC 3339 date-time falls inside `[fromDate, toDate]` inclusive in `Asia/Ho_Chi_Minh`. */
export function isWithinDateRange(value: unknown, fromDate: string, toDate: string): boolean {
  const d = toHoChiMinhDate(value);
  if (!d) return false;
  return d >= fromDate && d <= toDate;
}

/** Short Vietnamese day/month label (`22/12`) for chart X-axis ticks. */
export function shortDayMonth(dateStr: string): string {
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}`;
}
