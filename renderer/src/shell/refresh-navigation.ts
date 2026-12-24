// refreshNavigation(): the menu's badges again, without reloading the page. The shell registers how (it knows the open
// page and the query cache); the host application calls it from anywhere, such as a server-sent event.
import type { Page } from "../schema";
import { mergedRefresh } from "./merged-refresh";

const merged = mergedRefresh();

/** Registers the mounted shell. Returns the release. */
export const setNavigationRefresher = merged.set;

/**
 * Loads the menu badges again. Forms, tables and blocks of the open page are left alone. Calls made while one is
 * running are merged into a single extra run, so no change is missed. Does nothing when nobody is signed in; a failed
 * request keeps the badges already shown.
 */
export const refreshNavigation: () => Promise<void> = merged.run;

/** `page` with the menu, and the cluster navigation when it is the same cluster, of a newer answer. */
export function withNavigationOf(page: Page, fresh: Page): Page {
  const sameCluster = page.cluster !== undefined && page.cluster.slug === fresh.cluster?.slug;
  return { ...page, navigation: fresh.navigation, ...(sameCluster ? { cluster: fresh.cluster } : {}) };
}
