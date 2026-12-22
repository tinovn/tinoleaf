// Clean-room Vietnamese lunisolar calendar computation at Vietnam's official UTC+7 meridian (105°E),
// supporting Gregorian dates 1900-01-31 through 2100-12-31.
//
// Astronomical formulas follow Jean Meeus, "Astronomical Algorithms" (2nd ed., 1998, Ch. 7, 25, 49)
// with NASA/Espenak dynamical-time Delta-T polynomials; calendar rules follow Vietnam's official UTC+7
// standard (Decision 121-CP, 08/08/1967). Browser `Intl` `chinese` calendar (`UTC+8`) is never used.
import type { DateTimeDaySub } from "../tino-ui";
import type { Locale } from "../schema";

export interface LunarDate {
  /** Lunar day of month (1..30). */
  day: number;
  /** Lunar month number (1..12). */
  month: number;
  /** Lunar year number (e.g. 2025 for Ất Tỵ). */
  year: number;
  /** True when this month is an intercalary leap month (tháng nhuận). */
  leap: boolean;
  /** Sexagenary cycle name of the lunar year in Vietnamese (e.g. "Ất Tỵ", "Bính Ngọ"). */
  yearCanChi: string;
}

const DEG = Math.PI / 180;
const VN_TZ_HOURS = 7;
// 1900-01-31 (1/1 Canh Tý) .. 2100-12-31
const MIN_SUPPORTED_JDN = 2415051;
const MAX_SUPPORTED_JDN = 2488434;

const CAN_VI = ["Giáp", "Ất", "Bính", "Đinh", "Mậu", "Kỷ", "Canh", "Tân", "Nhâm", "Quý"] as const;
const CHI_VI = ["Tý", "Sửu", "Dần", "Mão", "Thìn", "Tỵ", "Ngọ", "Mùi", "Thân", "Dậu", "Tuất", "Hợi"] as const;

const HAS_OFFSET = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;

const pad2 = (n: number): string => String(n).padStart(2, "0");

function isGregorianLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function isValidGregorianDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1) return false;
  const maxDay =
    month === 2
      ? isGregorianLeapYear(year)
        ? 29
        : 28
      : month === 4 || month === 6 || month === 9 || month === 11
        ? 30
        : 31;
  return day <= maxDay;
}

/** Converts a proleptic Gregorian calendar date to its integer Julian Day Number at 12:00 UT. */
export function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

/** Approximate TT - UT in seconds for 1900..2105 (Espenak & Meeus polynomials). */
function deltaTSeconds(year: number): number {
  if (year < 1920) {
    const t = year - 1900;
    return -2.79 + 1.494119 * t - 0.0598939 * t * t + 0.0061966 * t ** 3 - 0.000197 * t ** 4;
  }
  if (year < 1941) {
    const t = year - 1920;
    return 21.2 + 0.84493 * t - 0.0761 * t * t + 0.0020936 * t ** 3;
  }
  if (year < 1961) {
    const t = year - 1950;
    return 29.07 + 0.407 * t - (t * t) / 233 + t ** 3 / 2547;
  }
  if (year < 1986) {
    const t = year - 1975;
    return 45.45 + 1.067 * t - (t * t) / 260 - t ** 3 / 718;
  }
  if (year < 2005) {
    const t = year - 2000;
    return (
      63.86 +
      0.3345 * t -
      0.060374 * t * t +
      0.0017275 * t ** 3 +
      0.000651814 * t ** 4 +
      0.00002373599 * t ** 5
    );
  }
  if (year < 2050) {
    const t = year - 2000;
    return 62.92 + 0.32217 * t + 0.005589 * t * t;
  }
  const u = (year - 1820) / 100;
  return -20 + 32 * u * u - 0.5628 * (2150 - year);
}

const newMoonCache = new Map<number, number>();

/**
 * Returns the civil Julian Day Number in UTC+7 on which New Moon `k` falls (`k = 0` is 2000-01-06).
 * Computed from Meeus Ch. 49 lunar phase series converted from JDE (TT) to UT and shifted +7h.
 */
function newMoonDayUtc7(k: number): number {
  const cached = newMoonCache.get(k);
  if (cached !== undefined) return cached;

  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;

  const jdeMean =
    2451550.09766 +
    29.530588861 * k +
    0.00015437 * T2 -
    0.00000015 * T3 +
    0.00000000073 * T4;

  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const M = (2.5534 + 29.1053567 * k - 0.0000014 * T2 - 0.00000011 * T3) * DEG;
  const Mp = (201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4) * DEG;
  const F = (160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4) * DEG;
  const Om = (124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3) * DEG;

  let corr =
    -0.4072 * Math.sin(Mp) +
    0.17241 * E * Math.sin(M) +
    0.01608 * Math.sin(2 * Mp) +
    0.01039 * Math.sin(2 * F) +
    0.00739 * E * Math.sin(Mp - M) -
    0.00514 * E * Math.sin(Mp + M) +
    0.00208 * E * E * Math.sin(2 * M) -
    0.00111 * Math.sin(Mp - 2 * F) -
    0.00057 * Math.sin(Mp + 2 * F) +
    0.00056 * E * Math.sin(2 * Mp + M) -
    0.00042 * Math.sin(3 * Mp) +
    0.00042 * E * Math.sin(M + 2 * F) +
    0.00038 * E * Math.sin(M - 2 * F) -
    0.00024 * E * Math.sin(2 * Mp - M) -
    0.00017 * Math.sin(Om) -
    0.00007 * Math.sin(Mp + 2 * M) +
    0.00004 * Math.sin(2 * Mp - 2 * F) +
    0.00004 * Math.sin(3 * M) +
    0.00003 * Math.sin(Mp + M - 2 * F) +
    0.00003 * Math.sin(2 * Mp + 2 * F) -
    0.00003 * Math.sin(Mp + M + 2 * F) +
    0.00003 * Math.sin(Mp - M + 2 * F) -
    0.00002 * Math.sin(Mp - M - 2 * F) -
    0.00002 * Math.sin(3 * Mp + M) +
    0.00002 * Math.sin(4 * Mp);

  // Planetary perturbations (Meeus Table 49.B)
  corr +=
    0.000325 * Math.sin((299.77 + 0.107408 * k - 0.009173 * T2) * DEG) +
    0.000165 * Math.sin((251.88 + 0.016321 * k) * DEG) +
    0.000164 * Math.sin((251.83 + 26.651886 * k) * DEG) +
    0.000126 * Math.sin((349.42 + 36.412478 * k) * DEG) +
    0.00011 * Math.sin((84.66 + 18.206239 * k) * DEG) +
    0.000062 * Math.sin((141.74 + 53.303771 * k) * DEG) +
    0.00006 * Math.sin((207.14 + 2.453732 * k) * DEG) +
    0.000056 * Math.sin((154.84 + 7.30686 * k) * DEG) +
    0.000047 * Math.sin((34.52 + 27.261239 * k) * DEG) +
    0.000042 * Math.sin((207.19 + 0.121824 * k) * DEG) +
    0.00004 * Math.sin((291.34 + 1.844379 * k) * DEG) +
    0.000037 * Math.sin((161.72 + 24.198154 * k) * DEG) +
    0.000035 * Math.sin((239.56 + 25.513099 * k) * DEG) +
    0.000023 * Math.sin((331.55 + 3.592518 * k) * DEG);

  const approxYear = 2000 + k / 12.3685;
  const jdUt = jdeMean + corr - deltaTSeconds(approxYear) / 86400;
  const jdn = Math.floor(jdUt + 0.5 + VN_TZ_HOURS / 24);
  newMoonCache.set(k, jdn);
  return jdn;
}

/**
 * Returns the 30-degree solar-longitude sector (`0..11`) at `00:00:00 UTC+7` (start of civil day `jdn`),
 * using apparent solar ecliptic longitude (Meeus Ch. 25).
 */
function solarSectorAtDayStartUtc7(jdn: number): number {
  const jdUt = jdn - 0.5 - VN_TZ_HOURS / 24;
  const approxYear = 2000 + (jdUt - 2451545) / 365.25;
  const jde = jdUt + deltaTSeconds(approxYear) / 86400;
  const T = (jde - 2451545.0) / 36525.0;

  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const Mdeg = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const Mrad = Mdeg * DEG;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mrad) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * Mrad) +
    0.000289 * Math.sin(3 * Mrad);

  const omega = (125.04 - 1934.136 * T) * DEG;
  const apparent = (((L0 + C - 0.00569 - 0.00478 * Math.sin(omega)) % 360) + 360) % 360;
  return Math.floor(apparent / 30);
}

/** Finds lunation index `k` such that `newMoonDayUtc7(k) <= jdn < newMoonDayUtc7(k + 1)`. */
function lunationContainingJdn(jdn: number): number {
  let k = Math.floor((jdn - 2451550.09766) / 29.530588861);
  while (newMoonDayUtc7(k + 1) <= jdn) k += 1;
  while (newMoonDayUtc7(k) > jdn) k -= 1;
  return k;
}

const month11Cache = new Map<number, number>();

/** Returns the lunation index `k` of Lunar Month 11 containing the Winter Solstice of Gregorian `year`. */
function month11Lunation(year: number): number {
  const cached = month11Cache.get(year);
  if (cached !== undefined) return cached;

  const dec31 = gregorianToJdn(year, 12, 31);
  let k = lunationContainingJdn(dec31);
  // If the Sun had already passed 270° (Winter Solstice, sector 9) before 00:00 UTC+7 of this New Moon,
  // Winter Solstice occurred in the preceding lunation `k - 1`.
  if (solarSectorAtDayStartUtc7(newMoonDayUtc7(k)) >= 9) {
    k -= 1;
  }
  month11Cache.set(year, k);
  return k;
}

/** Returns the first intercalary lunation offset (`1..12`) after `a11K` lacking a Major Solar Term. */
function findLeapLunationOffset(a11K: number): number {
  for (let offset = 1; offset <= 12; offset += 1) {
    const start = newMoonDayUtc7(a11K + offset);
    const next = newMoonDayUtc7(a11K + offset + 1);
    if (solarSectorAtDayStartUtc7(start) === solarSectorAtDayStartUtc7(next)) {
      return offset;
    }
  }
  return 12;
}

export function lunarYearCanChi(lunarYear: number): string {
  const can = CAN_VI[((lunarYear + 6) % 10 + 10) % 10]!;
  const chi = CHI_VI[((lunarYear + 8) % 12 + 12) % 12]!;
  return `${can} ${chi}`;
}

/**
 * Converts a Gregorian calendar date `(year, month, day)` to the Vietnamese lunar calendar (`UTC+7`).
 * Returns `undefined` when invalid or outside `1900-01-31..2100-12-31`.
 */
export function toVietnameseLunar(year: number, month: number, day: number): LunarDate | undefined {
  if (!isValidGregorianDate(year, month, day)) return undefined;
  const jdn = gregorianToJdn(year, month, day);
  if (jdn < MIN_SUPPORTED_JDN || jdn > MAX_SUPPORTED_JDN) return undefined;

  const k = lunationContainingJdn(jdn);
  const lunarDay = jdn - newMoonDayUtc7(k) + 1;

  let aYear = year;
  let a11K = month11Lunation(year);
  let b11K: number;
  if (a11K > k) {
    b11K = a11K;
    aYear = year - 1;
    a11K = month11Lunation(aYear);
  } else {
    b11K = month11Lunation(year + 1);
  }

  const diff = k - a11K;
  let rawMonth = 11 + diff;
  let leap = false;

  if (b11K - a11K > 12) {
    const leapOffset = findLeapLunationOffset(a11K);
    if (diff === leapOffset) {
      leap = true;
      rawMonth = 11 + diff - 1;
    } else if (diff > leapOffset) {
      rawMonth = 11 + diff - 1;
    }
  }

  const lunarMonth = rawMonth > 12 ? rawMonth - 12 : rawMonth;
  const lunarYear = rawMonth > 12 ? aYear + 1 : aYear;

  return {
    day: lunarDay,
    month: lunarMonth,
    year: lunarYear,
    leap,
    yearCanChi: lunarYearCanChi(lunarYear),
  };
}

/**
 * Extracts the Gregorian `(year, month, day)` from either a `YYYY-MM-DD` date string or an RFC 3339
 * timestamp resolved in `timeZone` (`panel.timezone`), then converts it to `LunarDate`.
 */
export function lunarFromIsoValue(
  value: string,
  format: "date" | "datetime",
  timeZone: string,
): LunarDate | undefined {
  if (!value) return undefined;
  if (format === "date") {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!m) return undefined;
    return toVietnameseLunar(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  const at = new Date(HAS_OFFSET.test(value) ? value : `${value}Z`);
  if (Number.isNaN(at.getTime())) return undefined;
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      })
        .formatToParts(at)
        .map((p) => [p.type, p.value]),
    );
    return toVietnameseLunar(Number(parts.year), Number(parts.month), Number(parts.day));
  } catch {
    return undefined;
  }
}

/** Compact label for table columns and infolist entries (`"01/10 ÂL"`, `"15/06N ÂL"`, `"01/10 Lunar"`). */
export function formatLunarShort(lunar: LunarDate, locale: Locale): string {
  const dd = pad2(lunar.day);
  const mm = pad2(lunar.month);
  if (locale === "en") {
    return `${dd}/${mm}${lunar.leap ? "L" : ""} Lunar`;
  }
  return `${dd}/${mm}${lunar.leap ? "N" : ""} ÂL`;
}

/** Full caption rendered under `DatePicker` / `DateTimePicker` when `lunar: true`. */
export function formatLunarCaption(lunar: LunarDate, locale: Locale): string {
  const dd = pad2(lunar.day);
  const mm = pad2(lunar.month);
  if (locale === "en") {
    return `Lunar date: Day ${dd}, month ${mm}${lunar.leap ? " (leap)" : ""}, ${lunar.yearCanChi} year (${lunar.year})`;
  }
  return `Âm lịch: Ngày ${dd} tháng ${mm}${lunar.leap ? " (nhuận)" : ""} năm ${lunar.yearCanChi}`;
}

/** `DateTimeInput.daySub` resolver for calendar cells: highlights Mùng 1 (`"1/10"`, `"1/6N"`) and Rằm (`"15"`). */
export function lunarDaySub(date: Date, locale: Locale = "vi"): DateTimeDaySub | undefined {
  const lunar = toVietnameseLunar(date.getFullYear(), date.getMonth() + 1, date.getDate());
  if (!lunar) return undefined;
  if (lunar.day === 1) {
    const leapSuffix = lunar.leap ? (locale === "en" ? "L" : "N") : "";
    return { text: `${lunar.day}/${lunar.month}${leapSuffix}`, highlight: true };
  }
  if (lunar.day === 15) {
    return { text: "15", highlight: true };
  }
  return { text: String(lunar.day) };
}
