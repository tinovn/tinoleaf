// Unsaved-changes protection and 401 / account-switch / working-context-switch recovery for FormPage & CustomFormBlock.
// Covers all 7 leave situations: (1) SPA links, Cancel, sign-out & ContextPicker precheck, (2) browser Back/Forward popstate,
// (3) tab close beforeunload, (4) 401 session expiry (always held when unsaved, even with no_unsaved_warning) + window focus
// user/context verification, (5) 409 ConflictDialog continuity, (6) in-flight file uploads with AbortController cancellation
// on confirmed leave, and (7) synchronous bypass after save/delete/redirect.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Banner, Button, ConfirmDialog } from "../tino-ui";
import { ApiError, isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { useText } from "../i18n";
import {
  goToLogin,
  isSafeLinkUrl,
  isSafeSameOriginUrl,
  loginHref,
  normalizeBase,
  useRouter,
} from "../router";
import type { Page } from "../schema";
import { parseContextChoices } from "../shell/context-picker";

const ORIGIN = "http://tinoleaf.invalid";

type SessionMismatchKind = "account" | "context" | null;

export interface UseUnsavedGuardOptions {
  panel: Page["panel"];
  dirty: boolean;
  pendingUploads?: number;
  noUnsavedWarning?: boolean;
  /** False on read-only CustomFormBlock (`can_save === false`). Defaults to true. */
  enabled?: boolean;
  abortAllUploads?: () => void;
  onSessionRecovered?: () => void;
  onSessionVerifyError?: (error: ApiError | Error) => void;
}

export interface UnsavedGuardController {
  shouldGuard: boolean;
  /** True when another account or a different working context took over the session; Save buttons must stay disabled. */
  isSaveBlocked: boolean;
  /** True when a 401 or account/context mismatch banner is displayed by this hook. */
  hasSessionBanner: boolean;
  /** Synchronously disables SPA & beforeunload leave checks right before programmatic post-save/delete navigation. */
  bypassLeaveGuard: () => void;
  /** Fail-closed pre-save check verifying working context did not drift in this tab or after a 401 recovery. */
  verifySessionBeforeSave: () => Promise<boolean>;
  sessionBanner: ReactNode;
  leaveDialog: ReactNode;
}

interface PendingLeave {
  confirm: () => void;
  cancel: () => void;
}

export function useUnsavedGuard({
  panel,
  dirty,
  pendingUploads = 0,
  noUnsavedWarning = false,
  enabled = true,
  abortAllUploads,
  onSessionRecovered,
  onSessionVerifyError,
}: UseUnsavedGuardOptions): UnsavedGuardController {
  const t = useText();
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [bypassed, setBypassed] = useState(false);
  const bypassRef = useRef(false);
  const beforeUnloadHandlerRef = useRef<((e: BeforeUnloadEvent) => void) | null>(null);

  const [pendingLeave, setPendingLeave] = useState<PendingLeave | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const sessionHadExpiredRef = useRef(false);
  const [mismatch, setMismatch] = useState<SessionMismatchKind>(null);
  const mismatchRef = useRef<SessionMismatchKind>(null);
  const initialContextRef = useRef<string | null | undefined>(undefined);
  const checkingFocusRef = useRef(false);

  const hasUnsavedWork = enabled && (dirty || pendingUploads > 0);
  const hasUnsavedWorkRef = useRef(hasUnsavedWork);
  const shouldGuard = hasUnsavedWork && !noUnsavedWarning && !bypassed;
  const shouldGuardRef = useRef(shouldGuard);

  useEffect(() => {
    hasUnsavedWorkRef.current = hasUnsavedWork;
  }, [hasUnsavedWork]);

  useEffect(() => {
    shouldGuardRef.current = shouldGuard;
  }, [shouldGuard]);

  const detachBeforeUnload = useCallback(() => {
    if (beforeUnloadHandlerRef.current) {
      window.removeEventListener("beforeunload", beforeUnloadHandlerRef.current);
      beforeUnloadHandlerRef.current = null;
    }
  }, []);

  const bypassLeaveGuard = useCallback(() => {
    bypassRef.current = true;
    shouldGuardRef.current = false;
    detachBeforeUnload();
    setBypassed(true);
    setPendingLeave(null);
  }, [detachBeforeUnload]);

  // Capture initial working context (if configured on the panel) when the form mounts so cross-tab drift is caught.
  const pickerEndpoint = panel.context_picker?.endpoint;
  useEffect(() => {
    if (!enabled || !pickerEndpoint || !isSafeLinkUrl(pickerEndpoint)) {
      initialContextRef.current = undefined;
      return;
    }
    const cached = queryClient.getQueryData(queryKeys.contextChoices(panel.id, pickerEndpoint));
    const parsed = cached !== undefined ? parseContextChoices(cached) : null;
    if (parsed !== null) {
      initialContextRef.current = parsed.value;
      return;
    }
    const controller = new AbortController();
    void api
      .contextChoices(pickerEndpoint, controller.signal)
      .then((raw) => {
        const loaded = parseContextChoices(raw);
        if (loaded !== null && initialContextRef.current === undefined) {
          initialContextRef.current = loaded.value;
        }
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, [api, enabled, panel.id, pickerEndpoint, queryClient]);

  // Dynamic `beforeunload`: attached only while `shouldGuard` is active so clean pages preserve bfcache.
  useEffect(() => {
    if (!shouldGuard) {
      detachBeforeUnload();
      return;
    }
    const handler = (e: BeforeUnloadEvent) => {
      if (!shouldGuardRef.current || bypassRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    beforeUnloadHandlerRef.current = handler;
    window.addEventListener("beforeunload", handler);
    return () => {
      window.removeEventListener("beforeunload", handler);
      if (beforeUnloadHandlerRef.current === handler) {
        beforeUnloadHandlerRef.current = null;
      }
    };
  }, [detachBeforeUnload, shouldGuard]);

  // SPA link, browser Back/Forward, sign-out & ContextPicker blocker.
  useEffect(() => {
    if (!shouldGuard) {
      return;
    }
    return router.registerBlocker({
      shouldBlock: (nextUrl, kind, confirm, cancel) => {
        if (!shouldGuardRef.current || bypassRef.current) return false;
        if (kind !== "action") {
          const nextPathname = normalizeBase(new URL(nextUrl, ORIGIN).pathname);
          const curPathname = normalizeBase(new URL(router.current(), ORIGIN).pathname);
          if (nextPathname === curPathname) return false;
        }
        setPendingLeave({ confirm, cancel });
        return true;
      },
      onConfirmLeave: () => {
        bypassRef.current = true;
        shouldGuardRef.current = false;
        detachBeforeUnload();
        abortAllUploads?.();
        setPendingLeave(null);
      },
    });
  }, [abortAllUploads, detachBeforeUnload, router, shouldGuard]);

  // Hold the page on 401 whenever `hasUnsavedWork` is true — even when `no_unsaved_warning` disables leave prompts,
  // preserving 0.3.2 behaviour so typed data is never wiped on session expiry.
  useEffect(() => {
    if (!hasUnsavedWork && !sessionExpired && mismatch === null) return;
    return api.holdPage({
      onUnauthenticated: () => {
        sessionHadExpiredRef.current = true;
        setSessionExpired(true);
      },
      onUserChanged: () => {
        mismatchRef.current = "account";
        setMismatch("account");
        setSessionExpired(false);
      },
    });
  }, [api, hasUnsavedWork, mismatch, sessionExpired]);

  const checkWorkingContextMatches = useCallback(async (): Promise<boolean> => {
    if (!pickerEndpoint || !isSafeLinkUrl(pickerEndpoint)) return true;
    const expected = initialContextRef.current;
    if (expected === undefined) {
      throw new ApiError("bad-response");
    }
    const raw = await api.contextChoices(pickerEndpoint);
    const parsed = parseContextChoices(raw);
    if (parsed === null) {
      throw new ApiError("bad-response");
    }
    if (parsed.value !== expected) {
      mismatchRef.current = "context";
      setMismatch("context");
      setSessionExpired(false);
      return false;
    }
    return true;
  }, [api, pickerEndpoint]);

  const verifySessionOnFocus = useCallback(async () => {
    if (checkingFocusRef.current || mismatchRef.current !== null) return;
    if (!hasUnsavedWorkRef.current && !sessionExpired) return;
    checkingFocusRef.current = true;
    try {
      await api.me();
      if (pickerEndpoint && isSafeLinkUrl(pickerEndpoint) && initialContextRef.current !== undefined) {
        const contextOk = await checkWorkingContextMatches();
        if (!contextOk) return;
      }
      if (sessionExpired || sessionHadExpiredRef.current) {
        setSessionExpired(false);
        onSessionRecovered?.();
      }
    } catch (err) {
      if (isApiError(err, "user-changed")) {
        mismatchRef.current = "account";
        setMismatch("account");
        setSessionExpired(false);
      } else if (isApiError(err, "unauthenticated") && hasUnsavedWorkRef.current) {
        sessionHadExpiredRef.current = true;
        setSessionExpired(true);
      }
    } finally {
      checkingFocusRef.current = false;
    }
  }, [api, checkWorkingContextMatches, onSessionRecovered, pickerEndpoint, sessionExpired]);

  useEffect(() => {
    if (!hasUnsavedWork && !sessionExpired) return;
    const onFocus = () => {
      void verifySessionOnFocus();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void verifySessionOnFocus();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [hasUnsavedWork, sessionExpired, verifySessionOnFocus]);

  const verifySessionBeforeSave = useCallback(async (): Promise<boolean> => {
    if (mismatchRef.current !== null) return false;
    if (!pickerEndpoint || !isSafeLinkUrl(pickerEndpoint)) return true;
    if (!sessionHadExpiredRef.current && !sessionExpired) return true;

    // Fail-closed after any 401: verify user identity first, then verify working context matches before allowing Save.
    try {
      await api.me();
      if (sessionExpired) {
        setSessionExpired(false);
        onSessionRecovered?.();
      }
      const ok = await checkWorkingContextMatches();
      return ok;
    } catch (err) {
      if (isApiError(err, "user-changed")) {
        mismatchRef.current = "account";
        setMismatch("account");
        setSessionExpired(false);
      } else if (isApiError(err, "unauthenticated")) {
        sessionHadExpiredRef.current = true;
        setSessionExpired(true);
      } else {
        onSessionVerifyError?.(err instanceof Error ? err : new Error(String(err)));
      }
      return false;
    }
  }, [
    api,
    checkWorkingContextMatches,
    onSessionRecovered,
    onSessionVerifyError,
    pickerEndpoint,
    sessionExpired,
  ]);

  const handleDiscardAndSignIn = useCallback(() => {
    bypassLeaveGuard();
    abortAllUploads?.();
    api.endSession();
    goToLogin(router, panel.path);
  }, [abortAllUploads, api, bypassLeaveGuard, panel.path, router]);

  const handleReloadPage = useCallback(() => {
    bypassLeaveGuard();
    abortAllUploads?.();
    router.reload();
  }, [abortAllUploads, bypassLeaveGuard, router]);

  const rawLoginUrl = loginHref(panel.path);
  const safeLoginUrl = isSafeSameOriginUrl(rawLoginUrl) ? rawLoginUrl : "/login";

  let sessionBanner: ReactNode = null;
  if (mismatch === "account") {
    sessionBanner = (
      <Banner
        tone="bad"
        role="alert"
        title={t.formAccountChangedTitle}
        text={t.formAccountChangedText}
        action={
          <Button kind="secondary" size="sm" onClick={handleReloadPage}>
            {t.formReloadPage}
          </Button>
        }
      />
    );
  } else if (mismatch === "context") {
    sessionBanner = (
      <Banner
        tone="bad"
        role="alert"
        title={t.formContextChangedTitle}
        text={t.formContextChangedText}
        action={
          <Button kind="secondary" size="sm" onClick={handleReloadPage}>
            {t.formReloadPage}
          </Button>
        }
      />
    );
  } else if (sessionExpired) {
    sessionBanner = (
      <Banner
        tone="warn"
        role="alert"
        title={t.sessionEnded}
        text={t.sessionEndedText}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={safeLoginUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-semibold text-brand-ink underline underline-offset-2"
            >
              {t.sessionEndedSignIn}
            </a>
            <Button kind="secondary" size="sm" onClick={handleDiscardAndSignIn}>
              {t.formSessionExpiredDiscard}
            </Button>
          </div>
        }
      />
    );
  }

  const activePendingLeave = shouldGuard ? pendingLeave : null;
  const leaveDialog: ReactNode = activePendingLeave ? (
    <ConfirmDialog
      open
      onClose={() => {
        const current = activePendingLeave;
        setPendingLeave(null);
        current.cancel();
      }}
      tone="danger"
      title={t.formLeaveTitle}
      description={pendingUploads > 0 ? t.formLeaveUploadText : t.formLeaveText}
      cancelLabel={t.formLeaveStay}
      confirmLabel={t.formLeaveDiscard}
      onConfirm={() => {
        const current = activePendingLeave;
        setPendingLeave(null);
        current.confirm();
      }}
    />
  ) : null;

  return {
    shouldGuard,
    isSaveBlocked: mismatch !== null,
    hasSessionBanner: sessionBanner !== null,
    bypassLeaveGuard,
    verifySessionBeforeSave,
    sessionBanner,
    leaveDialog,
  };
}
