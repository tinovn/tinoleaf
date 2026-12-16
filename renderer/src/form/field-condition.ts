// Evaluates schema v1.7 `FieldCondition` (`disabled_when`) against the current form values.
// Comparisons use exact JSON scalar values (string, number, boolean); `filled` / `blank` match `isBlank`.
import type { Field, FieldCondition, FieldValue } from "../schema";
import { isBlank } from "./client-rules";

export function evaluateCondition(condition: FieldCondition, values: Readonly<Record<string, FieldValue>>): boolean {
  const current = values[condition.field] ?? null;
  switch (condition.op) {
    case "eq":
      return condition.value !== undefined && current === condition.value;
    case "neq":
      return condition.value !== undefined && current !== condition.value;
    case "in":
      return (
        Array.isArray(condition.values) &&
        !Array.isArray(current) &&
        current !== null &&
        condition.values.includes(current)
      );
    case "not_in":
      return (
        Array.isArray(condition.values) &&
        (Array.isArray(current) || current === null || !condition.values.includes(current))
      );
    case "filled":
      return !isBlank(current);
    case "blank":
      return isBlank(current);
    default:
      return false;
  }
}

export function isFieldDisabled(field: Field, values: Readonly<Record<string, FieldValue>>): boolean {
  return Boolean(field.disabled) || (field.disabled_when !== undefined && evaluateCondition(field.disabled_when, values));
}
