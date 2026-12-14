// Bulk delete: `_action/{resource}/bulk_delete` with 1–100 keys (selection is per page, ≤ 100 rows). The server
// deletes what the user may delete and says how many in `notification` (a partial result is `warning`).
// `redirect` is a page id; only one inside this panel is followed.
import type { ApiClient } from "../api/client";
import { pageHref, parseRoute } from "../router";
import type { ActionResult } from "../schema";

export const BULK_MAX = 100;

export function runBulkDelete(api: ApiClient, resource: string, keys: readonly string[]): Promise<ActionResult> {
  if (keys.length < 1 || keys.length > BULK_MAX) {
    return Promise.reject(new RangeError(`bulk delete takes 1 to ${BULK_MAX} keys, got ${keys.length}`));
  }
  return api.bulkDelete(resource, [...keys]);
}

/** Link for a `redirect` page id, or null when it is not a plain page of this panel ("products", "products/12/edit"). */
export function redirectHref(base: string, pageId: string | undefined): string | null {
  if (pageId === undefined) return null;
  // A page id is path segments only: no scheme, host, query, fragment, backslash, empty or dot segment.
  if (!/^[^/\\?#:]+(\/[^/\\?#:]+)*$/.test(pageId) && pageId !== "") return null;
  if (pageId.split("/").some((part) => part === "." || part === "..")) return null;
  const href = pageHref(base, pageId);
  const route = parseRoute(href, base);
  return route.name === "not-found" || route.name === "login" ? null : href;
}
