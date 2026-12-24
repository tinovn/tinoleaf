// Warning banner shown at the top of a View or Edit page when `page.page.trashed === true`.
// Offers a Restore button when the user is allowed to restore (`canRestore === true`), calling
// POST `_action/{resource}/restore` and refreshing the record, list and schema queries.
import { useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { Banner, Button, useToast } from "../tino-ui";
import { redirectHref } from "../actions/run-bulk-delete";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { retryAfterText, useText } from "../i18n";
import { useNotify } from "../notify/notify";
import { useRouter } from "../router";
import type { Page } from "../schema";

export interface TrashedBannerProps {
  page: Page;
  /** True when the server grants restore permission for this record (`record.can.restore`). */
  canRestore?: boolean;
  /** Optional callback after restore succeeds (for example refetching the edit form). */
  onRestored?: () => void;
  /** What the trash means on this page. */
  text?: string;
}

export function TrashedBanner({ page, canRestore, onRestored, text }: TrashedBannerProps) {
  const t = useText();
  const api = useApi();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  if (!page.page.trashed) return null;

  const resource = page.page.resource;
  const recordKey = page.page.record_key;

  const restore = async () => {
    if (!resource || recordKey === undefined || busy) return;
    setBusy(true);
    try {
      const result = await api.runAction(resource.slug, "restore", { key: recordKey });
      notify(result.notification);
      void queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resource.slug) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.schemas() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.record(resource.slug, recordKey) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.infolist(resource.slug, recordKey) });
      const href = redirectHref(page.panel.path, result.redirect);
      if (href) {
        router.navigate(href);
      } else {
        onRestored?.();
      }
    } catch (err) {
      if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) return;
      const text = isApiError(err, "forbidden")
        ? t.restoreForbidden
        : isApiError(err, "session-refreshed")
          ? t.sessionRefreshed
          : isApiError(err, "not-found")
            ? t.notFoundText
            : isApiError(err, "throttled")
              ? retryAfterText(t, err.retryAfter)
              : isApiError(err, "network")
                ? t.networkErrorText
                : t.serverErrorText;
      toast({ tone: "bad", title: t.restoreFailed, text, duration: 0 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Banner
      tone="warn"
      title={t.trashedBannerTitle}
      text={text}
      className="mb-4"
      action={
        canRestore && resource && recordKey !== undefined ? (
          <Button
            kind="secondary"
            size="sm"
            icon={<RotateCcw aria-hidden="true" className="size-4" strokeWidth={2} />}
            disabled={busy}
            onClick={() => void restore()}
          >
            {t.restore}
          </Button>
        ) : undefined
      }
    />
  );
}
