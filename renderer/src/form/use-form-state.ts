// Values, errors and sending of a create or edit form.
// - Start: the record's values when editing, else each field's `default` (a switch without one starts off).
// - Browser rules (client-rules.ts) show when a field is left and on save; a 422 maps errors to fields and wins
//   until that field changes; the first field in error gets the focus.
// - Errors that are not about a field (403, refreshed session, network, server) go to the banner; what the user
//   typed is kept and nothing is sent again by itself.
import { useCallback, useMemo, useRef, useState } from "react";
import { isApiError, type ApiError } from "../api/errors";
import { useText } from "../i18n";
import type { Field, Locale, RecordData, RecordInput, Scalar } from "../schema";
import { checkField, isBlank } from "./client-rules";
import { mapErrors } from "./map-errors";

export type Values = Record<string, Scalar>;

export type FormBanner =
  | { kind: "invalid"; other: string[] }
  | { kind: "error"; error: ApiError | Error };

export function initialValues(fields: readonly Field[], record?: RecordData): Values {
  return Object.fromEntries(
    fields.map((f) => [
      f.name,
      record ? (record.data[f.name] ?? null) : (f.default ?? (f.type === "toggle" ? false : null)),
    ]),
  );
}

/** What is sent: only the form's own fields, not disabled ones; empty text becomes null. */
export function payloadOf(fields: readonly Field[], values: Values): RecordInput {
  const input: RecordInput = {};
  for (const f of fields) {
    if (f.disabled) continue;
    const value = values[f.name] ?? null;
    input[f.name] = typeof value === "string" && isBlank(value) ? null : value;
  }
  return input;
}

export interface FormState {
  values: Values;
  setValue: (name: string, value: Scalar) => void;
  blur: (name: string) => void;
  errorOf: (name: string) => string | undefined;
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

  const clientErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    for (const f of fields) {
      const error = checkField(f, values[f.name], t, locale);
      if (error) errors[f.name] = error;
    }
    return errors;
  }, [fields, values, t, locale]);

  const setValue = useCallback((name: string, value: Scalar) => {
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
      const result = await send(payloadOf(fields, values));
      setBaseline(values);
      setServerErrors({});
      setShown(new Set());
      return result;
    } catch (err) {
      if (isApiError(err, "validation")) {
        const { byField, other } = mapErrors(err.fieldErrors, fields.map((f) => f.name));
        setServerErrors(byField);
        setBanner({ kind: "invalid", other });
        const first = fields.find((f) => byField[f.name]);
        if (first) focusField(first.name);
      } else if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) {
        // The session guard is already taking the user to the login page or reloading.
      } else {
        setBanner({ kind: "error", error: err instanceof Error ? err : new Error(String(err)) });
      }
      return undefined;
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const dirty = fields.some((f) => (values[f.name] ?? null) !== (baseline[f.name] ?? null));
  const reset = () => {
    setValues(baseline);
    setServerErrors({});
    setShown(new Set());
    setBanner(null);
  };

  return { values, setValue, blur, errorOf, banner, submitting, dirty, reset, submit };
}
