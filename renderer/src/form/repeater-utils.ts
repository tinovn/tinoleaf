// Pure helpers for Repeater values, stable client-side React keys (WeakMap, never sent to the server),
// deep equality/cloning, shape validation for `fill_form`, serialization (dropping hidden/disabled sub-fields
// and preserving `item_key` only on existing items), and recursive client validation / first-error lookup.
import type { Text } from "../i18n";
import type { Field, FieldValue, Locale, MultiSelectField, RepeaterField, RepeaterItem, SelectField } from "../schema";
import { checkField, isBlank } from "./client-rules";
import { resolveFieldStates } from "./field-condition";

export const REPEATER_DEFAULT_MAX_ITEMS = 200;

const CREDENTIAL_WORDS = new Set([
  "password",
  "passwd",
  "pwd",
  "pass",
  "passphrase",
  "pin",
  "otp",
  "totp",
  "mfa",
  "token",
  "secret",
  "key",
  "salt",
  "hash",
  "hashed",
  "encrypted",
  "credential",
  "credentials",
  "recovery",
  "factor",
  "2fa",
  "nonce",
  "signature",
]);

const CREDENTIAL_ROOTS = ["passw", "passcode", "token", "secret", "apikey", "privkey", "privatekey", "twofactor"];

/** Client-side defense-in-depth mirror of server `sensitive_fields` credential matching for `keep_on_create_another`. */
export function isSensitiveFieldName(rawName: string): boolean {
  const snake = rawName
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase();
  const words = snake.split(/[_\-\s]+/).filter(Boolean);
  for (const word of words) {
    if (CREDENTIAL_WORDS.has(word)) return true;
    for (const root of CREDENTIAL_ROOTS) {
      if (word.includes(root)) return true;
    }
  }
  return false;
}

const itemUids = new WeakMap<RepeaterItem, string>();
let nextUidSeq = 0;

/** Stable client-only React key for a RepeaterItem; stored in a WeakMap so it never leaks into payloads. */
export function getItemUid(item: RepeaterItem): string {
  const existing = itemUids.get(item);
  if (existing) return existing;
  const fresh = `ri-${++nextUidSeq}`;
  itemUids.set(item, fresh);
  return fresh;
}

/** Copies the client-only React key from `from` to `to` when updating an item immutably in place. */
export function transferItemUid(from: RepeaterItem, to: RepeaterItem): RepeaterItem {
  itemUids.set(to, getItemUid(from));
  return to;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isArrayField(field: Field): boolean {
  return (
    field.type === "multi_select" ||
    field.type === "checkbox_list" ||
    field.type === "tags" ||
    field.type === "repeater" ||
    (field.type === "file_upload" && Boolean(field.multiple))
  );
}

export function asRepeaterItems(value: FieldValue | undefined): RepeaterItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is RepeaterItem => isPlainObject(entry));
}

export function deepCloneFieldValue(value: FieldValue, preserveUids = false): FieldValue {
  if (!Array.isArray(value)) return value;
  if (value.every((entry): entry is string => typeof entry === "string")) {
    return [...value];
  }
  return value
    .filter((entry): entry is RepeaterItem => isPlainObject(entry))
    .map((item) => {
      const cloned: RepeaterItem = {};
      for (const [k, v] of Object.entries(item)) {
        cloned[k] = deepCloneFieldValue(v, preserveUids);
      }
      return preserveUids ? transferItemUid(item, cloned) : cloned;
    });
}

export function normalizeRepeaterItem(field: RepeaterField, raw: RepeaterItem): RepeaterItem {
  const out: RepeaterItem = {};
  if (field.item_key && typeof raw[field.item_key] === "string" && raw[field.item_key] !== "") {
    out[field.item_key] = raw[field.item_key]!;
  }
  if (field.lock_field && typeof raw[field.lock_field] === "boolean") {
    out[field.lock_field] = raw[field.lock_field]!;
  }
  for (const sf of field.fields) {
    if (sf.name in raw) {
      out[sf.name] = normalizeFieldValue(sf, raw[sf.name]);
    }
  }
  return out;
}

export function normalizeFieldValue(field: Field, value: FieldValue | undefined): FieldValue {
  if (field.type === "repeater") {
    if (!Array.isArray(value)) return [];
    return value
      .filter((entry): entry is RepeaterItem => isPlainObject(entry))
      .map((item) => normalizeRepeaterItem(field, item));
  }
  if (isArrayField(field)) {
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  }
  return Array.isArray(value) ? null : (value ?? null);
}

export function defaultFieldValue(field: Field): FieldValue {
  if (field.type === "repeater") {
    return field.default ? normalizeFieldValue(field, deepCloneFieldValue(field.default)) : [];
  }
  if (field.default !== undefined) {
    return normalizeFieldValue(field, deepCloneFieldValue(field.default));
  }
  if (field.type === "toggle") return false;
  return isArrayField(field) ? [] : null;
}

export function createEmptyRepeaterItem(field: RepeaterField): RepeaterItem {
  const item: RepeaterItem = {};
  for (const sf of field.fields) {
    item[sf.name] = defaultFieldValue(sf);
  }
  return item;
}

/** Clones an item for `cloneable`: strips `item_key`, resets `lock_field` to false, recursively for level 2. */
export function cloneRepeaterItem(field: RepeaterField, source: RepeaterItem): RepeaterItem {
  const out: RepeaterItem = {};
  if (field.lock_field) {
    out[field.lock_field] = false;
  }
  for (const sf of field.fields) {
    if (!(sf.name in source)) continue;
    if (sf.type === "repeater") {
      out[sf.name] = asRepeaterItems(source[sf.name]).map((child) => cloneRepeaterItem(sf, child));
    } else {
      out[sf.name] = deepCloneFieldValue(source[sf.name]!);
    }
  }
  return out;
}

/** Clones a Repeater item for `resetForCreateAnother`: strips `item_key` & `lock_field`, drops uploads & credentials. */
export function cloneRepeaterItemForCreateAnother(field: RepeaterField, source: RepeaterItem): RepeaterItem {
  const out: RepeaterItem = {};
  if (field.lock_field) {
    out[field.lock_field] = false;
  }
  for (const sf of field.fields) {
    if (sf.type === "file_upload" || isSensitiveFieldName(sf.name)) {
      out[sf.name] = defaultFieldValue(sf);
      continue;
    }
    if (!(sf.name in source)) {
      out[sf.name] = defaultFieldValue(sf);
      continue;
    }
    if (sf.type === "repeater") {
      out[sf.name] = asRepeaterItems(source[sf.name]).map((child) => cloneRepeaterItemForCreateAnother(sf, child));
    } else {
      out[sf.name] = deepCloneFieldValue(source[sf.name]!);
    }
  }
  return out;
}

/** Builds the condition evaluation scope for one Repeater item (siblings + `item_key` + `lock_field`, missing lock = false). */
export function itemScopeValues(field: RepeaterField, item: RepeaterItem): Record<string, FieldValue> {
  const scope: Record<string, FieldValue> = { ...item };
  if (field.lock_field && scope[field.lock_field] === undefined) {
    scope[field.lock_field] = false;
  }
  return scope;
}

export function isItemDirectlyLocked(field: RepeaterField, item: RepeaterItem): boolean {
  return Boolean(field.lock_field && item[field.lock_field] === true);
}

/** True when any nested Repeater item inside `item` has its lock flag set to true. */
export function hasLockedDescendant(field: RepeaterField, item: RepeaterItem): boolean {
  for (const sf of field.fields) {
    if (sf.type !== "repeater") continue;
    const children = asRepeaterItems(item[sf.name]);
    for (const child of children) {
      if (isItemDirectlyLocked(sf, child) || hasLockedDescendant(sf, child)) {
        return true;
      }
    }
  }
  return false;
}

/** True when deleting an item should ask for confirmation (persisted item or any non-default entered data). */
export function itemHasData(field: RepeaterField, item: RepeaterItem): boolean {
  if (field.item_key && typeof item[field.item_key] === "string" && item[field.item_key] !== "") {
    return true;
  }
  for (const sf of field.fields) {
    const val = item[sf.name];
    if (sf.type === "repeater") {
      if (asRepeaterItems(val).length > 0) return true;
      continue;
    }
    const def = defaultFieldValue(sf);
    if (sameFieldValue(sf, val, def)) continue;
    if (!isBlank(val ?? null)) return true;
  }
  return false;
}

/**
 * Canonicalizes a field value across all 15 field types for dirty-checking against `baseline` (schema/v1 1.20):
 * - `text`, `textarea`, `select`, `radio`, `date`, `json`: `undefined | null | ""` -> `null`, else `String(raw)`.
 * - `datetime`: `undefined | null | ""` -> `null`, valid RFC 3339 timestamp -> epoch ms, partial invalid string -> kept.
 * - `number`, `money`: `undefined | null | ""` -> `null`, finite number or numeric string -> `Number(raw)`.
 * - `toggle`: `Boolean(raw ?? false)` so `null` from DB and `false` default match.
 * - `multi_select`, `checkbox_list`: sorted unique `string[]` (order-independent set).
 * - `tags`: `string[]` preserving tag order.
 * - `file_upload`: `string[]` (`null | undefined | ""` -> `[]`, single `string` -> `[s]`).
 * - `repeater`: strips client WeakMap UIDs and server `lock_field`, omits hidden/disabled sub-fields, and recurses.
 */
export function canonicalFieldValue(field: Field, raw: FieldValue | undefined): unknown {
  switch (field.type) {
    case "text":
    case "textarea":
    case "select":
    case "radio":
    case "date":
    case "json":
      if (raw === undefined || raw === null || raw === "") return null;
      return Array.isArray(raw) ? null : String(raw);
    case "datetime": {
      if (raw === undefined || raw === null || raw === "") return null;
      if (Array.isArray(raw)) return null;
      const str = String(raw);
      if (str.trim() === "") return null;
      const ms = Date.parse(str);
      return Number.isFinite(ms) ? ms : str;
    }
    case "number":
    case "money": {
      if (raw === undefined || raw === null || raw === "") return null;
      if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
      if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (trimmed === "") return null;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) ? parsed : raw;
      }
      return null;
    }
    case "toggle":
      return Boolean(Array.isArray(raw) ? false : (raw ?? false));
    case "multi_select":
    case "checkbox_list": {
      if (!Array.isArray(raw)) return [];
      const unique = new Set<string>();
      for (const entry of raw) {
        if (typeof entry === "string") unique.add(entry);
      }
      return [...unique].sort();
    }
    case "tags":
      return Array.isArray(raw) ? raw.filter((entry): entry is string => typeof entry === "string") : [];
    case "file_upload":
      if (raw === undefined || raw === null || raw === "") return [];
      if (typeof raw === "string") return [raw];
      if (Array.isArray(raw)) return raw.filter((entry): entry is string => typeof entry === "string" && entry !== "");
      return [];
    case "repeater":
      return asRepeaterItems(raw).map((item) => {
        const scope = itemScopeValues(field, item);
        const { visible, disabled } = resolveFieldStates(field.fields, scope);
        const out: Record<string, unknown> = {};
        if (field.item_key && typeof item[field.item_key] === "string" && item[field.item_key] !== "") {
          out[field.item_key] = item[field.item_key];
        }
        for (const sf of field.fields) {
          if (!visible.has(sf.name) || disabled.has(sf.name)) continue;
          out[sf.name] = canonicalFieldValue(sf, item[sf.name]);
        }
        return out;
      });
  }
}

export function sameFieldValue(field: Field, a: FieldValue | undefined, b: FieldValue | undefined): boolean {
  return equalUnknownValue(canonicalFieldValue(field, a), canonicalFieldValue(field, b));
}

export function equalFieldValue(a: FieldValue | undefined, b: FieldValue | undefined): boolean {
  const left = a ?? null;
  const right = b ?? null;
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) return false;
    return left.every((entry, index) => equalUnknownValue(entry, right[index]));
  }
  return false;
}

function equalUnknownValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((entry, index) => equalUnknownValue(entry, b[index]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const aKeys = Object.keys(a).filter((k) => a[k] !== undefined);
    const bKeys = Object.keys(b).filter((k) => b[k] !== undefined);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((k) => equalUnknownValue(a[k], b[k]));
  }
  return false;
}

/**
 * Serializes Repeater items for submission:
 * - preserves `item_key` on existing items only (absent on new/cloned items);
 * - omits renderer-internal IDs and server-owned `lock_field`;
 * - omits hidden (`visible_when` false) and disabled (`disabled` / `disabled_when`) sub-fields;
 * - converts blank strings to `null` and recurses into level-2 Repeaters.
 */
export function serializeRepeaterItems(field: RepeaterField, items: readonly RepeaterItem[]): RepeaterItem[] {
  return items.map((item) => {
    const scope = itemScopeValues(field, item);
    const { visible, disabled } = resolveFieldStates(field.fields, scope);
    const out: RepeaterItem = {};
    if (field.item_key && typeof item[field.item_key] === "string" && item[field.item_key] !== "") {
      out[field.item_key] = item[field.item_key]!;
    }
    for (const sf of field.fields) {
      if (!visible.has(sf.name) || disabled.has(sf.name)) continue;
      if (sf.type === "repeater") {
        out[sf.name] = serializeRepeaterItems(sf, asRepeaterItems(item[sf.name]));
      } else if (isArrayField(sf)) {
        const raw = item[sf.name];
        out[sf.name] = Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
      } else {
        const raw = item[sf.name] ?? null;
        if (Array.isArray(raw)) {
          out[sf.name] = null;
        } else {
          out[sf.name] = typeof raw === "string" && isBlank(raw) ? null : raw;
        }
      }
    }
    return out;
  });
}

/**
 * Serializes one Repeater item for `POST _options` (`OptionsRequest.item` and items inside `OptionsRequest.form`):
 * omits hidden sub-fields (`visible_when` false) and server-owned `lock_field`, preserves `item_key` on existing
 * items, keeps visible disabled sub-fields so callbacks can inspect locked items, and recurses into level-2 Repeaters.
 */
export function serializeVisibleRepeaterItem(field: RepeaterField, item: RepeaterItem): Record<string, unknown> {
  const scope = itemScopeValues(field, item);
  const { visible } = resolveFieldStates(field.fields, scope);
  const out: Record<string, unknown> = {};
  if (field.item_key && typeof item[field.item_key] === "string" && item[field.item_key] !== "") {
    out[field.item_key] = item[field.item_key]!;
  }
  for (const sf of field.fields) {
    if (!visible.has(sf.name)) continue;
    if (sf.type === "repeater") {
      out[sf.name] = asRepeaterItems(item[sf.name]).map((child) => serializeVisibleRepeaterItem(sf, child));
    } else if (isArrayField(sf)) {
      const raw = item[sf.name];
      out[sf.name] = Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
    } else {
      const raw = item[sf.name] ?? null;
      if (Array.isArray(raw)) {
        out[sf.name] = null;
      } else {
        out[sf.name] = typeof raw === "string" && isBlank(raw) ? null : raw;
      }
    }
  }
  return out;
}

/**
 * Builds the `OptionsRequest.form` snapshot for a form or action dialog: includes all currently visible fields
 * (even unchanged or disabled ones) and omits hidden fields (`visible_when` false), matching save visibility rules.
 */
export function snapshotVisibleForm(
  fields: readonly Field[],
  values: Readonly<Record<string, FieldValue | undefined>>,
): Record<string, unknown> {
  const { visible } = resolveFieldStates(fields, values);
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (!visible.has(f.name)) continue;
    if (f.type === "repeater") {
      out[f.name] = asRepeaterItems(values[f.name]).map((item) => serializeVisibleRepeaterItem(f, item));
    } else if (isArrayField(f)) {
      const raw = values[f.name];
      out[f.name] = Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
    } else {
      const raw = values[f.name] ?? null;
      if (Array.isArray(raw)) {
        out[f.name] = null;
      } else {
        out[f.name] = typeof raw === "string" && isBlank(raw) ? null : raw;
      }
    }
  }
  return out;
}

/**
 * Clears the value of any `options_from_server` field in `fields` whose `depends_on` includes a field whose
 * effective value changed between `prevValues` and `nextValues` (iterating to fixpoint for chained dependencies).
 */
export function clearDependentFields<T extends Record<string, FieldValue>>(
  fields: readonly Field[],
  prevValues: Readonly<Record<string, FieldValue | undefined>>,
  nextValues: T,
  scopeOf?: (values: Readonly<Record<string, FieldValue | undefined>>) => Readonly<Record<string, FieldValue | undefined>>,
): { values: T; cleared: string[] } {
  const dependents = fields.filter(
    (f): f is SelectField | MultiSelectField =>
      (f.type === "select" || f.type === "multi_select") &&
      Boolean(f.options_from_server) &&
      Array.isArray(f.depends_on) &&
      f.depends_on.length > 0,
  );
  if (dependents.length === 0) return { values: nextValues, cleared: [] };

  const prevEffective = resolveFieldStates(fields, scopeOf ? scopeOf(prevValues) : prevValues).effectiveValues;
  let current: Record<string, FieldValue> = nextValues;
  const cleared: string[] = [];
  const clearedSet = new Set<string>();

  for (let pass = 0; pass < dependents.length; pass++) {
    const currentEffective = resolveFieldStates(fields, scopeOf ? scopeOf(current) : current).effectiveValues;
    let changedInPass = false;
    for (const dep of dependents) {
      if (clearedSet.has(dep.name)) continue;
      const depChanged = dep.depends_on!.some(
        (src) => !equalFieldValue(prevEffective[src], currentEffective[src]),
      );
      if (!depChanged) continue;
      const empty: FieldValue = dep.type === "multi_select" ? [] : null;
      clearedSet.add(dep.name);
      if (!equalFieldValue(current[dep.name], empty)) {
        if (current === nextValues) current = { ...nextValues };
        current[dep.name] = empty;
        cleared.push(dep.name);
        changedInPass = true;
      }
    }
    if (!changedInPass) break;
  }

  return { values: current as T, cleared };
}

/** Checks whether a `fill_form` JSON value matches the declared shape of `field`. */
export function isValidValueForField(field: Field, raw: unknown): raw is FieldValue {
  switch (field.type) {
    case "text":
    case "textarea":
    case "select":
    case "radio":
    case "date":
    case "datetime":
    case "json":
      return raw === null || typeof raw === "string";
    case "number":
    case "money":
      return raw === null || (typeof raw === "number" && Number.isFinite(raw));
    case "toggle":
      return raw === null || typeof raw === "boolean";
    case "multi_select":
    case "checkbox_list":
    case "tags":
      return Array.isArray(raw) && raw.every((entry) => typeof entry === "string");
    case "file_upload":
      return field.multiple
        ? Array.isArray(raw) && raw.every((entry) => typeof entry === "string")
        : raw === null || typeof raw === "string";
    case "repeater": {
      if (raw === null) return true;
      if (!Array.isArray(raw)) return false;
      return raw.every((entry) => {
        if (!isPlainObject(entry)) return false;
        if (field.item_key && field.item_key in entry && entry[field.item_key] !== undefined) {
          if (typeof entry[field.item_key] !== "string") return false;
        }
        if (field.lock_field && field.lock_field in entry && entry[field.lock_field] !== undefined) {
          if (typeof entry[field.lock_field] !== "boolean") return false;
        }
        for (const sf of field.fields) {
          if (sf.name in entry && entry[sf.name] !== undefined) {
            if (!isValidValueForField(sf, entry[sf.name])) return false;
          }
        }
        return true;
      });
    }
  }
}

/** Collects dotted client validation errors for a Repeater and its visible, enabled sub-fields recursively. */
export function collectRepeaterClientErrors(
  field: RepeaterField,
  value: FieldValue | undefined,
  prefix: string,
  t: Text,
  locale: Locale,
  disabled: boolean,
  out: Record<string, string>,
): void {
  if (disabled) return;
  const topErr = checkField(field, value, t, locale, false);
  if (topErr) out[prefix] = topErr;

  const items = asRepeaterItems(value);
  items.forEach((item, index) => {
    const scope = itemScopeValues(field, item);
    const { visible, disabled: subDisabled } = resolveFieldStates(field.fields, scope);
    for (const sf of field.fields) {
      if (!visible.has(sf.name) || subDisabled.has(sf.name)) continue;
      const path = `${prefix}.${index}.${sf.name}`;
      if (sf.type === "repeater") {
        collectRepeaterClientErrors(sf, item[sf.name], path, t, locale, false, out);
      } else {
        const err = checkField(sf, item[sf.name], t, locale, false);
        if (err) out[path] = err;
      }
    }
  });
}

/** Collects all currently visible/active field paths (including nested repeater sub-fields) so submit marks them shown. */
export function collectActiveFieldPaths(
  fields: readonly Field[],
  values: Readonly<Record<string, FieldValue | undefined>>,
  prefix = "",
): string[] {
  const { visible } = resolveFieldStates(fields, values);
  const paths: string[] = [];
  for (const field of fields) {
    if (!visible.has(field.name)) continue;
    const path = prefix ? `${prefix}.${field.name}` : field.name;
    paths.push(path);
    if (field.type === "repeater") {
      const items = asRepeaterItems(values[field.name]);
      items.forEach((item, index) => {
        const itemPath = `${path}.${index}`;
        paths.push(itemPath);
        const scope = itemScopeValues(field, item);
        paths.push(...collectActiveFieldPaths(field.fields, scope, itemPath));
      });
    }
  }
  return paths;
}

/** Returns the first visible, enabled field path (in declaration/DOM order) present in `errorsByPath`. */
export function findFirstErrorPath(
  fields: readonly Field[],
  values: Readonly<Record<string, FieldValue | undefined>>,
  errorsByPath: Readonly<Record<string, string>>,
  prefix = "",
): string | undefined {
  const { visible, disabled } = resolveFieldStates(fields, values);
  for (const field of fields) {
    if (!visible.has(field.name) || disabled.has(field.name)) continue;
    const path = prefix ? `${prefix}.${field.name}` : field.name;
    if (field.type === "repeater") {
      if (errorsByPath[path]) return path;
      const items = asRepeaterItems(values[field.name]);
      for (let i = 0; i < items.length; i++) {
        const itemPath = `${path}.${i}`;
        const scope = itemScopeValues(field, items[i]!);
        const child = findFirstErrorPath(field.fields, scope, errorsByPath, itemPath);
        if (child) return child;
        if (errorsByPath[itemPath]) return itemPath;
      }
    } else if (errorsByPath[path]) {
      return path;
    }
  }
  return undefined;
}
