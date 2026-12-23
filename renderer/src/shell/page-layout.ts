// Which frame a page is drawn in (schema/v1 1.21).
import type { Page } from "../schema";

/**
 * `layout: "full"`: no page header, no padding, the blocks fill the height under the top bar (and under the tabs of a
 * tab cluster). A cluster drawn as a side column keeps the default frame: its menu needs the page padding.
 */
export const isFullPage = (page: Page): boolean =>
  page.page.kind === "custom" &&
  page.page.layout === "full" &&
  (page.cluster === undefined || page.cluster.layout === "tabs");
