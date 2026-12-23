// Pure helpers for `DateRangeFilter` (`filter[name]=from..to`) and sentence-based `FilterQuery` (`?rules=`,
// schema v1.15): calendar validation, timezone-aware quick presets, operator allowlists per `FilterFieldKind`,
// compact JSON parsing/serialization (≤ 2048 UTF-8 bytes, 1..=10 rules), and natural-language chip formatting.
import { formatDate, formatMoney, formatNumber } from "../../format";
import type { Text } from "../../i18n";
import type {
  FilterFieldKind,
  FilterFieldSpec,
  FilterQuery,
  FilterRule,
  FilterRuleOp,
  Locale,
  Scalar,
  Table,
} from "../../schema";

export const FILTER_RULES_MAX_BYTES = 2048;
export const FILTER_RULES_MAX_ITEMS = 10;

export type DateRangePresetKey = "today" | "7d" | "30d" | "month";

export const ALLOWED_OPS_BY_KIND: Readonly<Record<FilterFieldKind, readonly FilterRuleOp[]>> = {
  text: ["eq", "neq", "contains", "is_empty", "is_not_empty"],
  number: ["eq", "neq", "gte", "lte", "gt", "lt", "between", "is_empty", "is_not_empty"],
  money: ["eq", "neq", "gte", "lte", "gt", "lt", "between", "is_empty", "is_not_empty"],
  date: [
    "eq", "neq", "gte", "lte", "gt", "lt", "between",
    "today", "next_days", "upcoming", "past",
    "is_empty", "is_not_empty",
  ],
  select: ["eq", "neq", "is_empty", "is_not_empty"],
  boolean: ["eq"],
};

/** Largest number of days the server takes in a `next_days` rule (schema v1.22). */
const NEXT_DAYS_MAX = 3650;

const OPS_WITHOUT_VALUE: ReadonlySet<FilterRuleOp> = new Set(["is_empty", "is_not_empty", "today", "past", "upcoming"]);

export const opTakesValue = (op: FilterRuleOp): boolean => !OPS_WITHOUT_VALUE.has(op);

export const isNextDaysCount = (val: unknown): val is number =>
  typeof val === "number" && Number.isInteger(val) && val >= 1 && val <= NEXT_DAYS_MAX;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const utf8Encoder = new TextEncoder();

export function utf8ByteLength(text: string): number {
  return utf8Encoder.encode(text).length;
}

export function isValidCalendarIsoDate(value: string): boolean {
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

export function parseDateRangeFilterValue(raw: string | undefined): { from: string; to: string } {
  if (!raw) return { from: "", to: "" };
  const sep = raw.indexOf("..");
  if (sep < 0) return { from: "", to: "" };
  const from = raw.slice(0, sep);
  const to = raw.slice(sep + 2);
  if (from && !isValidCalendarIsoDate(from)) return { from: "", to: "" };
  if (to && !isValidCalendarIsoDate(to)) return { from: "", to: "" };
  if (from && to && from > to) return { from: "", to: "" };
  return { from, to };
}

export function encodeDateRangeFilterValue(from: string, to: string): string {
  return from || to ? `${from}..${to}` : "";
}

export function todayIsoInTimezone(timezone?: string, now: Date = new Date()): string {
  if (timezone) {
    try {
      const parts = Object.fromEntries(
        new Intl.DateTimeFormat("en-GB", {
          timeZone: timezone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        })
          .formatToParts(now)
          .map((p) => [p.type, p.value]),
      );
      if (parts.year && parts.month && parts.day) {
        return `${parts.year}-${parts.month}-${parts.day}`;
      }
    } catch {
      // Fall back to local calendar date if the host runtime rejects an unknown IANA zone.
    }
  }
  const y = String(now.getFullYear()).padStart(4, "0");
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shiftIsoDays(isoDate: string, deltaDays: number): string {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) return isoDate;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays));
  const y = String(dt.getUTCFullYear()).padStart(4, "0");
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function resolveDateRangePreset(
  preset: DateRangePresetKey,
  timezone?: string,
  minDate?: string,
  maxDate?: string,
  now?: Date,
): { from: string; to: string } {
  const today = todayIsoInTimezone(timezone, now);
  let from = today;
  let to = today;
  if (preset === "7d") {
    from = shiftIsoDays(today, -6);
  } else if (preset === "30d") {
    from = shiftIsoDays(today, -29);
  } else if (preset === "month") {
    from = `${today.slice(0, 8)}01`;
  }
  if (minDate && isValidCalendarIsoDate(minDate)) {
    if (from < minDate) from = minDate;
    if (to < minDate) to = minDate;
  }
  if (maxDate && isValidCalendarIsoDate(maxDate)) {
    if (to > maxDate) to = maxDate;
    if (from > maxDate) from = maxDate;
  }
  if (from > to) from = to;
  return { from, to };
}

export function detectDateRangePreset(
  from: string,
  to: string,
  timezone?: string,
  minDate?: string,
  maxDate?: string,
): "" | DateRangePresetKey | "custom" {
  if (!from && !to) return "";
  for (const key of ["today", "7d", "30d", "month"] as const) {
    const target = resolveDateRangePreset(key, timezone, minDate, maxDate);
    if (target.from === from && target.to === to) return key;
  }
  return "custom";
}

function coerceRuleScalar(val: unknown, spec: FilterFieldSpec, op: FilterRuleOp): Scalar | undefined {
  switch (spec.kind) {
    case "text":
      if (typeof val !== "string" || val.length > 255) return undefined;
      if (op === "contains" && val === "") return undefined;
      return val;
    case "number":
      return typeof val === "number" && Number.isFinite(val) ? val : undefined;
    case "money":
      return typeof val === "number" && Number.isInteger(val) && Number.isSafeInteger(val) ? val : undefined;
    case "date":
      if (op === "next_days") return isNextDaysCount(val) ? val : undefined;
      return typeof val === "string" && isValidCalendarIsoDate(val) ? val : undefined;
    case "select":
      if (typeof val !== "string" || val === "") return undefined;
      if (op === "eq" && spec.options && !spec.options.some((o) => o.value === val)) return undefined;
      return val;
    case "boolean":
      return typeof val === "boolean" ? val : undefined;
  }
}

function normalizeValidRule(
  raw: unknown,
  fieldMap: ReadonlyMap<string, FilterFieldSpec>,
): FilterRule | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const candidate = raw as Record<string, unknown>;
  if (typeof candidate.field !== "string" || typeof candidate.op !== "string") return undefined;
  const spec = fieldMap.get(candidate.field);
  if (!spec) return undefined;
  const allowed = ALLOWED_OPS_BY_KIND[spec.kind];
  if (!allowed.includes(candidate.op as FilterRuleOp)) return undefined;
  const op = candidate.op as FilterRuleOp;

  if (!opTakesValue(op)) {
    if (candidate.value !== undefined || candidate.value_to !== undefined) return undefined;
    return { field: spec.name, op };
  }

  const v1 = coerceRuleScalar(candidate.value, spec, op);
  if (v1 === undefined) return undefined;

  if (op === "between") {
    const v2 = coerceRuleScalar(candidate.value_to, spec, op);
    if (v2 === undefined) return undefined;
    const ordered = typeof v1 === "number" && typeof v2 === "number" ? v1 <= v2 : String(v1) <= String(v2);
    if (!ordered) return undefined;
    return { field: spec.name, op, value: v1, value_to: v2 };
  }

  if (candidate.value_to !== undefined) return undefined;
  return { field: spec.name, op, value: v1 };
}

export function toFilterQuery(match: "all" | "any", rules: readonly FilterRule[]): FilterQuery | undefined {
  if (rules.length < 1 || rules.length > FILTER_RULES_MAX_ITEMS) return undefined;
  return { match, rules: [...rules] as FilterQuery["rules"] };
}

export function parseFilterQuery(raw: string | null | undefined, table: Table): FilterQuery | undefined {
  if (!raw || !table.advanced_filters?.length) return undefined;
  if (utf8ByteLength(raw) > FILTER_RULES_MAX_BYTES) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
  const obj = parsed as Record<string, unknown>;
  if (obj.match !== "all" && obj.match !== "any") return undefined;
  if (!Array.isArray(obj.rules) || obj.rules.length < 1 || obj.rules.length > FILTER_RULES_MAX_ITEMS) {
    return undefined;
  }
  const fieldMap = new Map(table.advanced_filters.map((f) => [f.name, f]));
  const rules: FilterRule[] = [];
  for (const item of obj.rules) {
    const valid = normalizeValidRule(item, fieldMap);
    if (!valid) return undefined;
    rules.push(valid);
  }
  return toFilterQuery(obj.match, rules);
}

export function serializeFilterQuery(query: FilterQuery | undefined): string | undefined {
  if (!query || query.rules.length < 1 || query.rules.length > FILTER_RULES_MAX_ITEMS) return undefined;
  const normalized = {
    match: query.match,
    rules: query.rules.map((r) => {
      if (!opTakesValue(r.op)) {
        return { field: r.field, op: r.op };
      }
      if (r.op === "between") {
        return { field: r.field, op: r.op, value: r.value, value_to: r.value_to };
      }
      return { field: r.field, op: r.op, value: r.value };
    }),
  };
  const json = JSON.stringify(normalized);
  return utf8ByteLength(json) <= FILTER_RULES_MAX_BYTES ? json : undefined;
}

export function operatorLabel(op: FilterRuleOp, t: Text): string {
  switch (op) {
    case "eq":
      return t.filterOpEq;
    case "neq":
      return t.filterOpNeq;
    case "contains":
      return t.filterOpContains;
    case "gte":
      return t.filterOpGte;
    case "lte":
      return t.filterOpLte;
    case "gt":
      return t.filterOpGt;
    case "lt":
      return t.filterOpLt;
    case "between":
      return t.filterOpBetween;
    case "is_empty":
      return t.filterOpIsEmpty;
    case "is_not_empty":
      return t.filterOpIsNotEmpty;
    case "today":
      return t.filterOpToday;
    case "past":
      return t.filterOpPast;
    case "upcoming":
      return t.filterOpUpcoming;
    case "next_days":
      return t.filterOpNextDays;
  }
}

function formatRuleScalarDisplay(val: Scalar | undefined, spec: FilterFieldSpec | undefined, locale: Locale, t: Text): string {
  if (val === undefined || val === null) return "";
  if (!spec) return String(val);
  switch (spec.kind) {
    case "money":
      return formatMoney(Number(val), spec.currency ?? "VND", locale).replace(/\u00a0/g, " ");
    case "number":
      return formatNumber(Number(val), locale);
    case "date":
      return formatDate(String(val), locale);
    case "select":
      return spec.options?.find((o) => o.value === String(val))?.label ?? String(val);
    case "boolean":
      return val === true || val === "true" ? t.valueYes : t.valueNo;
    case "text":
      return String(val);
  }
}

export function formatFilterRuleChip(
  rule: FilterRule,
  spec: FilterFieldSpec | undefined,
  locale: Locale,
  t: Text,
  prefixOr = false,
): string {
  const label = spec?.label ?? rule.field;
  if (rule.op === "next_days") {
    const body = `${label} ${t.filterNextDaysChip(Number(rule.value))}`;
    return prefixOr ? `${t.filterJoinOr} ${body}` : body;
  }
  const v1 = formatRuleScalarDisplay(rule.value, spec, locale, t);
  const v2 = formatRuleScalarDisplay(rule.value_to, spec, locale, t);
  let body: string;
  switch (rule.op) {
    case "is_empty":
    case "is_not_empty":
    case "today":
    case "past":
    case "upcoming":
      body = `${label} ${operatorLabel(rule.op, t)}`;
      break;
    case "between":
      body = `${label}: ${v1} – ${v2}`;
      break;
    case "gte":
      body = `${label} ≥ ${v1}`;
      break;
    case "lte":
      body = `${label} ≤ ${v1}`;
      break;
    case "gt":
      body = `${label} > ${v1}`;
      break;
    case "lt":
      body = `${label} < ${v1}`;
      break;
    case "eq":
      body = `${label} ${t.filterOpEq} ${v1}`;
      break;
    case "neq":
      body = `${label} ${t.filterOpNeq} ${v1}`;
      break;
    case "contains":
      body = `${label} ${t.filterOpContains} ${v1}`;
      break;
  }
  return prefixOr ? `${t.filterJoinOr} ${body}` : body;
}

export function formatDateRangeChip(
  label: string,
  raw: string | undefined,
  locale: Locale,
  t: Text,
): string | undefined {
  const { from, to } = parseDateRangeFilterValue(raw);
  if (!from && !to) return undefined;
  if (from && to) return `${label}: ${formatDate(from, locale)} – ${formatDate(to, locale)}`;
  if (from) return t.filterDateFromChip(label, formatDate(from, locale));
  return t.filterDateToChip(label, formatDate(to, locale));
}
