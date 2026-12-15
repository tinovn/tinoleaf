// Notifications through the design system's Toast (bottom right, aria-live polite, at most 3, hides after 5 s;
// errors stay until closed). `useNotify` shows a server `Notification` (ActionResult); `useNotifyError` turns an
// API error of a delete into the renderer's own words (server `message` is never shown, http-contract.md §6).
import { useCallback } from "react";
import { useToast, type Tone } from "../tino-ui";
import { isApiError } from "../api/errors";
import { retryAfterText, useText } from "../i18n";
import type { Notification } from "../schema";

const TONE: Record<Notification["status"], Tone> = { success: "ok", warning: "warn", danger: "bad", info: "info" };

export function useNotify(): (n: Notification) => void {
  const toast = useToast();
  return useCallback(
    (n: Notification) =>
      toast({ tone: TONE[n.status], title: n.title, text: n.body, duration: n.status === "danger" ? 0 : undefined }),
    [toast],
  );
}

export function useNotifyError(): (err: unknown) => void {
  const toast = useToast();
  const t = useText();
  return useCallback(
    (err: unknown) => {
      // The session guard is already taking the user to the login page or reloading.
      if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) return;
      const text = isApiError(err, "forbidden")
        ? t.deleteForbidden
        : isApiError(err, "conflict")
          ? (err.detail ?? t.forceDeleteConflict)
          : isApiError(err, "session-refreshed")
            ? t.sessionRefreshedDelete
            : isApiError(err, "not-found")
              ? t.notFoundText
              : isApiError(err, "throttled")
                ? retryAfterText(t, err.retryAfter)
                : isApiError(err, "network")
                  ? t.networkErrorText
                  : t.serverErrorText;
      toast({ tone: "bad", title: t.deleteFailed, text, duration: 0 });
    },
    [toast, t],
  );
}
