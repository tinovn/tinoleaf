// Values, errors, visibility/disabled state, one-step fill_form undo, and sending of a create or edit form.
// - Start: the record's values when editing, else each field's `default` (a switch without one starts off).
// - `visible_when` runs in dependency order (hidden fields count as `null`), then `disabled_when` runs on that state.
// - Hidden fields are skipped in validation and omitted from payloads; Repeater items drop hidden/disabled sub-fields.
// - Browser rules (client-rules.ts) show when a field is left and on save; a 422 maps exact dotted paths (`items.2.title`,
//   `items.2.options.0.label`) to sub-fields and wins until that path changes; the first error gets focus.
// - Editing sends only the fields changed since the record was loaded or last saved.
import { useCallback, useMemo, useRef, useState } from "react";
import { isApiError, type ApiError } from "../api/errors";
import { useText } from "../i18n";
import type {
  Field,
  FieldValue,
  Locale,
  RecordConflictError,
  RecordData,
  RecordInput,
  RepeaterItem,
} from "../schema";
import { checkField, isBlank } from "./client-rules";
import { resolveFieldStates } from "./field-condition";
import { mapErrors } from "./map-errors";
import {
  asRepeaterItems,
  canonicalFieldValue,
  clearDependentFields,
  cloneRepeaterItemForCreateAnother,
  collectActiveFieldPaths,
  collectRepeaterClientErrors,
  deepCloneFieldValue,
  defaultFieldValue,
  equalFieldValue,
  findFirstErrorPath,
  getItemUid,
  isArrayField,
  isPlainObject,
  isSensitiveFieldName,
  isValidValueForField,
  normalizeFieldValue,
  sameFieldValue,
  serializeRepeaterItems,
} from "./repeater-utils";

export { canonicalFieldValue, equalFieldValue, sameFieldValue };

export type Values = Record<string, FieldValue>;

export type FormBanner =
  | { kind: "invalid"; other: string[] }
  | { kind: "error"; error: ApiError | Error };

function cloneValues(values: Values, preserveUids = false): Values {
  const out: Values = {};
  for (const [k, v] of Object.entries(values)) {
    out[k] = deepCloneFieldValue(v, preserveUids);
  }
  return out;
}

export function initialValues(fields: readonly Field[], record?: RecordData): Values {
  return Object.fromEntries(
    fields.map((f) => [f.name, record ? normalizeFieldValue(f, record.data[f.name]) : defaultFieldValue(f)]),
  );
}

/**
 * What is sent: only the form's own visible, enabled fields; empty text counts as empty. Creating: empty fields
 * are left out. Editing (`loaded` given), with null for a scalar field emptied or [] for a cleared list:
 * only the fields changed since the record was loaded or last saved — an absent field is kept by the server, so a
 * change someone else made meanwhile to another field is not written back with the old value.
 */
export function payloadOf(fields: readonly Field[], values: Values, loaded?: Values): RecordInput {
  const { visible, disabled } = resolveFieldStates(fields, values);
  const input: RecordInput = {};
  for (const f of fields) {
    if (!visible.has(f.name) || disabled.has(f.name)) continue;
    if (f.type === "repeater") {
      const serialized = serializeRepeaterItems(f, asRepeaterItems(values[f.name]));
      if (loaded) {
        if (sameFieldValue(f, values[f.name], loaded[f.name])) continue;
        input[f.name] = serialized;
      } else if (serialized.length > 0) {
        input[f.name] = serialized;
      }
      continue;
    }
    const empty: FieldValue = isArrayField(f) ? [] : null;
    const value = values[f.name] ?? empty;
    if (loaded && sameFieldValue(f, value, loaded[f.name] ?? empty)) continue;
    if (Array.isArray(value)) {
      if (!loaded && value.length === 0) continue;
      input[f.name] = deepCloneFieldValue(value);
      continue;
    }
    const sent = typeof value === "string" && isBlank(value) ? null : value;
    // Creating: an empty field is left out, so the app uses its default (http-contract.md: optional = no key).
    // Editing: null clears the stored value.
    if (!loaded && sent === null) continue;
    input[f.name] = sent;
  }
  return input;
}

function pruneRepeaterServerErrors(
  prev: Record<string, string>,
  fieldName: string,
  oldItems: readonly RepeaterItem[],
  newItems: readonly RepeaterItem[],
): Record<string, string> {
  const prefix = `${fieldName}.`;
  const hasAny = fieldName in prev || Object.keys(prev).some((k) => k.startsWith(prefix));
  if (!hasAny) return prev;

  const sameOrder =
    oldItems.length === newItems.length &&
    oldItems.every((item, idx) => getItemUid(item) === getItemUid(newItems[idx]!));

  const next = { ...prev };
  delete next[fieldName];

  if (!sameOrder) {
    for (const k of Object.keys(next)) {
      if (k.startsWith(prefix)) delete next[k];
    }
    return next;
  }

  for (const k of Object.keys(next)) {
    if (!k.startsWith(prefix)) continue;
    const rest = k.slice(prefix.length).split(".");
    const idx = Number.parseInt(rest[0] ?? "", 10);
    if (!Number.isInteger(idx) || idx < 0 || idx >= newItems.length) {
      delete next[k];
      continue;
    }
    const oldItem = oldItems[idx]!;
    const newItem = newItems[idx]!;
    if (rest.length === 1) {
      if (!equalFieldValue([oldItem], [newItem])) delete next[k];
      continue;
    }
    const subName = rest[1]!;
    const oldSub = oldItem[subName];
    const newSub = newItem[subName];
    if (rest.length === 2) {
      if (!equalFieldValue(oldSub, newSub)) delete next[k];
      continue;
    }
    // Level-2 repeater path: items.i.sub.j(.leaf)
    const oldChildren = asRepeaterItems(oldSub);
    const newChildren = asRepeaterItems(newSub);
    const childSameOrder =
      oldChildren.length === newChildren.length &&
      oldChildren.every((c, ci) => getItemUid(c) === getItemUid(newChildren[ci]!));
    if (!childSameOrder) {
      delete next[k];
      continue;
    }
    const childIdx = Number.parseInt(rest[2] ?? "", 10);
    if (!Number.isInteger(childIdx) || childIdx < 0 || childIdx >= newChildren.length) {
      delete next[k];
      continue;
    }
    const leafName = rest[3];
    if (!leafName) {
      if (!equalFieldValue([oldChildren[childIdx]!], [newChildren[childIdx]!])) delete next[k];
    } else if (!equalFieldValue(oldChildren[childIdx]![leafName], newChildren[childIdx]![leafName])) {
      delete next[k];
    }
  }
  return next;
}

export interface FormState {
  values: Values;
  baseline: Values;
  loadedVersion: string | undefined;
  labels: Readonly<Record<string, string>>;
  multiLabels: Readonly<Record<string, Readonly<Record<string, string>>>>;
  conflict: RecordConflictError | null;
  conflictDialogOpen: boolean;
  openConflictDialog: () => void;
  dismissConflictDialog: () => void;
  reloadFromConflict: () => void;
  overwriteConflict: <T>(send: (input: RecordInput) => Promise<T>) => Promise<T | undefined>;
  setValue: (name: string, value: FieldValue) => void;
  blur: (path: string) => void;
  errorOf: (path: string) => string | undefined;
  hasErrorUnder: (prefix: string) => boolean;
  errorRevision: number;
  isVisible: (name: string) => boolean;
  isDisabled: (name: string) => boolean;
  effectiveValues: Readonly<Record<string, FieldValue>>;
  banner: FormBanner | null;
  submitting: boolean;
  dirty: boolean;
  canUndo: boolean;
  applyFillForm: (fillForm: Record<string, FieldValue>) => boolean;
  undo: () => void;
  reset: () => void;
  /** Resets non-kept fields after 'Save and create another', updates baseline so dirty=false, returns first focusable field. */
  resetForCreateAnother: () => string | undefined;
  /** Clears an `unauthenticated` submit error banner once the session is restored in another tab. */
  clearUnauthenticatedBanner: () => void;
  /** Surfaces a pre-flight error banner (such as working-context check failure after session recovery) without clearing input. */
  reportError: (error: ApiError | Error) => void;
  /** Checks, sends and handles the answer; resolves to the server's result, or undefined when not saved. */
  submit: <T>(send: (input: RecordInput) => Promise<T>) => Promise<T | undefined>;
}

export function useFormState(
  fields: readonly Field[],
  initial: Values,
  locale: Locale,
  focusField: (path: string) => void,
  editing = false,
  initialRecord?: Pick<RecordData, "version" | "labels" | "multi_labels">,
): FormState {
  const t = useText();
  const [values, setValues] = useState(initial);
  const valuesRef = useRef(initial);
  const [baseline, setBaseline] = useState(() => cloneValues(initial, true));
  const [loadedVersion, setLoadedVersion] = useState<string | undefined>(initialRecord?.version);
  const loadedVersionRef = useRef<string | undefined>(initialRecord?.version);
  const [labels, setLabels] = useState<Readonly<Record<string, string>>>(() => initialRecord?.labels ?? {});
  const [multiLabels, setMultiLabels] = useState<Readonly<Record<string, Readonly<Record<string, string>>>>>(
    () => initialRecord?.multi_labels ?? {},
  );
  const [conflict, setConflict] = useState<RecordConflictError | null>(null);
  const [conflictDialogOpen, setConflictDialogOpen] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<Values | null>(null);
  const undoRef = useRef<Values | null>(null);
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set());
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [errorRevision, setErrorRevision] = useState(0);
  const [banner, setBanner] = useState<FormBanner | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // A second click before React re-renders must not send twice.
  const inFlight = useRef(false);

  const fieldByName = useMemo(() => new Map(fields.map((f) => [f.name, f])), [fields]);

  const {
    visible: visibleFields,
    disabled: disabledFields,
    effectiveValues,
  } = useMemo(() => resolveFieldStates(fields, values), [fields, values]);

  const isVisible = useCallback((name: string) => visibleFields.has(name), [visibleFields]);
  const isDisabled = useCallback((name: string) => disabledFields.has(name), [disabledFields]);

  const clientErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    for (const f of fields) {
      if (!visibleFields.has(f.name) || disabledFields.has(f.name)) continue;
      if (f.type === "repeater") {
        collectRepeaterClientErrors(f, values[f.name], f.name, t, locale, false, errors);
      } else {
        const error = checkField(f, values[f.name], t, locale, false);
        if (error) errors[f.name] = error;
      }
    }
    return errors;
  }, [fields, values, t, locale, visibleFields, disabledFields]);

  const setValue = useCallback(
    (name: string, value: FieldValue) => {
      const field = fieldByName.get(name);
      const prev = valuesRef.current;
      const { values: nextValues, cleared } = clearDependentFields(fields, prev, { ...prev, [name]: value });
      valuesRef.current = nextValues;
      setValues(nextValues);
      if (field?.type === "repeater") {
        const oldItems = asRepeaterItems(prev[name]);
        const newItems = asRepeaterItems(value);
        setServerErrors((e) => {
          const pruned = pruneRepeaterServerErrors(e, name, oldItems, newItems);
          if (cleared.length === 0) return pruned;
          const rest = { ...pruned };
          for (const dep of cleared) delete rest[dep];
          return rest;
        });
      } else {
        setServerErrors((e) => {
          const toDrop = [name, ...cleared].filter((k) => k in e);
          if (toDrop.length === 0) return e;
          const rest = { ...e };
          for (const k of toDrop) delete rest[k];
          return rest;
        });
      }
      if (undoRef.current !== null) {
        undoRef.current = null;
        setUndoSnapshot(null);
      }
    },
    [fieldByName, fields],
  );

  const blur = useCallback((path: string) => setShown((s) => (s.has(path) ? s : new Set(s).add(path))), []);

  const errorOf = useCallback(
    (path: string) => serverErrors[path] ?? (shown.has(path) ? clientErrors[path] : undefined),
    [serverErrors, shown, clientErrors],
  );

  const hasErrorUnder = useCallback(
    (prefix: string) => {
      const dotted = `${prefix}.`;
      for (const k of Object.keys(serverErrors)) {
        if (k === prefix || k.startsWith(dotted)) return true;
      }
      for (const k of Object.keys(clientErrors)) {
        if (shown.has(k) && (k === prefix || k.startsWith(dotted))) return true;
      }
      return false;
    },
    [serverErrors, clientErrors, shown],
  );

  const applyFillForm = useCallback(
    (rawFill: Record<string, FieldValue>): boolean => {
      if (!isPlainObject(rawFill)) return false;
      const updates: Values = {};
      let matched = 0;
      for (const field of fields) {
        if (!(field.name in rawFill)) continue;
        const raw = rawFill[field.name];
        if (!isValidValueForField(field, raw)) continue;
        updates[field.name] = normalizeFieldValue(field, deepCloneFieldValue(raw));
        matched++;
      }
      if (matched === 0) return false;
      const snapshot = cloneValues(valuesRef.current, true);
      const merged = { ...valuesRef.current, ...updates };
      const { values: withCleared, cleared } = clearDependentFields(fields, valuesRef.current, merged);
      // Preserve any dependent value explicitly provided by `fill_form`, while clearing stale ones omitted from it.
      const nextValues = { ...withCleared, ...updates };
      const droppedByDep = cleared.filter((name) => !(name in updates));
      undoRef.current = snapshot;
      valuesRef.current = nextValues;
      setUndoSnapshot(snapshot);
      setValues(nextValues);
      setServerErrors((prev) => {
        const next = { ...prev };
        for (const name of [...Object.keys(updates), ...droppedByDep]) {
          delete next[name];
          const prefix = `${name}.`;
          for (const k of Object.keys(next)) {
            if (k.startsWith(prefix)) delete next[k];
          }
        }
        return next;
      });
      setBanner(null);
      return true;
    },
    [fields],
  );

  const undo = useCallback(() => {
    const snap = undoRef.current;
    if (!snap) return;
    undoRef.current = null;
    valuesRef.current = snap;
    setUndoSnapshot(null);
    setValues(snap);
    setServerErrors({});
    setBanner(null);
  }, []);

  const executeSend = async <T,>(
    payload: RecordInput,
    nextValuesForBaseline: Values,
    send: (input: RecordInput) => Promise<T>,
  ): Promise<T | undefined> => {
    inFlight.current = true;
    setSubmitting(true);
    setBanner(null);
    try {
      const result = await send(payload);
      const { visible: nextVis, disabled: nextDis } = resolveFieldStates(fields, nextValuesForBaseline);
      setBaseline((prev) => {
        const next = { ...prev };
        for (const f of fields) {
          if (nextVis.has(f.name) && !nextDis.has(f.name)) {
            next[f.name] = deepCloneFieldValue(nextValuesForBaseline[f.name] ?? (isArrayField(f) ? [] : null), true);
          }
        }
        return next;
      });
      undoRef.current = null;
      setUndoSnapshot(null);
      setServerErrors({});
      setShown(new Set());
      setConflict(null);
      setConflictDialogOpen(false);
      return result;
    } catch (err) {
      if (isApiError(err, "conflict") && err.conflict) {
        setConflict(err.conflict);
        setConflictDialogOpen(true);
      } else if (isApiError(err, "validation")) {
        const mapped = mapErrors(err.fieldErrors, fields.map((f) => f.name));
        const nextErrors: Record<string, string> = { ...mapped.byPath };
        for (const f of fields) {
          if (f.type !== "repeater" && mapped.byField[f.name] && !nextErrors[f.name]) {
            nextErrors[f.name] = mapped.byField[f.name]!;
          }
        }
        setServerErrors(nextErrors);
        setErrorRevision((n) => n + 1);
        setBanner({ kind: "invalid", other: mapped.other });
        const first = findFirstErrorPath(fields, nextValuesForBaseline, nextErrors);
        if (first) focusField(first);
      } else if (isApiError(err, "user-changed")) {
        // The session guard is reloading the page.
      } else {
        // A 401 lands here only while the page is held (unsaved input): the banner says to sign in again.
        setBanner({ kind: "error", error: err instanceof Error ? err : new Error(String(err)) });
      }
      return undefined;
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const validateBeforeSend = (): boolean => {
    const activePaths = collectActiveFieldPaths(fields, values);
    setShown(new Set(activePaths));
    const pendingClientErrors: Record<string, string> = {};
    for (const [path, msg] of Object.entries(clientErrors)) {
      if (!serverErrors[path]) pendingClientErrors[path] = msg;
    }
    const firstInvalidPath = findFirstErrorPath(fields, values, pendingClientErrors);
    if (firstInvalidPath) {
      setErrorRevision((n) => n + 1);
      setBanner({ kind: "invalid", other: [] });
      focusField(firstInvalidPath);
      return false;
    }
    return true;
  };

  const submit = async <T,>(send: (input: RecordInput) => Promise<T>): Promise<T | undefined> => {
    if (inFlight.current) return undefined;
    if (!validateBeforeSend()) return undefined;
    const payload = payloadOf(fields, values, editing ? baseline : undefined);
    if (editing && loadedVersionRef.current) {
      payload._expected_version = loadedVersionRef.current;
    }
    return executeSend(payload, values, send);
  };

  const openConflictDialog = useCallback(() => {
    if (conflict) setConflictDialogOpen(true);
  }, [conflict]);

  const dismissConflictDialog = useCallback(() => {
    setConflictDialogOpen(false);
  }, []);

  const reloadFromConflict = useCallback(() => {
    if (!conflict) return;
    loadedVersionRef.current = conflict.current_version;
    setLoadedVersion(conflict.current_version);
    if (conflict.current_data) {
      const serverData = conflict.current_data;
      const nextValues: Values = {};
      for (const f of fields) {
        if (Object.prototype.hasOwnProperty.call(serverData, f.name)) {
          nextValues[f.name] = normalizeFieldValue(f, deepCloneFieldValue(serverData[f.name] ?? null));
        } else {
          nextValues[f.name] = deepCloneFieldValue(baseline[f.name] ?? defaultFieldValue(f), true);
        }
      }
      valuesRef.current = nextValues;
      setValues(nextValues);
      setBaseline(cloneValues(nextValues, true));
      setLabels(conflict.current_labels ?? {});
      setMultiLabels(conflict.current_multi_labels ?? {});
    }
    undoRef.current = null;
    setUndoSnapshot(null);
    setServerErrors({});
    setShown(new Set());
    setBanner(null);
    setConflict(null);
    setConflictDialogOpen(false);
  }, [baseline, conflict, fields]);

  const overwriteConflict = async <T,>(send: (input: RecordInput) => Promise<T>): Promise<T | undefined> => {
    if (inFlight.current || !conflict) return undefined;
    if (!validateBeforeSend()) {
      setConflictDialogOpen(false);
      return undefined;
    }

    const userDirty = new Set<string>();
    for (const f of fields) {
      if (!sameFieldValue(f, values[f.name], baseline[f.name])) {
        userDirty.add(f.name);
      }
    }

    const mergedValues = cloneValues(values, true);
    const mergedBaseline = cloneValues(baseline, true);
    if (conflict.current_data) {
      const serverData = conflict.current_data;
      const serverLabels = conflict.current_labels;
      const serverMultiLabels = conflict.current_multi_labels;
      for (const f of fields) {
        if (userDirty.has(f.name)) continue;
        if (Object.prototype.hasOwnProperty.call(serverData, f.name)) {
          const synced = normalizeFieldValue(f, deepCloneFieldValue(serverData[f.name] ?? null));
          mergedValues[f.name] = synced;
          mergedBaseline[f.name] = deepCloneFieldValue(synced, true);
        }
      }
      setLabels((prev) => {
        const next = { ...prev };
        for (const f of fields) {
          if (userDirty.has(f.name)) continue;
          const lbl = serverLabels?.[f.name];
          if (lbl !== undefined) next[f.name] = lbl;
          else delete next[f.name];
        }
        return next;
      });
      setMultiLabels((prev) => {
        const next = { ...prev };
        for (const f of fields) {
          if (userDirty.has(f.name)) continue;
          const mLbl = serverMultiLabels?.[f.name];
          if (mLbl !== undefined) next[f.name] = mLbl;
          else delete next[f.name];
        }
        return next;
      });
    }

    valuesRef.current = mergedValues;
    setValues(mergedValues);
    setBaseline(mergedBaseline);
    loadedVersionRef.current = conflict.current_version;
    setLoadedVersion(conflict.current_version);

    const { visible: nextVis, disabled: nextDis } = resolveFieldStates(fields, mergedValues);
    const payload: RecordInput = {};
    for (const f of fields) {
      if (!userDirty.has(f.name) || !nextVis.has(f.name) || nextDis.has(f.name)) continue;
      if (f.type === "repeater") {
        payload[f.name] = serializeRepeaterItems(f, asRepeaterItems(mergedValues[f.name]));
        continue;
      }
      const empty: FieldValue = isArrayField(f) ? [] : null;
      const value = mergedValues[f.name] ?? empty;
      if (Array.isArray(value)) {
        payload[f.name] = deepCloneFieldValue(value);
      } else {
        payload[f.name] = typeof value === "string" && isBlank(value) ? null : value;
      }
    }
    payload._expected_version = conflict.current_version;

    return executeSend(payload, mergedValues, send);
  };

  const dirty =
    undoSnapshot !== null ||
    fields.some((f) => {
      if (!visibleFields.has(f.name) || disabledFields.has(f.name)) return false;
      return !sameFieldValue(f, values[f.name], baseline[f.name]);
    });

  const reset = useCallback(() => {
    const restored = cloneValues(baseline, true);
    valuesRef.current = restored;
    undoRef.current = null;
    setValues(restored);
    setUndoSnapshot(null);
    setServerErrors({});
    setShown(new Set());
    setBanner(null);
    setConflict(null);
    setConflictDialogOpen(false);
  }, [baseline]);

  const resetForCreateAnother = useCallback((): string | undefined => {
    const prev = valuesRef.current;
    const draft: Values = {};
    for (const f of fields) {
      const canKeep =
        f.type !== "file_upload" &&
        f.keep_on_create_another === true &&
        !isSensitiveFieldName(f.name);
      if (!canKeep) {
        draft[f.name] = defaultFieldValue(f);
      } else if (f.type === "repeater") {
        draft[f.name] = asRepeaterItems(prev[f.name]).map((item) => cloneRepeaterItemForCreateAnother(f, item));
      } else {
        draft[f.name] = deepCloneFieldValue(prev[f.name] ?? defaultFieldValue(f));
      }
    }
    const { values: nextValues } = clearDependentFields(fields, prev, draft);
    valuesRef.current = nextValues;
    undoRef.current = null;
    setValues(nextValues);
    setBaseline(cloneValues(nextValues, true));
    setUndoSnapshot(null);
    setServerErrors({});
    setShown(new Set());
    setBanner(null);
    setConflict(null);
    setConflictDialogOpen(false);
    const { visible: nextVis, disabled: nextDis } = resolveFieldStates(fields, nextValues);
    const first = fields.find((f) => nextVis.has(f.name) && !nextDis.has(f.name));
    return first?.name;
  }, [fields]);

  const clearUnauthenticatedBanner = useCallback(() => {
    setBanner((prev) =>
      prev?.kind === "error" && isApiError(prev.error, "unauthenticated") ? null : prev,
    );
  }, []);

  const reportError = useCallback((error: ApiError | Error) => {
    setBanner({ kind: "error", error });
  }, []);

  return {
    values,
    baseline,
    loadedVersion,
    labels,
    multiLabels,
    conflict,
    conflictDialogOpen,
    openConflictDialog,
    dismissConflictDialog,
    reloadFromConflict,
    overwriteConflict,
    setValue,
    blur,
    errorOf,
    hasErrorUnder,
    errorRevision,
    isVisible,
    isDisabled,
    effectiveValues,
    banner,
    submitting,
    dirty,
    canUndo: undoSnapshot !== null,
    applyFillForm,
    undo,
    reset,
    resetForCreateAnother,
    clearUnauthenticatedBanner,
    reportError,
    submit,
  };
}
