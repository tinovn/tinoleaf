// Number, money and date formatting by panel language (http-contract.md §1: money is an integer in the smallest
// unit, dates YYYY-MM-DD, date-times RFC 3339 with offset shown in panel.timezone). P5 refines the English forms.
import type { Locale } from "./schema";

const INTL: Record<Locale, string> = { vi: "vi-VN", en: "en-US" };

export function formatNumber(value: number, locale: Locale, decimals?: number): string {
  return value.toLocaleString(INTL[locale], {
    minimumFractionDigits: decimals ?? 0,
    maximumFractionDigits: decimals ?? 2,
  });
}

/** 390000 VND → "390.000 đ" (vi). Amounts are in the smallest unit: 1999 USD cents with decimals 2 → 19,99. */
export function formatMoney(amount: number, currency: string, locale: Locale, decimals = 0): string {
  const value = decimals > 0 ? amount / 10 ** decimals : amount;
  if (currency === "VND") {
    const digits = formatNumber(value, locale, decimals);
    return locale === "vi" ? `${digits}\u00a0đ` : `${digits}\u00a0VND`;
  }
  return value.toLocaleString(INTL[locale], {
    style: "currency",
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-14" → "14/12/2026" (vi), "Dec 14, 2026" (en). No time zone shift for plain dates. */
export function formatDate(value: string, locale: Locale): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return value;
  const [, y, mo, d] = m;
  if (locale === "vi") return `${d}/${mo}/${y}`;
  return new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d))).toLocaleDateString(INTL.en, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** RFC 3339 → "14/12/2026 12:33" (vi) in the panel time zone. Unparseable values are shown as sent. */
export function formatDateTime(value: string, locale: Locale, timeZone: string): string {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return value;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  if (locale === "vi") return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
  const date = formatDate(`${parts.year}-${parts.month}-${parts.day}`, "en");
  return `${date}, ${pad(Number(parts.hour))}:${parts.minute}`;
}

/** Large amounts in short form for figures: 128400000 VND → "128,4 tr" (vi), "₫128.4M" (en); below a million as
 *  formatMoney. */
export function formatMoneyCompact(amount: number, currency: string, locale: Locale, decimals = 0): string {
  const value = decimals > 0 ? amount / 10 ** decimals : amount;
  if (locale === "vi" && currency === "VND") {
    const abs = Math.abs(value);
    if (abs >= 1e9) return `${formatNumber(value / 1e9, locale, abs >= 1e11 ? 0 : 1).replace(/,0$/, "")}\u00a0tỷ`;
    if (abs >= 1e6) return `${formatNumber(value / 1e6, locale, abs >= 1e8 ? 0 : 1).replace(/,0$/, "")}\u00a0tr`;
    return formatMoney(amount, currency, locale, decimals);
  }
  if (Math.abs(value) < 1e6) return formatMoney(amount, currency, locale, decimals);
  return value.toLocaleString(INTL[locale], {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1,
  });
}

/** A percentage given in points: 2.5 → "2,5%" (vi), "2.5%" (en). */
export function formatPercent(value: number, locale: Locale, decimals?: number): string {
  return `${formatNumber(value, locale, decimals)}%`;
}
