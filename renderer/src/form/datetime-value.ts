// Date-time fields: the server sends and takes RFC 3339 with an offset (http-contract.md §1); the browser's
// datetime-local input shows wall time "YYYY-MM-DDTHH:mm". Both sides are in the panel time zone, never the
// computer's own zone.
const pad = (n: number) => String(n).padStart(2, "0");

function wallTime(at: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<"year" | "month" | "day" | "hour" | "minute" | "second", number>;
  return parts;
}

/** Minutes the zone is ahead of UTC at that instant (+420 for Asia/Ho_Chi_Minh). */
function offsetAt(at: number, timeZone: string): number {
  const w = wallTime(new Date(at), timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return Math.round((asUtc - Math.floor(at / 1000) * 1000) / 60_000);
}

/** "2026-12-01T08:00:00+07:00" → "2026-12-01T08:00" in the panel zone; "" when empty or unreadable. */
export function toLocalInput(value: string | null | undefined, timeZone: string): string {
  if (!value) return "";
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return "";
  const w = wallTime(at, timeZone);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}`;
}

/** "2026-12-01T08:00" (wall time in the panel zone) → "2026-12-01T08:00:00+07:00"; null when empty or malformed. */
export function fromLocalInput(local: string, timeZone: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(local);
  if (!m) return null;
  const [, y, mo, d, h, mi, s = "00"] = m;
  const guess = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  // Second pass: the offset at the real instant, which differs from the guess only next to a clock change.
  const offset = offsetAt(guess - offsetAt(guess, timeZone) * 60_000, timeZone);
  const sign = offset < 0 ? "-" : "+";
  const abs = Math.abs(offset);
  return `${y}-${mo}-${d}T${h}:${mi}:${s}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}
