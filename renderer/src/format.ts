// Number, money and date formatting by panel language (http-contract.md §1: money is an integer in the smallest
// unit, dates YYYY-MM-DD, date-times RFC 3339 with offset shown in panel.timezone).
// Vietnamese: 1.234.567 · 99,2 · 390.000 đ · 128,4 tr · 30/11/2026 · 30/11/2026 09:14.
// English: Intl `en` for numbers and money (1,234,567 · ₫390,000 · ₫128.4M), day-month-year dates (30 Nov 2026,
// 30 Nov 2026, 09:14) so a date never reads differently from the Vietnamese one.
// Assumption: the contract sends every date-time with an offset; one without is read as UTC, never as the
// browser's own zone.
import { VI_UNITS } from "./i18n/vi-number-units";
import type { Locale } from "./schema";

const INTL: Record<Locale, string> = { vi: "vi-VN", en: "en-US" };

export function formatNumber(value: number, locale: Locale, decimals?: number): string {
  return value.toLocaleString(INTL[locale], {
    minimumFractionDigits: decimals ?? 0,
    maximumFractionDigits: decimals ?? 2,
  });
}

/** 390000 VND → "390.000 đ" (vi), "₫390,000" (en). Amounts are in the smallest unit: 1999 USD cents with
 *  decimals 2 → "19,99 US$" (vi), "$19.99" (en). */
export function formatMoney(amount: number, currency: string, locale: Locale, decimals = 0): string {
  const value = decimals > 0 ? amount / 10 ** decimals : amount;
  if (currency === "VND" && locale === "vi") return `${formatNumber(value, locale, decimals)}\u00a0${VI_UNITS.dong}`;
  return value.toLocaleString(INTL[locale], {
    style: "currency",
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** Unit shown after a money input: "đ" (vi) or "₫" (en) for VND, the currency code otherwise. */
export function currencyUnit(currency: string, locale: Locale): string {
  if (currency !== "VND") return currency;
  return locale === "vi" ? VI_UNITS.dong : "₫";
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-14" → "14/12/2026" (vi), "14 Dec 2026" (en). No time zone shift for plain dates. */
export function formatDate(value: string, locale: Locale): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return value;
  const [, y, mo, d] = m;
  if (locale === "vi") return `${d}/${mo}/${y}`;
  return new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d))).toLocaleDateString("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "2026-11" → "11/2026" (vi), "Nov 2026" (en); anything else is shown as sent. */
export function formatMonth(value: string, locale: Locale): string {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value);
  if (!m) return value;
  return locale === "vi" ? `${m[2]}/${m[1]}` : formatDate(`${value}-01`, "en").replace(/^\d+ /, "");
}

const HAS_OFFSET = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;

/** RFC 3339 → "14/12/2026 12:33" (vi), "14 Dec 2026, 12:33" (en) in the panel time zone, or only that `part` of it.
 *  Unparseable values are shown as sent. */
export function formatDateTime(value: string, locale: Locale, timeZone: string, part?: "date" | "time"): string {
  const at = new Date(HAS_OFFSET.test(value) ? value : `${value}Z`);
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
  const date = formatDate(`${parts.year}-${parts.month}-${parts.day}`, locale);
  const time = `${pad(Number(parts.hour))}:${parts.minute}`;
  if (part) return part === "date" ? date : time;
  return locale === "vi" ? `${date} ${time}` : `${date}, ${time}`;
}

/** Large amounts in short form for figures: 128400000 VND → "128,4 tr" (vi), "₫128.4M" (en); below a million as
 *  formatMoney. */
export function formatMoneyCompact(amount: number, currency: string, locale: Locale, decimals = 0): string {
  const value = decimals > 0 ? amount / 10 ** decimals : amount;
  if (locale === "vi" && currency === "VND") {
    const abs = Math.abs(value);
    if (abs >= 1e9) return `${formatNumber(value / 1e9, locale, 1).replace(/,0$/, "")}\u00a0${VI_UNITS.billion}`;
    if (abs >= 1e6) return `${formatNumber(value / 1e6, locale, 1).replace(/,0$/, "")}\u00a0${VI_UNITS.million}`;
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
