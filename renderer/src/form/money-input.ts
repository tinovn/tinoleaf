// Text of a money input ⇄ amount in the smallest unit (http-contract.md §1). The text is read in the panel language:
// Vietnamese groups with "." and marks decimals with ",", English the other way round. Everything else typed or
// pasted ("đ", "VND", spaces, the group mark) is dropped, so "390.000 đ" and "390,000" both mean 390000 VND.
// VND has no decimals: any decimal mark is dropped too. The text keeps what is being typed ("12," or "-") while the
// amount is null or the last whole number.
import type { Locale } from "../schema";

export interface MoneyParts {
  minus: boolean;
  /** Digits before the decimal mark, without leading zeros. */
  whole: string;
  /** A decimal mark was typed (only when the currency has decimals). */
  mark: boolean;
  frac: string;
}

const decimalMark = (locale: Locale) => (locale === "vi" ? "," : ".");
const groupMark = (locale: Locale) => (locale === "vi" ? "." : ",");

/** Parts of typed or pasted text, or null when it must be refused (sign not allowed, two decimal marks, more
 *  decimals than the currency has, or an amount past Number.MAX_SAFE_INTEGER). */
export function splitMoney(text: string, locale: Locale, decimals: number, negative: boolean): MoneyParts | null {
  const trimmed = text.trim();
  const minus = trimmed.startsWith("-");
  if (minus && !negative) return null;
  const markChar = decimalMark(locale);
  let whole = "";
  let frac = "";
  let mark = false;
  for (const ch of trimmed) {
    if (ch >= "0" && ch <= "9") {
      if (mark) frac += ch;
      else whole += ch;
    } else if (decimals > 0 && ch === markChar) {
      if (mark) return null;
      mark = true;
    }
  }
  whole = whole.replace(/^0+(?=\d)/, "");
  if (frac.length > decimals) return null;
  const parts = { minus, whole, mark, frac };
  const value = moneyAmount(parts, decimals);
  return value !== null && !Number.isSafeInteger(value) ? null : parts;
}

/** Amount in the smallest unit, or null while there is no digit yet. */
export function moneyAmount(parts: MoneyParts, decimals: number): number | null {
  if (parts.whole === "" && parts.frac === "") return null;
  const value = Number(`${parts.whole || "0"}${parts.frac.padEnd(decimals, "0")}`);
  return parts.minus && value !== 0 ? -value : value;
}

/** Text for parts: "390.000" (vi), "390,000" (en), "-1.234,5" while typing decimals. */
export function joinMoney(parts: MoneyParts, locale: Locale): string {
  const grouped = parts.whole.replace(/\B(?=(\d{3})+(?!\d))/g, groupMark(locale));
  return `${parts.minus ? "-" : ""}${grouped}${parts.mark ? `${decimalMark(locale)}${parts.frac}` : ""}`;
}

/** Text for a saved amount: 39000000 → "39.000.000"; 1999 with 2 decimals → "19,99". */
export function moneyText(value: number | null, locale: Locale, decimals: number): string {
  if (value === null) return "";
  const digits = String(Math.abs(value)).padStart(decimals + 1, "0");
  const cut = digits.length - decimals;
  return joinMoney(
    { minus: value < 0, whole: digits.slice(0, cut), mark: decimals > 0, frac: digits.slice(cut) },
    locale,
  );
}

/** Characters that carry meaning (digits, the decimal mark, the sign) before position `at` of `text`. */
export function meaningfulBefore(text: string, at: number, locale: Locale): number {
  const mark = decimalMark(locale);
  let count = 0;
  for (const ch of text.slice(0, at)) if ((ch >= "0" && ch <= "9") || ch === mark || ch === "-") count += 1;
  return count;
}

/** Position in `text` right after its `count`-th meaningful character, to put the caret back after regrouping. */
export function positionAfter(text: string, count: number, locale: Locale): number {
  if (count <= 0) return 0;
  const mark = decimalMark(locale);
  let seen = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if ((ch >= "0" && ch <= "9") || ch === mark || ch === "-") seen += 1;
    if (seen === count) return i + 1;
  }
  return text.length;
}
