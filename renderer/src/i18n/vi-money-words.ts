// Vietnamese and English money-in-words formatting (`in_words: true` on MoneyColumn, MoneyEntry, MoneyInput).
// Operates purely on safe integers up to 999,999,999,999,999 major units so JavaScript IEEE-754 floats never
// misread trailing digits.
import type { Locale } from "../schema";

export const MAX_MONEY_WORDS_AMOUNT = 999_999_999_999_999;

const VI_DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"] as const;

const EN_ONES = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
] as const;

const EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"] as const;
const EN_SCALES = ["", "thousand", "million", "billion", "trillion"] as const;

function capitalizeFirst(text: string): string {
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Splits a non-negative integer <= 999_999_999_999_999 into 5 3-digit groups [10^0, 10^3, 10^6, 10^9, 10^12]. */
function splitTriplets(n: number): [number, number, number, number, number] {
  const g0 = n % 1000;
  const r1 = Math.floor(n / 1000);
  const g1 = r1 % 1000;
  const r2 = Math.floor(r1 / 1000);
  const g2 = r2 % 1000;
  const r3 = Math.floor(r2 / 1000);
  const g3 = r3 % 1000;
  const g4 = Math.floor(r3 / 1000);
  return [g0, g1, g2, g3, g4];
}

function readViTriplet(triplet: number, isMostSignificant: boolean): string {
  const h = Math.floor(triplet / 100);
  const rest = triplet % 100;
  const t = Math.floor(rest / 10);
  const u = rest % 10;

  const parts: string[] = [];
  const showHundreds = !isMostSignificant || h > 0;
  if (showHundreds) {
    parts.push(`${VI_DIGITS[h]} trăm`);
  }

  if (t === 0) {
    if (u > 0) {
      if (showHundreds) {
        parts.push("lẻ", VI_DIGITS[u]!);
      } else {
        parts.push(VI_DIGITS[u]!);
      }
    }
  } else if (t === 1) {
    parts.push("mười");
    if (u === 5) parts.push("lăm");
    else if (u > 0) parts.push(VI_DIGITS[u]!);
  } else {
    parts.push(`${VI_DIGITS[t]} mươi`);
    if (u === 1) parts.push("mốt");
    else if (u === 4) parts.push("tư");
    else if (u === 5) parts.push("lăm");
    else if (u > 0) parts.push(VI_DIGITS[u]!);
  }

  return parts.join(" ");
}

function readViInteger(n: number): string {
  if (n === 0) return "không";
  const groups = splitTriplets(n);
  let top = 4;
  while (top > 0 && groups[top] === 0) top -= 1;

  const chunks: string[] = [];
  for (let idx = top; idx >= 0; idx -= 1) {
    const val = groups[idx]!;
    if (val === 0) continue;
    const words = readViTriplet(val, idx === top);
    let scale = "";
    if (idx === 4) scale = groups[3] === 0 ? "nghìn tỷ" : "nghìn";
    else if (idx === 3) scale = "tỷ";
    else if (idx === 2) scale = "triệu";
    else if (idx === 1) scale = "nghìn";
    chunks.push(scale ? `${words} ${scale}` : words);
  }
  return chunks.join(" ");
}

function readEnTriplet(triplet: number): string {
  const h = Math.floor(triplet / 100);
  const rest = triplet % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${EN_ONES[h]} hundred`);
  if (rest >= 20) {
    const t = Math.floor(rest / 10);
    const u = rest % 10;
    parts.push(u > 0 ? `${EN_TENS[t]}-${EN_ONES[u]}` : EN_TENS[t]!);
  } else if (rest > 0) {
    parts.push(EN_ONES[rest]!);
  }
  return parts.join(" ");
}

function readEnInteger(n: number): string {
  if (n === 0) return "zero";
  const groups = splitTriplets(n);
  const chunks: string[] = [];
  for (let idx = 4; idx >= 0; idx -= 1) {
    const val = groups[idx]!;
    if (val === 0) continue;
    const words = readEnTriplet(val);
    const scale = EN_SCALES[idx];
    chunks.push(scale ? `${words} ${scale}` : words);
  }
  return chunks.join(" ");
}

function readFractionDigits(minor: number, decimals: number, locale: Locale): string {
  const padded = String(minor).padStart(decimals, "0").replace(/0+$/, "");
  if (!padded) return "";
  if (locale === "vi") {
    if (!padded.startsWith("0") && padded.length <= 3) {
      return readViInteger(Number(padded));
    }
    return Array.from(padded, (ch) => VI_DIGITS[Number(ch)] ?? "").join(" ");
  }
  return Array.from(padded, (ch) => (ch === "0" ? "zero" : (EN_ONES[Number(ch)] ?? ""))).join(" ");
}

/**
 * Formats a minor-unit integer money amount into localized words.
 * Returns `""` when `amount` is not a safe integer or exceeds `999,999,999,999,999` major units.
 */
export function formatMoneyWords(
  amount: number,
  currency = "VND",
  locale: Locale = "vi",
  decimals = 0,
): string {
  if (typeof amount !== "number" || !Number.isSafeInteger(amount)) return "";
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 6) return "";

  const code = currency || "VND";
  const negative = amount < 0;
  const absAmount = Math.abs(amount);
  const factor = decimals > 0 ? 10 ** decimals : 1;
  const major = decimals > 0 ? Math.floor(absAmount / factor) : absAmount;
  const minor = decimals > 0 ? absAmount % factor : 0;

  if (major > MAX_MONEY_WORDS_AMOUNT) return "";

  if (locale === "vi") {
    const unit = code === "VND" ? "đồng" : code;
    const majorWords = readViInteger(major);
    const fracWords = minor > 0 ? readFractionDigits(minor, decimals, "vi") : "";
    const body = fracWords ? `${majorWords} phẩy ${fracWords} ${unit}` : `${majorWords} ${unit}`;
    return capitalizeFirst(negative && absAmount > 0 ? `âm ${body}` : body);
  }

  const majorWords = readEnInteger(major);
  const fracWords = minor > 0 ? readFractionDigits(minor, decimals, "en") : "";
  const body = fracWords ? `${majorWords} point ${fracWords} ${code}` : `${majorWords} ${code}`;
  return capitalizeFirst(negative && absAmount > 0 ? `minus ${body}` : body);
}
