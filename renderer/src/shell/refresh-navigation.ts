// refreshNavigation(): the menu's badges again, without reloading the page. The shell registers how (it knows the open
// page and the query cache); the host application calls it from anywhere, such as a server-sent event.
import type { Page } from "../schema";

type Refresher = () => Promise<void>;

let refresher: Refresher | null = null;
let running: Promise<void> | null = null;
let again = false;

/** Registers the mounted shell. Returns the release. */
export function setNavigationRefresher(next: Refresher): () => void {
  refresher = next;
  return () => {
    if (refresher === next) refresher = null;
  };
}

/**
 * Loads the menu badges again. Forms, tables and blocks of the open page are left alone. Calls made while one is
 * running are merged into a single extra run, so no change is missed. Does nothing when nobody is signed in; a failed
 * request keeps the badges already shown.
 */
export function refreshNavigation(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  const run = async () => {
    try {
      do {
        again = false;
        await refresher?.();
      } while (again);
    } finally {
      running = null;
    }
  };
  running = run();
  return running;
}

/** `page` with the menu, and the cluster navigation when it is the same cluster, of a newer answer. */
export function withNavigationOf(page: Page, fresh: Page): Page {
  const sameCluster = page.cluster !== undefined && page.cluster.slug === fresh.cluster?.slug;
  return { ...page, navigation: fresh.navigation, ...(sameCluster ? { cluster: fresh.cluster } : {}) };
}
