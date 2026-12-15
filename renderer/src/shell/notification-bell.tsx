// Topbar notification bell and inbox drawer (schema v1.5):
// - Shown only when the current page schema carries `notifications` (panel enabled database notifications).
// - Starts with `page.notifications.unread_count` and stays in sync with every list/mark-read response.
// - Optional `poll_seconds` refreshes only while `document.visibilityState === "visible"`, pausing when hidden.
// - Clicking an item marks it read; internal `href` ("/..." and not "//...") closes the drawer and navigates SPA.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  cx,
  Drawer,
  DuoIcon,
  EmptyState,
  ErrorState,
  FOCUS_RING,
  IconButton,
  Segmented,
  Skeleton,
  StatusDot,
  useToast,
  type Tone,
} from "../tino-ui";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { formatDateTime } from "../format";
import { retryAfterText, useLocale, useText } from "../i18n";
import { useRouter } from "../router";
import type { NotificationsConfig, NotificationsListResponse, Page, PanelNotificationItem } from "../schema";

type FilterMode = "all" | "unread";

const ORIGIN = "http://tinoleaf.invalid";
const SKELETON_ROWS = [0, 1, 2] as const;
const STATUS_TONE: Record<PanelNotificationItem["status"], Tone> = {
  success: "ok",
  warning: "warn",
  danger: "bad",
  info: "info",
};

/** Accepts only same-origin relative paths starting with "/" (never "//", backslashes, or external URLs). */
export function safeNotificationHref(href: string | undefined): string | null {
  if (!href || !href.startsWith("/") || href.startsWith("//") || href.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(href, ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== ORIGIN || url.pathname.startsWith("//")) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

function NotificationSkeleton() {
  const t = useText();
  return (
    <div role="status" aria-busy="true" aria-label={t.notificationsLoading}>
      <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-panel">
        {SKELETON_ROWS.map((index) => (
          <li key={index} className="flex items-start gap-3 px-4 py-3.5">
            <Skeleton className="mt-1.5 size-2 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3 w-28" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NotificationErrorView({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const t = useText();
  if (isApiError(error)) {
    if (error.kind === "unauthenticated" || error.kind === "user-changed") return null;
    if (error.kind === "throttled") {
      return <ErrorState title={t.throttledTitle} detail={retryAfterText(t, error.retryAfter)} onRetry={onRetry} />;
    }
    if (error.kind === "network") {
      return <ErrorState title={t.networkErrorTitle} detail={t.networkErrorText} onRetry={onRetry} />;
    }
    if (error.kind === "forbidden") {
      return <ErrorState title={t.forbiddenTitle} detail={t.forbiddenText} onRetry={onRetry} />;
    }
    if (error.kind === "bad-response") {
      return <ErrorState title={t.notificationsLoadFailed} detail={t.badResponseText} onRetry={onRetry} />;
    }
    return (
      <ErrorState
        title={t.notificationsLoadFailed}
        detail={t.serverErrorText}
        code={error.status ? `HTTP ${error.status}` : undefined}
        onRetry={onRetry}
      />
    );
  }
  return <ErrorState title={t.notificationsLoadFailed} detail={t.serverErrorText} onRetry={onRetry} />;
}

export interface NotificationBellProps {
  panelId: string;
  timezone: string;
  config: NotificationsConfig;
}

export function NotificationBell({ panelId, timezone, config }: NotificationBellProps) {
  const t = useText();
  const locale = useLocale();
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [unreadOverride, setUnreadOverride] = useState<{ base: NotificationsConfig; count: number } | null>(null);
  const [visible, setVisible] = useState(() => typeof document === "undefined" || document.visibilityState === "visible");

  const unreadOnly = filter === "unread";
  const unreadCount = unreadOverride && unreadOverride.base === config ? unreadOverride.count : config.unread_count;
  const pollSeconds = typeof config.poll_seconds === "number" && config.poll_seconds > 0 ? config.poll_seconds : null;

  const openRef = useRef(open);
  const unreadOnlyRef = useRef(unreadOnly);
  const configRef = useRef(config);
  useEffect(() => {
    openRef.current = open;
    unreadOnlyRef.current = unreadOnly;
    configRef.current = config;
  }, [open, unreadOnly, config]);

  const syncUnreadCount = useCallback(
    (nextCount: number) => {
      const safeCount = Math.max(0, nextCount);
      setUnreadOverride({ base: configRef.current, count: safeCount });
      queryClient.setQueriesData<Page>({ queryKey: queryKeys.schemas() }, (prev) =>
        prev?.notifications && prev.notifications.unread_count !== safeCount
          ? { ...prev, notifications: { ...prev.notifications, unread_count: safeCount } }
          : prev,
      );
    },
    [queryClient],
  );

  const listQuery = useQuery({
    queryKey: queryKeys.notifications(panelId, unreadOnly),
    queryFn: async ({ signal }) => {
      const res = await api.listNotifications(unreadOnly, signal);
      syncUnreadCount(res.unread_count);
      return res;
    },
    enabled: open,
  });

  useEffect(() => {
    if (pollSeconds === null || typeof document === "undefined") return;
    const onVisibilityChange = () => {
      setVisible(document.visibilityState === "visible");
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [pollSeconds]);

  useEffect(() => {
    if (pollSeconds === null || !visible) return;
    let inFlight: AbortController | null = null;
    const tick = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (openRef.current) {
        void queryClient.refetchQueries({
          queryKey: queryKeys.notifications(panelId, unreadOnlyRef.current),
          exact: true,
        });
        return;
      }
      if (inFlight) return;
      const controller = new AbortController();
      inFlight = controller;
      // Background poll asks for unread_only=true so an empty inbox transfers minimal JSON while keeping badge fresh.
      void api
        .listNotifications(true, controller.signal)
        .then((res) => {
          syncUnreadCount(res.unread_count);
          queryClient.setQueryData<NotificationsListResponse>(queryKeys.notifications(panelId, true), res);
        })
        .catch(() => {
          // Silent on background poll: never show unsolicited popups or toasts.
        })
        .finally(() => {
          if (inFlight === controller) inFlight = null;
        });
    };
    const timer = window.setInterval(tick, pollSeconds * 1000);
    return () => {
      window.clearInterval(timer);
      inFlight?.abort();
      inFlight = null;
    };
  }, [api, panelId, pollSeconds, queryClient, syncUnreadCount, visible]);

  const notifyMutationError = useCallback(
    (err: unknown) => {
      if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) return;
      const text = isApiError(err, "session-refreshed")
        ? t.sessionRefreshed
        : isApiError(err, "throttled")
          ? retryAfterText(t, err.retryAfter)
          : isApiError(err, "network")
            ? t.networkErrorText
            : isApiError(err, "forbidden")
              ? t.forbiddenText
              : t.serverErrorText;
      toast({ tone: "bad", title: t.notificationsActionFailed, text, duration: 0 });
    },
    [t, toast],
  );

  const markOneMutation = useMutation({
    mutationFn: (id: string) => api.markNotificationRead(id),
    onSuccess: (res, id) => {
      syncUnreadCount(res.unread_count);
      queryClient.setQueryData<NotificationsListResponse>(queryKeys.notifications(panelId, false), (prev) =>
        prev
          ? {
              unread_count: res.unread_count,
              items: prev.items.map((it) => (it.id === id ? { ...it, read: true } : it)),
            }
          : prev,
      );
      queryClient.setQueryData<NotificationsListResponse>(queryKeys.notifications(panelId, true), (prev) =>
        prev
          ? {
              unread_count: res.unread_count,
              items: prev.items.filter((it) => it.id !== id),
            }
          : prev,
      );
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => api.markAllNotificationsRead(),
    onSuccess: (res) => {
      syncUnreadCount(res.unread_count);
      queryClient.setQueryData<NotificationsListResponse>(queryKeys.notifications(panelId, false), (prev) =>
        prev
          ? {
              unread_count: res.unread_count,
              items: prev.items.map((it) => (it.read ? it : { ...it, read: true })),
            }
          : prev,
      );
      queryClient.setQueryData<NotificationsListResponse>(queryKeys.notifications(panelId, true), (prev) =>
        prev ? { unread_count: res.unread_count, items: [] } : prev,
      );
    },
    onError: notifyMutationError,
  });

  const handleItemClick = async (item: PanelNotificationItem) => {
    if (markingId === item.id || markAllMutation.isPending) return;
    const target = safeNotificationHref(item.href);
    if (!item.read) {
      setMarkingId(item.id);
      try {
        await markOneMutation.mutateAsync(item.id);
      } catch (err) {
        notifyMutationError(err);
        return;
      } finally {
        setMarkingId((current) => (current === item.id ? null : current));
      }
    }
    if (target) {
      setOpen(false);
      router.navigate(target);
    }
  };

  const items = listQuery.data?.items ?? [];

  return (
    <>
      <IconButton
        label={t.notificationsTitle}
        badge={unreadCount > 0 ? unreadCount : undefined}
        badgeLabel={unreadCount > 0 ? t.notificationsUnreadBadge(unreadCount) : false}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <DuoIcon name="bell" className="size-5" />
      </IconButton>

      <Drawer open={open} onClose={() => setOpen(false)} title={t.notificationsTitle}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <Segmented<FilterMode>
            label={t.notificationsFilterLabel}
            value={filter}
            options={[
              ["all", t.filterAll],
              ["unread", t.notificationsFilterUnread],
            ]}
            onChange={setFilter}
          />
          <Button
            kind="ghost"
            size="sm"
            disabled={unreadCount === 0 || markAllMutation.isPending}
            onClick={() => markAllMutation.mutate()}
          >
            {t.notificationsMarkAllRead}
          </Button>
        </div>

        {listQuery.isPending ? (
          <NotificationSkeleton />
        ) : listQuery.isError ? (
          <NotificationErrorView error={listQuery.error} onRetry={() => void listQuery.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon="bell"
            title={unreadOnly ? t.notificationsEmptyUnread : t.notificationsEmptyAll}
          />
        ) : (
          <ul
            aria-label={t.notificationsListLabel}
            className="divide-y divide-line overflow-hidden rounded-card border border-line bg-panel"
          >
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={markingId === item.id || markAllMutation.isPending}
                  onClick={() => void handleItemClick(item)}
                  className={cx(
                    "flex min-h-11 w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-panel-2 disabled:cursor-wait",
                    FOCUS_RING,
                  )}
                >
                  <StatusDot tone={STATUS_TONE[item.status]} className="mt-1.5" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span
                        className={cx(
                          "block text-sm leading-snug",
                          item.read ? "font-medium text-ink-2" : "font-semibold text-ink",
                        )}
                      >
                        {item.title}
                      </span>
                      {!item.read && (
                        <>
                          <span aria-hidden="true" className="mt-1.5 inline-block size-2 shrink-0 rounded-full bg-brand" />
                          <span className="sr-only">{t.notificationsUnreadDot}</span>
                        </>
                      )}
                    </span>
                    {item.body && (
                      <span className="mt-0.5 block text-[13px] leading-snug text-ink-2">{item.body}</span>
                    )}
                    <time
                      dateTime={item.created_at}
                      className="mt-1 block font-mono text-[12px] text-ink-3 tabular-nums"
                    >
                      {formatDateTime(item.created_at, locale, timezone)}
                    </time>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Drawer>
    </>
  );
}
