// Values, errors and sending of a create or edit form.
// - Start: the record's values when editing, else each field's `default` (a switch without one starts off).
// - Browser rules (client-rules.ts) show when a field is left and on save; a 422 maps errors to fields and wins
//   until that field changes; the first field in error gets the focus.
// - Errors that are not about a field (403, refreshed session, ended session, network, server) go to the banner;
//   what the user typed is kept and nothing is sent again by itself.
// - Editing sends only the fields changed since the record was loaded or last saved.
import { useCallback, useMemo, useRef, useState } from "react";
import { isApiError, type ApiError } from "../api/errors";
import { useText } from "../i18n";
import type { Field, FieldValue, Locale, RecordData, RecordInput, RepeaterItem } from "../schema";
import { checkField, isBlank } from "./client-rules";
import { isFieldDisabled } from "./field-condition";
import { mapErrors } from "./map-errors";

export type Values = Record<string, FieldValue>;

export type FormBanner =
  | { kind: "invalid"; other: string[] }
  | { kind: "error"; error: ApiError | Error };

const isArrayField = (field: Field): boolean =>
  field.type === "multi_select" ||
  field.type === "checkbox_list" ||
  field.type === "tags" ||
  (field.type === "file_upload" && Boolean(field.multiple));

const cloneArrayValue = (value: string[] | RepeaterItem[]): FieldValue =>
  value.every((item): item is string => typeof item === "string")
    ? [...value]
    : value.filter((item): item is RepeaterItem => typeof item === "object" && item !== null);

const normalizeValue = (field: Field, value: FieldValue | undefined): FieldValue => {
  if (isArrayField(field)) return Array.isArray(value) ? cloneArrayValue(value) : [];
  return Array.isArray(value) ? null : (value ?? null);
};

export function equalFieldValue(a: FieldValue | undefined, b: FieldValue | undefined): boolean {
  const left = a ?? null;
  const right = b ?? null;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, i) => item === right[i]);
  }
  return left === right;
}

export function initialValues(fields: readonly Field[], record?: RecordData): Values {
  return Object.fromEntries(
    fields.map((f) => {
      const raw = record ? record.data[f.name] : (f.default ?? (f.type === "toggle" ? false : isArrayField(f) ? [] : null));
      return [f.name, normalizeValue(f, raw)];
    }),
  );
}

/**
 * What is sent: only the form's own fields, not disabled ones; empty text counts as empty. Creating: empty fields
 * are left out. Editing (`loaded` given), with null for a scalar field emptied or [] for a cleared list:
 * only the fields changed since the record was loaded or last saved — an absent field is kept by the server, so a
 * change someone else made meanwhile to another field is not written back with the old value.
 */
export function payloadOf(fields: readonly Field[], values: Values, loaded?: Values): RecordInput {
  const input: RecordInput = {};
  for (const f of fields) {
    if (isFieldDisabled(f, values)) continue;
    const empty: FieldValue = isArrayField(f) ? [] : null;
    const value = values[f.name] ?? empty;
    if (loaded && equalFieldValue(value, loaded[f.name] ?? empty)) continue;
    if (Array.isArray(value)) {
      if (!loaded && value.length === 0) continue;
      input[f.name] = cloneArrayValue(value);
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

export interface FormState {
  values: Values;
  setValue: (name: string, value: FieldValue) => void;
  blur: (name: string) => void;
  errorOf: (name: string) => string | undefined;
  isDisabled: (name: string) => boolean;
  banner: FormBanner | null;
  submitting: boolean;
  dirty: boolean;
  reset: () => void;
  /** Checks, sends and handles the answer; resolves to the server's result, or undefined when not saved. */
  submit: <T>(send: (input: RecordInput) => Promise<T>) => Promise<T | undefined>;
}

export function useFormState(
  fields: readonly Field[],
  initial: Values,
  locale: Locale,
  focusField: (name: string) => void,
  editing = false,
): FormState {
  const t = useText();
  const [values, setValues] = useState(initial);
  const [baseline, setBaseline] = useState(initial);
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set());
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<FormBanner | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // A second click before React re-renders must not send twice.
  const inFlight = useRef(false);

  const disabledFields = useMemo(
    () => new Set(fields.filter((f) => isFieldDisabled(f, values)).map((f) => f.name)),
    [fields, values],
  );

  const isDisabled = useCallback((name: string) => disabledFields.has(name), [disabledFields]);

  const clientErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    for (const f of fields) {
      const error = checkField(f, values[f.name], t, locale, disabledFields.has(f.name));
      if (error) errors[f.name] = error;
    }
    return errors;
  }, [fields, values, t, locale, disabledFields]);

  const setValue = useCallback((name: string, value: FieldValue) => {
    setValues((v) => ({ ...v, [name]: value }));
    setServerErrors((e) => {
      if (!(name in e)) return e;
      const rest = { ...e };
      delete rest[name];
      return rest;
    });
  }, []);

  const blur = useCallback((name: string) => setShown((s) => (s.has(name) ? s : new Set(s).add(name))), []);

  const errorOf = (name: string) => serverErrors[name] ?? (shown.has(name) ? clientErrors[name] : undefined);

  const submit = async <T,>(send: (input: RecordInput) => Promise<T>): Promise<T | undefined> => {
    if (inFlight.current) return undefined;
    setShown(new Set(fields.map((f) => f.name)));
    const firstInvalid = fields.find((f) => clientErrors[f.name] && !serverErrors[f.name]);
    if (firstInvalid) {
      setBanner({ kind: "invalid", other: [] });
      focusField(firstInvalid.name);
      return undefined;
    }
    inFlight.current = true;
    setSubmitting(true);
    setBanner(null);
    try {
      const result = await send(payloadOf(fields, values, editing ? baseline : undefined));
      setBaseline((prev) => {
        const next = { ...prev };
        for (const f of fields) {
          if (!disabledFields.has(f.name)) {
            next[f.name] = values[f.name] ?? (isArrayField(f) ? [] : null);
          }
        }
        return next;
      });
      setServerErrors({});
      setShown(new Set());
      return result;
    } catch (err) {
      if (isApiError(err, "validation")) {
        const { byField, other } = mapErrors(err.fieldErrors, fields.map((f) => f.name));
        setServerErrors(byField);
        setBanner({ kind: "invalid", other });
        const first = fields.find((f) => byField[f.name] && !disabledFields.has(f.name));
        if (first) focusField(first.name);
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

  const dirty = fields.some((f) => {
    if (disabledFields.has(f.name)) return false;
    const empty: FieldValue = isArrayField(f) ? [] : null;
    return !equalFieldValue(values[f.name] ?? empty, baseline[f.name] ?? empty);
  });
  const reset = () => {
    setValues(baseline);
    setServerErrors({});
    setShown(new Set());
    setBanner(null);
  };

  return { values, setValue, blur, errorOf, isDisabled, banner, submitting, dirty, reset, submit };
}
