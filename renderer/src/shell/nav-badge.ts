// Counts next to menu items, tabs and cluster entries (`NavItem.badge`, `NavItem.badge_color`). The design system draws
// the pill of the menu and of the tabs in its own neutral colour; the renderer's link (router-link.tsx), which wraps
// the pill, gives it the design system's tone when the server sends one.
import { createContext } from "react";
import type { Color, NavItem } from "../schema";

const MAX_COUNT = 99;

/** "99+" above 99, so the pill never pushes the label out. */
export const badgeText = (badge: number | undefined): number | string | undefined =>
  badge !== undefined && badge > MAX_COUNT ? `${MAX_COUNT}+` : badge;

// An open menu item has a solid fill: the pill gets the panel colour there, the tone stays in the number.
const ON_SELECTED = "aria-[current=page]:[&_.tabular-nums]:bg-panel";

/** For the link around the pill (its only `tabular-nums` element). */
const BADGE_TONE: Record<Color, string> = {
  success: `[&_.tabular-nums]:bg-ok-bg [&_.tabular-nums]:text-ok ${ON_SELECTED}`,
  warning: `[&_.tabular-nums]:bg-warn-bg [&_.tabular-nums]:text-warn ${ON_SELECTED}`,
  danger: `[&_.tabular-nums]:bg-bad-bg [&_.tabular-nums]:text-bad ${ON_SELECTED}`,
  info: `[&_.tabular-nums]:bg-info-bg [&_.tabular-nums]:text-info ${ON_SELECTED}`,
  neutral: `[&_.tabular-nums]:bg-off-bg [&_.tabular-nums]:text-off ${ON_SELECTED}`,
};

export type BadgeTones = ReadonlyMap<string, string>;

/** Classes by link address, for the links drawn inside the provider. */
export const BadgeTonesContext = createContext<BadgeTones>(new Map());

/** The tones of these items; a colour this bundle does not know keeps the neutral pill. */
export function badgeTones(items: readonly NavItem[], hrefOf: (page: string) => string): BadgeTones {
  const tones = new Map<string, string>();
  for (const { page, badge, badge_color } of items) {
    if (badge === undefined || badge_color === undefined || !Object.hasOwn(BADGE_TONE, badge_color)) continue;
    tones.set(hrefOf(page), BADGE_TONE[badge_color]);
  }
  return tones;
}
