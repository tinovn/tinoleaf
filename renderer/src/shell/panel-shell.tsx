// Frame of every signed-in page (design: showcase tinoleaf frame): tino-ui AppFrame + Sidebar + Topbar. The menu
// comes from `navigation` of the current page's schema (the last one stays while the next page loads), or of the
// home page when this one is refused; the open item follows the route. The top bar shows global search (`⌘K`) only when `page.global_search` or `mount({ search })` is present, along with
// language and theme switches, and the account menu with the language group and sign-out. The sidebar collapses (kept
// in localStorage) and is a drawer at ≤ 1024 px (tino-ui). A staff panel (`panel.area = "staff"`) uses the staff frame
// (design system docs/dung-trong-app.md §5): staff badge, environment chip, roles in the account menu. A panel with a
// profile links "Profile and security" from the account menu.
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AppFrame,
  DuoIcon,
  EnvChip,
  FOCUS_RING,
  Sidebar,
  StaffBadge,
  Topbar,
  cx,
  useTinoLink,
  useToast,
  type DuoIconName,
  type NavGroup as UINavGroup,
} from "../tino-ui";
import { isApiError } from "../api/errors";
import { queryKeys, useApi, useMe } from "../api/queries";
import { PanelLogo } from "../brand/tinoleaf-logo";
import { useText } from "../i18n";
import { loginHref, pageHref, useRouter, type Route } from "../router";
import type { Boot, Locale, NavGroup, Page } from "../schema";
import { ClusterTabs } from "./cluster-tabs";
import { ContextPicker } from "./context-picker";
import { useTopbarLocale } from "./lang-switch";
import { BadgeTonesContext, badgeText, badgeTones } from "./nav-badge";
import { NoAccessPage } from "./no-access-page";
import { NotificationBell } from "./notification-bell";
import { isFullPage } from "./page-layout";
import { PanelContext } from "./panel-context";
import { isPageData, setPageRefresher } from "./refresh-page";
import { PanelSwitcher } from "./panel-switcher";
import { setNavigationRefresher, withNavigationOf } from "./refresh-navigation";
import { useGlobalSearch, type HostSearch } from "./use-global-search";
import type { Theme, ThemeMode } from "./use-theme";
import type { AppearanceController } from "../theme/appearance";
import { LazyOverlay } from "../lazy/lazy-boundary";
import { accountViewsLoader } from "../lazy/loaders";

const MINI_KEY = "tinoleaf.sidebar-mini";
const DEFAULT_ICON: DuoIconName = "doc";

/** Initials of a name for the avatar: first letters of the first and last words ("Minh Anh" → "MA"). */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const first = words[0]!.charAt(0);
  const last = words.length > 1 ? words.at(-1)!.charAt(0) : "";
  return `${first}${last}`.toLocaleUpperCase();
}

/** Page id of the menu item that is open for a route: the cluster slug when inside a cluster, else the resource. */
export function navKeyOf(route: Route, clusterSlug?: string | null): string | null {
  if (clusterSlug) return clusterSlug;
  switch (route.name) {
    case "dashboard":
      return "";
    case "list":
    case "create":
    case "view":
    case "edit":
      return route.resource;
    default:
      return null;
  }
}

/** Cluster slug that matches the current route (guards against stale placeholder data when leaving a cluster). */
function activeClusterSlug(route: Route, page: Page | undefined, isPlaceholderData: boolean): string | undefined {
  const cluster = page?.cluster;
  if (!cluster) return undefined;
  if (!isPlaceholderData) return cluster.slug;
  const routeKey = navKeyOf(route);
  if (routeKey === null) return undefined;
  if (routeKey === cluster.slug) return cluster.slug;
  const inCluster = cluster.sections.some((section) => section.items.some((item) => item.page === routeKey));
  return inCluster ? cluster.slug : undefined;
}

function toGroups(navigation: readonly NavGroup[], base: string): UINavGroup[] {
  return navigation.map((group) => ({
    label: group.label,
    items: group.items.map((item) => ({
      key: item.page,
      label: item.label,
      icon: (item.icon as DuoIconName | undefined) ?? DEFAULT_ICON,
      href: pageHref(base, item.page),
      count: badgeText(item.badge),
    })),
  }));
}

function readMini(): boolean {
  try {
    return window.localStorage.getItem(MINI_KEY) === "1";
  } catch {
    return false;
  }
}

export interface PanelShellProps {
  boot: Boot;
  route: Route;
  pageId: string | null;
  pathname: string;
  theme: Theme;
  themeMode: ThemeMode;
  onThemeModeChange: (next: ThemeMode) => void;
  onToggleTheme: () => void;
  onLocale: (locale: Locale) => void;
  appearance: AppearanceController;
  /** Host application parts, drawn once the user is known (MountOptions). */
  topbarEnd?: ReactNode;
  overlays?: ReactNode;
  search?: HostSearch;
  children: ReactNode;
}

export function PanelShell({
  boot,
  route,
  pageId,
  pathname,
  theme,
  themeMode,
  onThemeModeChange,
  onToggleTheme,
  onLocale,
  appearance,
  topbarEnd,
  overlays,
  search,
  children,
}: PanelShellProps) {
  const t = useText();
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { Link } = useTinoLink();
  const me = useMe();
  const base = boot.panel.path;
  const schema = useQuery({
    queryKey: queryKeys.schema(pageId ?? ""),
    queryFn: () => api.schema(pageId ?? ""),
    enabled: pageId !== null,
    placeholderData: keepPreviousData,
  });
  // A page the user may not open, or that does not exist, answers without a menu: the frame takes it from the home page,
  // so there is a way on. Not after a 401 or a change of user, which leave this page.
  const refused =
    schema.data === undefined &&
    schema.isError &&
    !isApiError(schema.error, "unauthenticated") &&
    !isApiError(schema.error, "user-changed");
  const needsHome = pageId === null || (pageId !== "" && refused);
  const home = useQuery({
    queryKey: queryKeys.schema(""),
    queryFn: () => api.schema(""),
    enabled: needsHome,
    // The menu of a page already seen stays until the home page answers.
    placeholderData: () =>
      queryClient.getQueriesData<Page>({ queryKey: queryKeys.schemas() }).find(([, page]) => page)?.[1],
  });
  /** What the frame is drawn from; the page itself only reads its own answer. */
  const frame = (needsHome ? undefined : schema.data) ?? home.data;
  const [mini, setMini] = useState(readMini);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const topbarLocale = useTopbarLocale(onLocale);
  const globalSearch = useGlobalSearch({
    panelId: frame?.panel.id ?? boot.panel.id,
    base,
    route,
    pathname,
    page: frame,
    host: search,
  });

  useEffect(() => {
    return setNavigationRefresher(async () => {
      try {
        const fresh = await api.schema(needsHome ? "" : pageId);
        queryClient.setQueriesData<Page>({ queryKey: queryKeys.schemas() }, (old) => old && withNavigationOf(old, fresh));
      } catch {
        // The badges on screen stay; the next page load or refresh brings them up to date.
      }
    });
  }, [api, needsHome, pageId, queryClient]);

  useEffect(
    () => setPageRefresher(() => queryClient.invalidateQueries({ predicate: ({ queryKey }) => isPageData(queryKey) })),
    [queryClient],
  );

  // Browser tab: "Page · Panel", and the panel alone while no page is known or after signing out. The next page's name
  // comes with its schema, so the old one stays while it loads.
  const brandName = boot.panel.brand.name;
  const pageTitle = pageId === null ? undefined : schema.data?.page.title;
  useEffect(() => {
    document.title = pageTitle ? `${pageTitle} · ${brandName}` : brandName;
    return () => {
      document.title = brandName;
    };
  }, [pageTitle, brandName]);

  // The design system measures the menu when it mounts, before its items are known, and again when it scrolls. Asked to
  // measure once the items are there, a menu longer than the screen shows "More" and scrolls to the open item.
  const menuRef = useRef<HTMLDivElement>(null);
  const menuItems = frame?.navigation.reduce((count, group) => count + group.items.length, 0) ?? 0;
  useEffect(() => {
    if (menuItems > 0) menuRef.current?.querySelector("nav")?.dispatchEvent(new Event("scroll"));
  }, [menuItems]);

  const signOut = () => {
    const target = loginHref(base);
    router.requestLeave(target, async (commitLeave) => {
      try {
        await api.logout();
      } catch (err) {
        if (!isApiError(err, "unauthenticated")) {
          toast({ tone: "bad", title: t.signOutFailed, duration: 0 });
          return;
        }
      }
      // Nothing of this session may stay on screen or in the cache.
      queryClient.clear();
      commitLeave(() => router.navigate(target, { replace: true }));
    });
  };

  // Signed in to the app but without `view_panel`: no frame, only the way out.
  if (me.isError && isApiError(me.error, "forbidden")) {
    return <NoAccessPage brand={boot.panel.brand} onSignOut={() => void signOut()} />;
  }

  const name = me.data?.name ?? "";
  const panelId = frame?.panel.id ?? boot.panel.id;
  const timezone = frame?.panel.timezone ?? boot.panel.timezone;
  const notifications = frame?.notifications;
  const panels = frame?.panels;
  const panel = frame?.panel ?? boot.panel;
  const staff = panel.area === "staff";
  const staffBadge = staff && !panel.hide_staff_badge;
  const compact = Boolean(panel.compact_topbar);
  const environment = panel.environment_label;
  const canCustomizeAppearance = Boolean(panel.appearance?.user_choice);
  const accountMenuItems =
    panel.has_profile || canCustomizeAppearance ? (
      <>
        {panel.has_profile && (
          <Link
            href={pageHref(base, "profile")}
            role="menuitem"
            className={cx(
              "flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm font-medium text-ink-2 hover:bg-panel-2 hover:text-ink",
              FOCUS_RING,
            )}
          >
            <DuoIcon name="lock" className="size-[18px]" />
            {t.profileMenu}
          </Link>
        )}
        {canCustomizeAppearance && (
          <button
            type="button"
            role="menuitem"
            onClick={() => setAppearanceOpen(true)}
            className={cx(
              "flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm font-medium text-ink-2 hover:bg-panel-2 hover:text-ink",
              FOCUS_RING,
            )}
          >
            <DuoIcon name="sliders" className="size-[18px]" />
            {t.appearanceMenu}
          </button>
        )}
      </>
    ) : undefined;
  const panelSwitcher =
    panels && panels.length >= 2 ? (
      <PanelSwitcher panels={panels} currentId={panelId} />
    ) : undefined;
  const contextPicker = panel.context_picker ? (
    <ContextPicker
      key={`${panelId}:${panel.context_picker.endpoint}`}
      panelId={panelId}
      base={base}
      picker={panel.context_picker}
    />
  ) : undefined;
  const clusterSlug =
    pageId !== null ? activeClusterSlug(route, schema.data, schema.isPlaceholderData) : undefined;
  // A record page has its own row of tabs, and its trail leads back to the list: the group's tabs above would be a second row.
  // Not in a panel with one bar for the whole group (`flush_tabs`), where it stays on every page.
  const flushTabs = Boolean(panel.flush_tabs);
  const isRecordPage = schema.data?.page.kind === "view" || schema.data?.page.kind === "edit";
  const cluster = clusterSlug !== undefined && (flushTabs || !isRecordPage) ? schema.data?.cluster : undefined;
  const signedIn = me.data !== undefined;
  const navigation = frame?.navigation ?? [];
  return (
    <PanelContext.Provider value={panel}>
      <AppFrame
        area={staff ? "nhan-vien" : "khach"}
        locationKey={pathname}
        mini={mini}
        onMiniChange={(next) => {
          setMini(next);
          try {
            window.localStorage.setItem(MINI_KEY, next ? "1" : "0");
          } catch {
            // storage blocked: the choice lasts until reload
          }
        }}
        sidebar={
          <BadgeTonesContext.Provider
            value={badgeTones(navigation.flatMap((group) => group.items), (page) => pageHref(base, page), "frame")}
          >
            <div ref={menuRef} className="contents">
              <Sidebar
                brand={{
                  href: pageHref(base, ""),
                  name: boot.panel.brand.name,
                  logo: <PanelLogo brand={boot.panel.brand} tone="frame" />,
                  mark: <PanelLogo brand={boot.panel.brand} tone="frame" mark />,
                }}
                groups={toGroups(navigation, base)}
                // "" is the home page: a page outside the menu needs a key that no item has.
                current={navKeyOf(route, clusterSlug) ?? "/"}
                env={environment}
              />
            </div>
          </BadgeTonesContext.Provider>
        }
        topbar={
          <Topbar
            left={
              staffBadge || panelSwitcher || contextPicker ? (
                <>
                  {staffBadge && <StaffBadge variant="topbar" />}
                  {panelSwitcher}
                  {contextPicker}
                </>
              ) : undefined
            }
            right={!compact && environment ? <EnvChip>{environment}</EnvChip> : undefined}
            compact={compact}
            env={compact ? environment : undefined}
            search={globalSearch}
            actions={
              <>
                {notifications && (
                  <NotificationBell panelId={panelId} timezone={timezone} config={notifications} />
                )}
                {signedIn && topbarEnd}
              </>
            }
            user={{ name, email: me.data?.email ?? "", initials: initialsOf(name), roles: me.data?.roles }}
            menu={accountMenuItems}
            signOut={{ onClick: () => void signOut() }}
            theme={{ mode: theme, onToggle: onToggleTheme }}
            locale={boot.panel.single_locale ? undefined : topbarLocale}
          />
        }
      >
        <ClusterTabs
          cluster={cluster}
          base={base}
          current={navKeyOf(route)}
          pathname={pathname}
          full={
            schema.data !== undefined &&
            isFullPage(schema.data) &&
            (!schema.isPlaceholderData || cluster !== undefined)
          }
          flush={flushTabs}
          loading={schema.isPlaceholderData}
        >
          {children}
        </ClusterTabs>
        {canCustomizeAppearance && (
          <LazyOverlay
            open={appearanceOpen}
            onClose={() => setAppearanceOpen(false)}
            kind="drawer"
            size="md"
            title={t.appearanceTitle}
            sub={t.appearanceSub}
            loader={accountViewsLoader}
            render={({ AppearanceDrawer }) => (
              <AppearanceDrawer
                open={appearanceOpen}
                onClose={() => setAppearanceOpen(false)}
                panel={panel}
                theme={theme}
                mode={themeMode}
                onModeChange={onThemeModeChange}
                appearance={appearance}
              />
            )}
          />
        )}
      </AppFrame>
      {signedIn && overlays}
    </PanelContext.Provider>
  );
}
