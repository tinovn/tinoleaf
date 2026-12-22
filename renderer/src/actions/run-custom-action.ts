// Helpers for server-declared custom actions (row, bulk, list header and edit/view page header):
// - Builds ActionRequest payloads and calls POST `_action/{resource}/{action}` through ApiClient.
// - Maps schema color/icon to tino-ui ButtonKind / DuoIcon (skipping unknown icon names safely).
// - Runs immediate actions (no confirm, no fields) or opens ActionDialog, invalidates queries and follows redirects.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { DUO, useToast, type ButtonKind, type DuoIconName } from "../tino-ui";
import type { ApiClient } from "../api/client";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { retryAfterText, useText } from "../i18n";
import { useNotify } from "../notify/notify";
import { useRouter } from "../router";
import type { ActionRequest, ActionResult, Color, CustomAction, RecordInput } from "../schema";
import { BULK_MAX, redirectHref } from "./run-bulk-delete";

export type CustomActionTarget =
  | { kind: "row"; key: string; name: string; expectedVersion?: string }
  | { kind: "bulk"; keys: string[] }
  | { kind: "header"; name?: string };

export interface ActionDialogState {
  action: CustomAction;
  target: CustomActionTarget;
  initialConflictWarning?: boolean;
}

export interface CustomActionPayload {
  reason?: string;
  data?: RecordInput;
  expectedVersion?: string;
}

export function isCustomAction(action: { type: string }): action is CustomAction {
  return action.type === "custom";
}

export function actionNeedsDialog(action: CustomAction): boolean {
  return Boolean(action.confirm || (action.fields && action.fields.length > 0));
}

export function confirmTargetName(action: CustomAction, target: CustomActionTarget): string {
  if (target.kind === "row") return target.name;
  if (target.kind === "header") return target.name ?? action.label;
  return action.label;
}

export function actionRunKey(actionName: string, target: CustomActionTarget): string {
  if (target.kind === "row") return `row:${actionName}:${target.key}`;
  if (target.kind === "bulk") return `bulk:${actionName}`;
  return `header:${actionName}`;
}

export function isDuoIconName(name: string | undefined): name is DuoIconName {
  return name !== undefined && Object.prototype.hasOwnProperty.call(DUO, name);
}

/** Semantic schema color to tino-ui ButtonKind. Callers decide whether `success` may promote to `primary`. */
export function actionButtonKind(color: Color | undefined, fallback: ButtonKind = "secondary", allowPrimary = false): ButtonKind {
  if (color === "danger") return "danger";
  if (allowPrimary && color === "success") return "primary";
  return fallback;
}

export function buildActionRequest(
  action: CustomAction,
  target: CustomActionTarget,
  payload?: CustomActionPayload,
): ActionRequest {
  const body: ActionRequest = {};
  if (target.kind === "row") {
    body.key = target.key;
    const expectedVer = payload?.expectedVersion ?? target.expectedVersion;
    if (expectedVer) body.expected_version = expectedVer;
  } else if (target.kind === "bulk") {
    if (target.keys.length < 1 || target.keys.length > BULK_MAX) {
      throw new RangeError(`bulk action takes 1 to ${BULK_MAX} keys, got ${target.keys.length}`);
    }
    body.ids = [...target.keys] as [string, ...string[]];
  }
  const reason = payload?.reason?.trim();
  if (reason) body.reason = reason;
  if (action.fields && action.fields.length > 0) {
    body.data = payload?.data ?? {};
  } else if (payload?.data && Object.keys(payload.data).length > 0) {
    body.data = payload.data;
  }
  return body;
}

export function runCustomAction(
  api: ApiClient,
  resource: string,
  action: CustomAction,
  target: CustomActionTarget,
  payload?: CustomActionPayload,
  customPage?: string,
): Promise<ActionResult> {
  try {
    const body = buildActionRequest(action, target, payload);
    if (customPage !== undefined) {
      return api.runCustomPageAction(customPage, action.name, body);
    }
    return api.runAction(resource, action.name, body);
  } catch (err) {
    return Promise.reject(err instanceof Error ? err : new Error(String(err)));
  }
}

export function useNotifyActionError(): (err: unknown) => void {
  const toast = useToast();
  const t = useText();
  return useCallback(
    (err: unknown) => {
      if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) return;
      const text = isApiError(err, "forbidden")
        ? t.actionForbidden
        : isApiError(err, "conflict")
          ? (err.detail ?? t.forceDeleteConflict)
          : isApiError(err, "session-refreshed")
            ? t.sessionRefreshed
            : isApiError(err, "not-found")
              ? t.notFoundText
              : isApiError(err, "throttled")
                ? retryAfterText(t, err.retryAfter)
                : isApiError(err, "network")
                  ? t.networkErrorText
                  : isApiError(err, "validation")
                    ? t.actionInvalid
                    : t.serverErrorText;
      toast({ tone: "bad", title: t.actionFailed, text, duration: 0 });
    },
    [toast, t],
  );
}

/** Shared post-success handler: toast, query invalidation (`_rows`, `_records`, `_schema`) and safe in-panel redirect. */
export function useFinishCustomAction(
  resource: string,
  panelPath: string,
  customPage?: string,
  replaceRedirect = false,
) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const router = useRouter();

  return useCallback(
    (target: CustomActionTarget, result: ActionResult, onCompleted?: (result: ActionResult) => void) => {
      notify(result.notification);
      if (customPage !== undefined) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.customPageTables(customPage) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.widgets() });
      } else {
        void queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resource) });
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.schemas() });
      if (target.kind === "row" && customPage === undefined) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.record(resource, target.key) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.infolist(resource, target.key) });
      }
      onCompleted?.(result);
      const href = redirectHref(panelPath, result.redirect);
      if (href) router.navigate(href, replaceRedirect ? { replace: true } : undefined);
    },
    [customPage, notify, panelPath, queryClient, replaceRedirect, resource, router],
  );
}

export interface UseCustomActionRunnerOptions {
  resource: string;
  panelPath: string;
  customPage?: string;
  replaceRedirect?: boolean;
  onCompleted?: (target: CustomActionTarget, result: ActionResult) => void;
}

/** Drives both immediate actions and ActionDialog state on ListPage, FormPage, and CustomPageView. */
export function useCustomActionRunner({
  resource,
  panelPath,
  customPage,
  replaceRedirect = false,
  onCompleted,
}: UseCustomActionRunnerOptions) {
  const api = useApi();
  const queryClient = useQueryClient();
  const notifyError = useNotifyActionError();
  const finish = useFinishCustomAction(resource, panelPath, customPage, replaceRedirect);
  const [dialog, setDialog] = useState<ActionDialogState | null>(null);
  const [runningKey, setRunningKey] = useState<string | null>(null);
  const inFlight = useRef(new Set<string>());

  const trigger = useCallback(
    (action: CustomAction, target: CustomActionTarget) => {
      if (actionNeedsDialog(action)) {
        setDialog({ action, target });
        return;
      }
      const key = actionRunKey(action.name, target);
      if (inFlight.current.has(key)) return;
      inFlight.current.add(key);
      setRunningKey(key);
      void runCustomAction(api, resource, action, target, undefined, customPage)
        .then((result) => {
          finish(target, result, (res) => onCompleted?.(target, res));
        })
        .catch((err: unknown) => {
          if (target.kind === "row" && isApiError(err, "conflict") && err.conflict) {
            if (customPage === undefined) {
              void queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resource) });
              void queryClient.invalidateQueries({ queryKey: queryKeys.record(resource, target.key) });
              void queryClient.invalidateQueries({ queryKey: queryKeys.infolist(resource, target.key) });
            }
            setDialog({
              action: { ...action, confirm: { kind: "confirm", title: action.label } },
              target: { ...target, expectedVersion: err.conflict.current_version },
              initialConflictWarning: true,
            });
            return;
          }
          notifyError(err);
        })
        .finally(() => {
          inFlight.current.delete(key);
          setRunningKey((current) => (current === key ? null : current));
        });
    },
    [api, customPage, finish, notifyError, onCompleted, queryClient, resource],
  );

  const closeDialog = useCallback(() => {
    setDialog(null);
  }, []);

  const handleDialogCompleted = useCallback(
    (result: ActionResult, target: CustomActionTarget) => {
      onCompleted?.(target, result);
    },
    [onCompleted],
  );

  return {
    dialog,
    runningKey,
    trigger,
    closeDialog,
    handleDialogCompleted,
  };
}
