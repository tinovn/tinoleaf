// Evaluates schema v1.7/v1.8 `FieldCondition` (`visible_when` and `disabled_when`) across any scope:
// main form (all sections/tabs), relation form, action dialog, and each Repeater item (siblings + item_key/lock_field).
// Evaluation order matches the server: compute `visible_when` in dependency order with hidden fields treated as `null`
// for downstream conditions, then evaluate `disabled_when` against that effective state.
import type { Field, FieldCondition, FieldValue } from "../schema";
import { isBlank } from "./client-rules";

export interface ResolvedFieldStates {
  /** Names of fields that are currently visible (not hidden by `visible_when`). */
  visible: ReadonlySet<string>;
  /** Names of fields that are currently disabled (`disabled: true` or `disabled_when` holds). */
  disabled: ReadonlySet<string>;
  /** Scope values with every hidden field coerced to `null`, used for `disabled_when` and chained checks. */
  effectiveValues: Readonly<Record<string, FieldValue>>;
}

export function evaluateCondition(
  condition: FieldCondition,
  values: Readonly<Record<string, FieldValue | undefined>>,
): boolean {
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

/**
 * Shared condition evaluator for every form scope:
 * 1. Resolves `visible_when` recursively in dependency order (cycle-safe); a hidden field's value counts as `null`.
 * 2. Builds `effectiveValues` (preserving non-field scope keys like `item_key` and `lock_field`, setting hidden fields to `null`).
 * 3. Evaluates static `disabled` and `disabled_when` on `effectiveValues`.
 */
export function resolveFieldStates(
  fields: readonly Field[],
  values: Readonly<Record<string, FieldValue | undefined>>,
): ResolvedFieldStates {
  const fieldByName = new Map<string, Field>();
  for (const field of fields) {
    fieldByName.set(field.name, field);
  }

  const visMemo = new Map<string, boolean>();
  const visiting = new Set<string>();

  const checkVisible = (name: string): boolean => {
    const cached = visMemo.get(name);
    if (cached !== undefined) return cached;
    const field = fieldByName.get(name);
    // Keys outside `fields` (such as Repeater `item_key` or `lock_field`) are always visible scope values.
    if (!field || !field.visible_when) {
      visMemo.set(name, true);
      return true;
    }
    if (visiting.has(name)) {
      // Defensive cycle guard: never recurse infinitely even if an untrusted schema has a cycle.
      visMemo.set(name, false);
      return false;
    }
    visiting.add(name);
    const targetName = field.visible_when.field;
    const targetVisible = checkVisible(targetName);
    const targetValue = targetVisible ? (values[targetName] ?? null) : null;
    const result = evaluateCondition(field.visible_when, { [targetName]: targetValue });
    visiting.delete(name);
    visMemo.set(name, result);
    return result;
  };

  const visible = new Set<string>();
  const effectiveValues: Record<string, FieldValue> = {};
  for (const [key, val] of Object.entries(values)) {
    if (val !== undefined) effectiveValues[key] = val;
  }
  for (const field of fields) {
    if (checkVisible(field.name)) {
      visible.add(field.name);
      effectiveValues[field.name] = values[field.name] ?? null;
    } else {
      effectiveValues[field.name] = null;
    }
  }

  const disabled = new Set<string>();
  for (const field of fields) {
    if (
      Boolean(field.disabled) ||
      (field.disabled_when !== undefined && evaluateCondition(field.disabled_when, effectiveValues))
    ) {
      disabled.add(field.name);
    }
  }

  return { visible, disabled, effectiveValues };
}

export function isFieldDisabled(field: Field, values: Readonly<Record<string, FieldValue>>): boolean {
  return Boolean(field.disabled) || (field.disabled_when !== undefined && evaluateCondition(field.disabled_when, values));
}
