// Browser-side mirror of the server rules a field declares (`required`, `max_length`, `min`, `max`). They only warn
// early: the server checks again and its 422 always wins (form shows server errors over these).
import { formatMoney, formatNumber } from "../format";
import type { Text } from "../i18n";
import type { Field, Locale, Scalar } from "../schema";

export const isBlank = (value: Scalar | undefined): boolean =>
  value === null || value === undefined || (typeof value === "string" && value.trim() === "");

export function checkField(field: Field, value: Scalar | undefined, t: Text, locale: Locale): string | undefined {
  if (field.disabled) return undefined;
  // A switch always has a value (on or off), so `required` never blocks it.
  if (isBlank(value)) return field.required && field.type !== "toggle" ? t.ruleRequired : undefined;

  if ((field.type === "text" || field.type === "textarea") && field.max_length !== undefined) {
    // Count characters as people do (code points), like the server's Unicode length.
    if (typeof value === "string" && [...value].length > field.max_length) {
      return t.ruleMaxLength(formatNumber(field.max_length, locale));
    }
  }

  if (field.type === "number" || field.type === "money") {
    if (typeof value !== "number" || !Number.isFinite(value)) return t.ruleNumber;
    const show = (n: number) =>
      field.type === "money" ? formatMoney(n, field.currency, locale, field.decimals ?? 0) : formatNumber(n, locale);
    if (field.min !== undefined && value < field.min) return t.ruleMin(show(field.min));
    if (field.max !== undefined && value > field.max) return t.ruleMax(show(field.max));
  }
  return undefined;
}
