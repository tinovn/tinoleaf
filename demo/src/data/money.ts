// VND money utilities for demo seed generators and dashboard/KPI calculations.
// Tinoleaf exchanges integer amounts in the smallest currency unit (1 VND = 1 đồng).

/** Converts thousands of VND (`vnd(350)` -> `350_000`) to integer đồng. */
export function vnd(thousands: number): number {
  return Math.round(thousands * 1000);
}

/** Rounds a VND amount to a clean step (default 1,000 đồng). */
export function roundVnd(amount: number, step = 1000): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount / step) * step;
}

/** Formats an integer VND amount in Vietnamese style (`1.250.000 đ`) for widget summaries/notes. */
export function formatVnd(amount: number): string {
  const rounded = Math.round(Number.isFinite(amount) ? amount : 0);
  return `${rounded.toLocaleString("vi-VN")} đ`;
}

/** Formats a signed percentage delta (`+12,4%`, `-5,0%`) between current and previous period totals. */
export function formatPercentDelta(current: number, previous: number): string {
  if (!Number.isFinite(previous) || previous <= 0) {
    return current > 0 ? "+100,0%" : "0,0%";
  }
  const pct = ((current - previous) / previous) * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1).replace(".", ",")}%`;
}
