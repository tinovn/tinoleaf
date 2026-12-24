// Pages of a cluster drawn as tabs (`ClusterNav.layout = "tabs"`, schema/v1 1.21): one PageTabs row above the page.
// Part of the shell, not of the page, so the row stays (with its focus and scroll position) while the next tab loads.
import { useCallback, useId, useState, type ReactNode } from "react";
import { isDuoIconName } from "../actions/run-custom-action";
import { DuoIcon, PageTabs, cx, pageTabPanelProps, type DuoIconName } from "../tino-ui";
import { pageHref } from "../router";
import type { ClusterNav } from "../schema";
import { BadgeTonesContext, badgeText, badgeTones } from "./nav-badge";
import { TabGroupContext, type SetTabCount } from "./tab-group-context";

export interface ClusterTabsProps {
  /** The open page's cluster; undefined draws the page alone. */
  cluster: ClusterNav | undefined;
  base: string;
  /** Resource or page slug of the route, matching `NavItem.page` of its tab. */
  current: string | null;
  /** The open page fills the frame (isFullPage). */
  full: boolean;
  children: ReactNode;
}

export function ClusterTabs({ cluster, base, current, full, children }: ClusterTabsProps) {
  const id = useId();
  const items = cluster?.layout === "tabs" ? cluster.sections.flatMap((section) => section.items) : [];
  // A single tab says nothing the menu item and the page title do not say.
  const hasTabs = items.length > 1;
  const open = hasTabs && items.some((item) => item.page === current) ? current : null;

  // Records of the open table. A count of another page is stale the moment the tab changes, so it is dropped.
  const [counted, setCounted] = useState<{ page: string; count: number } | null>(null);
  const setCount = useCallback<SetTabCount>(
    (page, count) => setCounted((prev) => (prev?.page === page && prev.count === count ? prev : { page, count })),
    [],
  );
  // A count the menu item already carries (work to do) says more than the number of records, which stays gray.
  const shown = items.map((item) =>
    item.badge === undefined && item.page === open && counted?.page === open
      ? { ...item, badge: counted.count, badge_color: "neutral" as const }
      : item,
  );

  // All or none: a tab without an icon among others that have one looks like a mistake.
  const hasIcons = shown.every((item) => isDuoIconName(item.icon));

  // The same elements in every case, so the open page is not mounted again when the row appears or the frame changes.
  // A full page leaves the frame its line (a 1px inset shadow at the top and left) and its rounded corner.
  return (
    <div
      className={
        full ? "absolute inset-0 top-px left-px flex flex-col overflow-hidden rounded-(--frame-r)" : "contents"
      }
    >
      {hasTabs && (
        <BadgeTonesContext.Provider value={badgeTones(shown, (page) => pageHref(base, page))}>
          <PageTabs
            label={cluster!.label}
            idPrefix={id}
            activation="manual"
            value={open ?? ""}
            tabs={shown.map((item) => ({
              value: item.page,
              label: item.label,
              icon: hasIcons ? <DuoIcon name={item.icon as DuoIconName} /> : undefined,
              href: pageHref(base, item.page),
              // Nothing to count needs no pill.
              count: badgeText(item.badge) || undefined,
            }))}
            // The negative margins undo the 1px of the box, so the row does not move between a full page and a padded one.
            className={cx(full && "-mt-px mb-0 -ml-px shrink-0 p-(--page-pad) pb-3")}
          />
        </BadgeTonesContext.Provider>
      )}
      <div
        className={full ? "relative min-h-0 flex-1" : "contents"}
        {...(open !== null ? pageTabPanelProps(id, open) : {})}
      >
        <TabGroupContext.Provider value={open === null ? null : setCount}>{children}</TabGroupContext.Provider>
      </div>
    </div>
  );
}
