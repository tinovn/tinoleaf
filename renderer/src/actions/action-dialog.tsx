// Custom action dialog:
// - Plain `confirm` without fields renders tino-ui ConfirmDialog directly.
// - Actions with `fields`, `confirm.kind === "reason"`, or `confirm.kind === "type_name"` render tino-ui Dialog
//   with controlled state so 422 validation errors and `session-refreshed` keep all typed input intact, attach red
//   errors to the exact field (focusing the first invalid one), and never close on backdrop click for forms/reasons.
// - Cancel (`kind="secondary"`) always sits before the primary submit button (DESIGN-SYSTEM §6).
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Banner, Button, ConfirmDialog, Dialog, DuoIcon, TextInput, useLabels } from "../tino-ui";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { checkField } from "../form/client-rules";
import { resolveFieldStates } from "../form/field-condition";
import { mapErrors } from "../form/map-errors";
import { clearDependentFields, snapshotVisibleForm } from "../form/repeater-utils";
import { initialValues, payloadOf, type FormBanner, type Values } from "../form/use-form-state";
import { formatNumber } from "../format";
import { retryAfterText, useLocale, useText, type Text } from "../i18n";
import { FieldNode, type FieldContext, type FieldIds } from "../nodes/fields";
import { UnsupportedNode } from "../nodes/unsupported-node";
import { loginHref } from "../router";
import { isKnownField, type ActionResult, type Field, type FieldValue, type Icon, type UnknownNode } from "../schema";
import {
  actionRunKey,
  confirmTargetName,
  isDuoIconName,
  runCustomAction,
  useFinishCustomAction,
  type ActionDialogState,
  type CustomActionTarget,
} from "./run-custom-action";

const MAX_REASON_LEN = 1000;

/** Renders a schema icon through tino-ui DuoIcon, ignoring unknown names from newer servers. */
export function actionIcon(icon: Icon | undefined, size: "sm" | "md" = "md"): ReactNode {
  if (!isDuoIconName(icon)) return undefined;
  return <DuoIcon name={icon} aria-hidden="true" className={size === "sm" ? "size-4 shrink-0" : "size-[18px] shrink-0"} />;
}

export interface ActionDialogProps {
  resource: string;
  panelPath: string;
  timezone: string;
  /** Custom page slug when running a custom page header action (`POST _pages/{page}/_actions/{action}`). */
  customPage?: string;
  /** Replace the current history entry when navigating to `ActionResult.redirect` (e.g. from QuickViewDrawer). */
  replaceRedirect?: boolean;
  /** Active custom action and target; null keeps the dialog closed. */
  state: ActionDialogState | null;
  onClose: () => void;
  /** Called after a successful execution (toast and invalidations already fired). */
  onCompleted?: (result: ActionResult, target: CustomActionTarget) => void;
}

function actionBannerText(banner: FormBanner, t: Text): { title: string; text?: string } {
  if (banner.kind === "invalid") return { title: t.actionInvalid, text: banner.other.join(" ") || undefined };
  const err = banner.error;
  if (isApiError(err, "forbidden")) return { title: t.actionForbidden };
  if (isApiError(err, "session-refreshed")) return { title: t.sessionRefreshed };
  if (isApiError(err, "unauthenticated")) return { title: t.sessionEnded, text: t.actionSessionEndedText };
  if (isApiError(err, "not-found")) return { title: t.notFoundText };
  if (isApiError(err, "throttled")) return { title: t.actionFailed, text: retryAfterText(t, err.retryAfter) };
  if (isApiError(err, "network")) return { title: t.networkErrorText };
  return { title: t.actionFailed, text: t.serverErrorText };
}

function mapActionErrors(
  errors: Record<string, readonly string[]>,
  fieldNames: readonly string[],
  hasConfirmReason: boolean,
): { byField: Record<string, string>; reasonError?: string; other: string[] } {
  const fieldSet = new Set(fieldNames);
  const reasonOwnedByConfirm = hasConfirmReason && !fieldSet.has("reason");
  const normalized: Record<string, readonly string[]> = {};
  for (const [key, messages] of Object.entries(errors)) {
    const stripped = key.startsWith("data.") && !fieldSet.has(key) ? key.slice(5) : key;
    normalized[stripped] = messages;
  }
  const allNames = reasonOwnedByConfirm ? [...fieldNames, "reason"] : [...fieldNames];
  const { byField, other } = mapErrors(normalized, allNames);
  let reasonError: string | undefined;
  if (reasonOwnedByConfirm && byField.reason) {
    reasonError = byField.reason;
    delete byField.reason;
  }
  return { byField, reasonError, other };
}

export function ActionDialog({
  resource,
  panelPath,
  timezone,
  customPage,
  replaceRedirect,
  state,
  onClose,
  onCompleted,
}: ActionDialogProps) {
  if (!state) return null;
  return (
    <ActionDialogInner
      key={actionRunKey(state.action.name, state.target)}
      resource={resource}
      panelPath={panelPath}
      timezone={timezone}
      customPage={customPage}
      replaceRedirect={replaceRedirect}
      state={state}
      onClose={onClose}
      onCompleted={onCompleted}
    />
  );
}

function ActionDialogInner({
  resource,
  panelPath,
  timezone,
  customPage,
  replaceRedirect,
  state,
  onClose,
  onCompleted,
}: Omit<ActionDialogProps, "state"> & { state: ActionDialogState }) {
  const { action, target } = state;
  const t = useText();
  const labels = useLabels();
  const locale = useLocale();
  const api = useApi();
  const queryClient = useQueryClient();
  const finish = useFinishCustomAction(resource, panelPath, customPage, replaceRedirect);
  const dialogId = useId();
  const [activeExpectedVersion, setActiveExpectedVersion] = useState<string | undefined>(
    target.kind === "row" ? target.expectedVersion : undefined,
  );
  const [conflictWarning, setConflictWarning] = useState<boolean>(Boolean(state.initialConflictWarning));

  const rawFields = useMemo(
    () => (action.fields ?? []) as ReadonlyArray<Field | UnknownNode>,
    [action.fields],
  );
  const knownFields = useMemo(
    () => rawFields.filter((f): f is Field => isKnownField(f)),
    [rawFields],
  );
  const hasFields = rawFields.length > 0;
  const confirm = action.confirm;
  const hasConfirmReason = confirm?.kind === "reason";
  const hasConfirmTypeName = confirm?.kind === "type_name";
  const isSimpleConfirm = !hasFields && confirm?.kind === "confirm";
  const expectedName = confirmTargetName(action, target);
  const minReason = Math.max(1, confirm?.min_reason ?? 1);

  const [initial] = useState<Values>(() => initialValues(knownFields));
  const [values, setValues] = useState<Values>(initial);
  const valuesRef = useRef<Values>(initial);
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set());
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [reasonTouched, setReasonTouched] = useState(false);
  const [reasonServerError, setReasonServerError] = useState<string | undefined>(undefined);
  const [typeName, setTypeName] = useState("");
  const [banner, setBanner] = useState<FormBanner | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingFields, setPendingFields] = useState<ReadonlySet<string>>(() => new Set());
  const handlePendingChange = useCallback((name: string, pending: boolean) => {
    setPendingFields((prev) => {
      if (pending === prev.has(name)) return prev;
      const next = new Set(prev);
      if (pending) next.add(name);
      else next.delete(name);
      return next;
    });
  }, []);
  const hasPendingUploads = pendingFields.size > 0;
  const inFlight = useRef(false);

  const {
    visible: visibleFields,
    disabled: disabledFields,
    effectiveValues,
  } = useMemo(() => resolveFieldStates(knownFields, values), [knownFields, values]);
  const formValues = useMemo(() => snapshotVisibleForm(knownFields, values), [knownFields, values]);

  const hasUnsavedInput =
    knownFields.some(
      (f) => visibleFields.has(f.name) && !disabledFields.has(f.name) && (values[f.name] ?? null) !== (initial[f.name] ?? null),
    ) ||
    reason.trim() !== "" ||
    typeName.trim() !== "" ||
    hasPendingUploads;

  useEffect(() => {
    if (!hasUnsavedInput) return;
    return api.holdPage();
  }, [api, hasUnsavedInput]);

  const idsOf = useCallback(
    (name: string): FieldIds => {
      const i = knownFields.findIndex((f) => f.name === name);
      return { control: `${dialogId}-c${i}`, hint: `${dialogId}-h${i}`, error: `${dialogId}-e${i}` };
    },
    [dialogId, knownFields],
  );

  const reasonId = `${dialogId}-reason`;
  const reasonHintId = `${dialogId}-reason-h`;
  const reasonErrorId = `${dialogId}-reason-e`;
  const typeNameId = `${dialogId}-typename`;

  const focusField = useCallback(
    (name: string) => {
      const ids = idsOf(name);
      const control = document.getElementById(ids.control);
      if (control) {
        if (
          control instanceof HTMLInputElement ||
          control instanceof HTMLSelectElement ||
          control instanceof HTMLTextAreaElement ||
          control instanceof HTMLButtonElement
        ) {
          if (!control.disabled) control.focus();
        } else {
          const focusable = control.querySelector<HTMLElement>(
            'input:not([disabled]), button:not([disabled]), [tabindex="0"]',
          );
          if (focusable) focusable.focus();
          else control.focus();
        }
      } else {
        requestAnimationFrame(() => document.getElementById(ids.error)?.scrollIntoView({ block: "center" }));
      }
    },
    [idsOf],
  );

  const clientErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    for (const f of knownFields) {
      if (!visibleFields.has(f.name) || disabledFields.has(f.name)) continue;
      const error = checkField(f, values[f.name], t, locale, false);
      if (error) errors[f.name] = error;
    }
    return errors;
  }, [knownFields, locale, t, values, visibleFields, disabledFields]);

  const trimmedReason = reason.trim();
  const reasonClientError = useMemo(() => {
    if (!hasConfirmReason) return undefined;
    const len = [...trimmedReason].length;
    if (len === 0) return t.ruleRequired;
    if (len < minReason) return t.actionReasonTooShort(formatNumber(minReason, locale));
    if (len > MAX_REASON_LEN) return t.actionReasonTooLong(formatNumber(MAX_REASON_LEN, locale));
    return undefined;
  }, [hasConfirmReason, locale, minReason, t, trimmedReason]);

  const reasonError = reasonServerError ?? (reasonTouched ? reasonClientError : undefined);

  const setFieldValue = useCallback(
    (name: string, value: FieldValue) => {
      const prev = valuesRef.current;
      const { values: nextValues, cleared } = clearDependentFields(knownFields, prev, { ...prev, [name]: value });
      valuesRef.current = nextValues;
      setValues(nextValues);
      setServerErrors((prevErr) => {
        const toDrop = [name, ...cleared].filter((k) => k in prevErr);
        if (toDrop.length === 0) return prevErr;
        const next = { ...prevErr };
        for (const k of toDrop) delete next[k];
        return next;
      });
    },
    [knownFields],
  );

  const blurField = useCallback((name: string) => {
    setShown((prev) => (prev.has(name) ? prev : new Set(prev).add(name)));
  }, []);

  const errorOf = (name: string) => serverErrors[name] ?? (shown.has(name) ? clientErrors[name] : undefined);

  const handleClose = () => {
    if (submitting) return;
    onClose();
  };

  const execute = async (payload?: { reason?: string; data?: ReturnType<typeof payloadOf> }) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setBanner(null);
    try {
      const result = await runCustomAction(
        api,
        resource,
        action,
        target,
        { ...payload, expectedVersion: activeExpectedVersion },
        customPage,
      );
      onClose();
      finish(target, result, (res) => onCompleted?.(res, target));
    } catch (err) {
      if (target.kind === "row" && isApiError(err, "conflict") && err.conflict) {
        setActiveExpectedVersion(err.conflict.current_version);
        setConflictWarning(true);
        if (customPage === undefined) {
          void queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resource) });
          void queryClient.invalidateQueries({ queryKey: queryKeys.record(resource, target.key) });
          void queryClient.invalidateQueries({ queryKey: queryKeys.infolist(resource, target.key) });
        }
      } else if (isApiError(err, "validation")) {
        const mapped = mapActionErrors(
          err.fieldErrors,
          knownFields.map((f) => f.name),
          hasConfirmReason,
        );
        setServerErrors(mapped.byField);
        setReasonServerError(mapped.reasonError);
        setBanner({ kind: "invalid", other: mapped.other });
        const firstField = knownFields.find(
          (f) => visibleFields.has(f.name) && !disabledFields.has(f.name) && mapped.byField[f.name],
        );
        if (firstField) focusField(firstField.name);
        else if (mapped.reasonError) document.getElementById(reasonId)?.focus();
      } else if (isApiError(err, "user-changed")) {
        // Session guard reloads the page.
      } else {
        setBanner({ kind: "error", error: err instanceof Error ? err : new Error(String(err)) });
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const handleFormSubmit = async () => {
    if (inFlight.current || hasPendingUploads) return;
    if (hasConfirmTypeName && typeName.trim() !== expectedName) {
      document.getElementById(typeNameId)?.focus();
      return;
    }
    setShown(new Set(knownFields.map((f) => f.name)));
    if (hasConfirmReason) setReasonTouched(true);

    const firstInvalidField = knownFields.find(
      (f) => visibleFields.has(f.name) && !disabledFields.has(f.name) && clientErrors[f.name] && !serverErrors[f.name],
    );
    if (firstInvalidField) {
      setBanner({ kind: "invalid", other: [] });
      focusField(firstInvalidField.name);
      return;
    }
    if (reasonClientError && !reasonServerError) {
      setBanner({ kind: "invalid", other: [] });
      document.getElementById(reasonId)?.focus();
      return;
    }

    await execute({
      reason: hasConfirmReason ? trimmedReason : undefined,
      data: hasFields ? payloadOf(knownFields, values) : undefined,
    });
  };

  const title = confirm?.title ?? action.label;
  const confirmLabel = confirm?.confirm_label ?? (action.label || t.actionConfirm);
  const cancelLabel = confirm?.cancel_label ?? t.formCancel;
  const tone = action.color === "danger" ? "danger" : "primary";

  const bannerView = banner ? (() => {
    const info = actionBannerText(banner, t);
    const unauth = banner.kind === "error" && isApiError(banner.error, "unauthenticated");
    return (
      <Banner
        tone="bad"
        role="alert"
        title={info.title}
        text={info.text}
        action={
          unauth ? (
            <a
              href={loginHref(panelPath)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-semibold text-brand-ink underline underline-offset-2"
            >
              {t.sessionEndedSignIn}
            </a>
          ) : undefined
        }
      />
    );
  })() : null;

  const conflictBannerView = conflictWarning ? (
    <Banner tone="warn" role="alert" title={t.conflictActionReloaded} />
  ) : null;

  if (isSimpleConfirm) {
    return (
      <ConfirmDialog
        open
        onClose={handleClose}
        tone={tone}
        busy={submitting}
        closeOnBackdrop={!submitting && !conflictWarning}
        title={title}
        description={confirm.description}
        confirmLabel={confirmLabel}
        cancelLabel={cancelLabel}
        onConfirm={() => void execute()}
      >
        {conflictBannerView}
        {bannerView}
      </ConfirmDialog>
    );
  }

  const fieldCtx: FieldContext = {
    locale,
    timezone,
    text: t,
    resource,
    recordKey: target.kind === "row" ? target.key : undefined,
    actionName: action.name,
    customPage: customPage !== undefined ? { page: customPage, block: "_actions" } : undefined,
    labels: {},
    formValues,
    scopeValues: effectiveValues,
    onPendingChange: handlePendingChange,
  };

  const closeOnBackdrop = !hasFields && !hasConfirmReason && !submitting && !hasPendingUploads;
  const primaryDisabled = submitting || hasPendingUploads || (hasConfirmTypeName && typeName.trim() !== expectedName);
  const reasonDescribedBy = [reasonHintId, reasonError ? reasonErrorId : null].filter(Boolean).join(" ");

  return (
    <Dialog
      open
      onClose={handleClose}
      title={title}
      description={confirm?.description}
      closeOnBackdrop={closeOnBackdrop}
      footer={
        <>
          <Button kind="secondary" disabled={submitting} onClick={handleClose}>
            {cancelLabel}
          </Button>
          <Button
            kind={tone === "danger" ? "danger" : "primary"}
            disabled={primaryDisabled}
            onClick={() => void handleFormSubmit()}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void handleFormSubmit();
        }}
      >
        {conflictBannerView}
        {bannerView}
        {rawFields.map((field, index) => {
          if (!isKnownField(field)) {
            return <UnsupportedNode key={`unknown-${index}`} type={String(field.type)} where="field" />;
          }
          if (!visibleFields.has(field.name)) return null;
          return (
            <FieldNode
              key={field.name}
              field={field}
              value={values[field.name] ?? null}
              onChange={(value) => setFieldValue(field.name, value)}
              onBlur={() => blurField(field.name)}
              error={errorOf(field.name)}
              disabled={disabledFields.has(field.name)}
              ids={idsOf(field.name)}
              ctx={fieldCtx}
            />
          );
        })}
        {hasConfirmReason && (
          <div className="flex flex-col gap-2">
            <label htmlFor={reasonId} className="flex flex-col gap-0.5">
              <span className="text-sm font-semibold text-ink">{labels.reason}</span>
              <span id={reasonHintId} className="text-[13px] text-ink-3">
                {labels.reasonHint}
              </span>
            </label>
            <TextInput
              id={reasonId}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (reasonServerError) setReasonServerError(undefined);
              }}
              onBlur={() => setReasonTouched(true)}
              autoComplete="off"
              spellCheck={false}
              invalid={Boolean(reasonError)}
              aria-describedby={reasonDescribedBy}
              required
            />
            {reasonError && (
              <p id={reasonErrorId} className="text-[13px] leading-normal text-bad">
                {reasonError}
              </p>
            )}
          </div>
        )}
        {hasConfirmTypeName && (
          <div className="flex flex-col gap-2">
            <label htmlFor={typeNameId} className="text-sm text-ink-2">
              {labels.typeToConfirm(expectedName)}
            </label>
            <TextInput
              id={typeNameId}
              value={typeName}
              onChange={(e) => setTypeName(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              mono
              required
            />
          </div>
        )}
      </form>
    </Dialog>
  );
}
