// Sub-navigation layout for pages that belong to a menu cluster (schema v1.12).
// >= 1025 px (`desk:`): two columns with a sticky 220 px left nav (section labels + SPA links, active item marked with
// `aria-current="page"` in the design system's selected tokens) and the full page on the right.
// <= 1024 px: a compact SelectInput above the page header with a screen-reader label ("Mục trong {cluster.label}").
import type { ReactNode } from "react";
import { DuoIcon, FOCUS_RING, SelectInput, cx, useTinoLink, type DuoIconName, type SelectOption } from "../tino-ui";
import { isDuoIconName } from "../actions/run-custom-action";
import { useText } from "../i18n";
import { pageHref } from "../router";
import type { ClusterNav, Page } from "../schema";
import { BadgeTonesContext, badgeText, badgeTones } from "./nav-badge";

const FALLBACK_CURRENT = "__cluster_current__";

/** Leading breadcrumb entry for a page inside a cluster, pointing to the cluster root page. None for tabs: the list, which
 * comes next, is a tab of the group itself. */
export function clusterBreadcrumb(page: Page): Array<[string, string?]> {
  if (!page.cluster || page.cluster.layout === "tabs") return [];
  return [[page.cluster.label, pageHref(page.panel.path, page.cluster.slug)]];
}

/** Looks up a resource's menu icon across top-level navigation and its cluster sub-navigation. */
export function resourceNavIcon(page: Page, resourceSlug: string): DuoIconName | undefined {
  const fromNav = page.navigation.flatMap((g) => g.items).find((i) => i.page === resourceSlug)?.icon;
  const fromCluster = page.cluster?.sections.flatMap((s) => s.items).find((i) => i.page === resourceSlug)?.icon;
  const candidate = fromNav ?? fromCluster;
  return isDuoIconName(candidate) ? candidate : undefined;
}

export interface ClusterLayoutProps {
  cluster: ClusterNav;
  base: string;
  /** Resource slug of the open page (matches `NavItem.page` in `cluster.sections`). */
  currentPage: string;
  /** Fallback title when the open page is not listed among `cluster.sections` items. */
  currentTitle?: string;
  children: ReactNode;
}

export function ClusterLayout({ cluster, base, currentPage, currentTitle, children }: ClusterLayoutProps) {
  const t = useText();
  const { Link, navigate } = useTinoLink();

  const flatItems = cluster.sections.flatMap((section) => section.items);
  const hasCurrent = flatItems.some((item) => item.page === currentPage);
  const selectedValue = hasCurrent ? currentPage : FALLBACK_CURRENT;
  const selectOptions: SelectOption[] = hasCurrent
    ? flatItems.map((item) => ({ value: item.page, label: item.label }))
    : [
        { value: FALLBACK_CURRENT, label: currentTitle || cluster.label, disabled: true },
        ...flatItems.map((item) => ({ value: item.page, label: item.label })),
      ];

  return (
    <div className="flex flex-col gap-4 desk:grid desk:grid-cols-[220px_minmax(0,1fr)] desk:items-start desk:gap-6">
      <nav
        aria-label={cluster.label}
        className="min-w-0 desk:sticky desk:top-6 desk:max-h-[calc(100dvh-120px)] desk:overflow-y-auto desk:rounded-card desk:bg-panel desk:p-2.5 desk:shadow-card"
      >
        <div className="desk:hidden">
          <SelectInput
            aria-label={t.clusterNavSelect(cluster.label)}
            value={selectedValue}
            onChange={(e) => {
              const next = e.target.value;
              if (next !== FALLBACK_CURRENT && next !== currentPage) {
                navigate(pageHref(base, next));
              }
            }}
            options={selectOptions}
            className="sm:max-w-[320px]"
          />
        </div>
        <BadgeTonesContext.Provider value={badgeTones(flatItems, (page) => pageHref(base, page))}>
          <div className="hidden desk:flex desk:flex-col desk:gap-3">
            {cluster.sections.map((section, si) => (
              <div key={section.label ?? si} className="flex flex-col gap-0.5">
                {section.label && (
                  <div className="px-3 pt-1.5 pb-1 text-xs font-semibold tracking-[0.02em] text-ink-3">
                    {section.label}
                  </div>
                )}
                {section.items.map((item) => {
                  const on = item.page === currentPage;
                  const icon = isDuoIconName(item.icon) ? item.icon : undefined;
                  return (
                    <Link
                      key={item.page}
                      href={pageHref(base, item.page)}
                      aria-current={on ? "page" : undefined}
                      className={cx(
                        "flex min-h-9 items-center gap-2.5 rounded-nav px-3 py-1.5 text-sm transition-colors",
                        FOCUS_RING,
                        on
                          ? "bg-selected font-semibold text-on-selected"
                          : "font-medium text-ink-2 hover:bg-panel-2 hover:text-ink",
                      )}
                    >
                      {icon && (
                        <DuoIcon
                          name={icon}
                          className={cx(
                            "size-[18px] shrink-0",
                            on ? "text-on-selected [--duo-o:.5]" : "text-ink-3",
                          )}
                        />
                      )}
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {item.badge !== undefined && (
                        <em
                          className={cx(
                            "ml-auto rounded-full px-2 py-px text-xs font-semibold not-italic tabular-nums",
                            on ? "bg-scrim text-on-selected" : "bg-panel-3 text-ink-2",
                          )}
                        >
                          {badgeText(item.badge)}
                        </em>
                      )}
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </BadgeTonesContext.Provider>
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
