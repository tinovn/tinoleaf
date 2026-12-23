// Pages of a cluster drawn as tabs (`ClusterNav.layout = "tabs"`, schema/v1 1.21): one PageTabs row above the page.
// Part of the shell, not of the page, so the row stays (with its focus and scroll position) while the next tab loads.
import { useId, type ReactNode } from "react";
import { PageTabs, cx, pageTabPanelProps } from "../tino-ui";
import { pageHref } from "../router";
import type { ClusterNav } from "../schema";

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
  const fill = full && hasTabs;

  // The same elements in every case, so the open page is not mounted again when the row appears or the frame changes.
  return (
    <div className={fill ? "absolute inset-0 flex flex-col" : "contents"}>
      {hasTabs && (
        <PageTabs
          label={cluster!.label}
          idPrefix={id}
          activation="manual"
          value={open ?? ""}
          tabs={items.map((item) => ({
            value: item.page,
            label: item.label,
            href: pageHref(base, item.page),
            count: item.badge,
          }))}
          className={cx(fill && "mb-0 shrink-0 p-(--page-pad) pb-0")}
        />
      )}
      <div
        className={fill ? "relative min-h-0 flex-1" : "contents"}
        {...(open !== null ? pageTabPanelProps(id, open) : {})}
      >
        {children}
      </div>
    </div>
  );
}
