// Pages of a cluster drawn as tabs (`ClusterNav.layout = "tabs"`, schema/v1 1.21): one PageTabs row above the page.
// Part of the shell, not of the page, so the row stays (with its focus and scroll position) while the next tab loads.
import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { isDuoIconName } from "../actions/run-custom-action";
import { DuoIcon, PageTabs, cx, pageTabPanelProps, type DuoIconName } from "../tino-ui";
import { pageHref } from "../router";
import type { ClusterNav } from "../schema";
import { BadgeTonesContext, badgeText, badgeTones } from "./nav-badge";
import { TabGroupContext, type SetTabCount } from "./tab-group-context";
import { TabRowSlotContext } from "./tab-row-actions";

export interface ClusterTabsProps {
  /** The open page's cluster; undefined draws the page alone. */
  cluster: ClusterNav | undefined;
  base: string;
  /** Resource or page slug of the route, matching `NavItem.page` of its tab. */
  current: string | null;
  /** Path of the address: a page under the bar of `flush` starts at its top. */
  pathname: string;
  /** The open page fills the frame (isFullPage). While the next one loads: the page before it, so the row changes once. */
  full: boolean;
  /** `Panel::flush_tabs`: the row is the same bar above every page of the group, and only the page below it scrolls. */
  flush: boolean;
  /** The next page is loading: what stands in for it needs the padding that a full page does without. */
  loading: boolean;
  children: ReactNode;
}

/** The end of the row takes no room, not even the gap before it, on a page without buttons there. */
const NO_EMPTY_END = "[&>:has(>[data-tab-row-actions]:empty)]:hidden";

export function ClusterTabs({ cluster, base, current, pathname, full, flush, loading, children }: ClusterTabsProps) {
  const id = useId();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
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

  const bar = full || (flush && hasTabs);
  // The page under the bar scrolls by itself and has the padding of the frame, 16px from the bar. So does what stands in
  // for the next page.
  const ownScroll = bar && (!full || (flush && loading));
  // The tabs stay within reach however far a page is scrolled; the next one starts at its top.
  const pageRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (pageRef.current) pageRef.current.scrollTop = 0;
  }, [pathname]);

  // The same elements in every case, so the open page is not mounted again when the row appears or the frame changes.
  // A full page leaves the frame its line (a 1px inset shadow at the top and left) and its rounded corner.
  return (
    <div
      className={
        bar ? "absolute inset-0 top-px left-px flex flex-col overflow-hidden rounded-(--frame-r)" : "contents"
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
            // As a bar the row is the page's own toolbar: 56px high, from edge to edge, with a line under it, and
            // the first label 16px from the edge, where the text of a list column starts.
            surface={bar ? "panel" : "canvas"}
            trailing={<div ref={setSlot} data-tab-row-actions="" className="flex items-center gap-1.5" />}
            className={cx(NO_EMPTY_END, bar && "mb-0 h-14 shrink-0 bg-panel pr-4 pl-1")}
          />
        </BadgeTonesContext.Provider>
      )}
      <div
        ref={pageRef}
        className={bar ? cx("relative min-h-0 flex-1", ownScroll && "overflow-y-auto") : "contents"}
        {...(open !== null ? pageTabPanelProps(id, open) : {})}
      >
        <div className={ownScroll ? "p-(--page-pad) pt-4!" : full && loading ? "p-(--page-pad)" : "contents"}>
          <TabRowSlotContext.Provider value={hasTabs ? slot : undefined}>
            <TabGroupContext.Provider value={open === null ? null : setCount}>{children}</TabGroupContext.Provider>
          </TabRowSlotContext.Provider>
        </div>
      </div>
    </div>
  );
}
