// Browser-side mirror of the server rules a field declares (`required`, `max_length`, `min`, `max`, `min_items`,
// `max_items`, `max_tag_length`). They only warn early: the server checks again and its 422 always wins.
import { formatMoney, formatNumber } from "../format";
import type { Text } from "../i18n";
import type { Field, FieldValue, Locale } from "../schema";

export const isBlank = (value: FieldValue | undefined): boolean =>
  value === null ||
  value === undefined ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0);

export function checkField(
  field: Field,
  value: FieldValue | undefined,
  t: Text,
  locale: Locale,
  disabled = Boolean(field.disabled),
): string | undefined {
  if (disabled) return undefined;
  if (field.type === "repeater") {
    const items = Array.isArray(value) ? value : [];
    if (items.length === 0 && field.required) return t.ruleRequired;
    if (field.min_items !== undefined && items.length < field.min_items) {
      return t.repeaterMinItems(formatNumber(field.min_items, locale));
    }
    const maxItems = field.max_items ?? 200;
    if (items.length > maxItems) {
      return t.repeaterMaxItems(formatNumber(maxItems, locale));
    }
    return undefined;
  }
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

  if (field.type === "multi_select" || field.type === "checkbox_list") {
    const items = Array.isArray(value) ? value : [];
    if (field.min_items !== undefined && items.length < field.min_items) {
      return t.ruleMinItems(formatNumber(field.min_items, locale));
    }
    if (field.max_items !== undefined && items.length > field.max_items) {
      return t.ruleMaxItems(formatNumber(field.max_items, locale));
    }
  }

  if (field.type === "tags") {
    const items = Array.isArray(value) ? value : [];
    if (field.max_items !== undefined && items.length > field.max_items) {
      return t.ruleMaxItems(formatNumber(field.max_items, locale));
    }
    if (field.max_tag_length !== undefined) {
      const limit = field.max_tag_length;
      if (items.some((item) => typeof item === "string" && [...item].length > limit)) {
        return t.ruleMaxTagLength(formatNumber(limit, locale));
      }
    }
  }

  if (field.type === "file_upload" && field.multiple && field.max_files !== undefined) {
    const items = Array.isArray(value) ? value : [];
    if (items.length > field.max_files) {
      return t.uploadMaxFiles(formatNumber(field.max_files, locale));
    }
  }

  return undefined;
}
