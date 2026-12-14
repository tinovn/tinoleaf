import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../api/client";
import { redirectHref, runBulkDelete } from "./run-bulk-delete";

describe("redirectHref (ActionResult.redirect stays inside the panel)", () => {
  it.each([
    ["products", "/admin/products"],
    ["products/12/edit", "/admin/products/12/edit"],
    ["", "/admin"],
  ])("follows page id %j", (pageId, href) => {
    expect(redirectHref("/admin", pageId)).toBe(href);
  });

  it.each(["https://evil.test/x", "//evil.test", "/admin/products", "products?x=1", "a\\b", "_rows/products", "login", "products//edit", "javascript:alert(1)", "..", "products/../create", "./products"])(
    "refuses %j",
    (pageId) => {
      expect(redirectHref("/admin", pageId)).toBeNull();
    },
  );

  it("no redirect → null", () => {
    expect(redirectHref("/admin", undefined)).toBeNull();
  });
});

describe("runBulkDelete", () => {
  it("refuses 0 or more than 100 keys without calling the server", async () => {
    const bulkDelete = vi.fn();
    const api = { bulkDelete } as unknown as ApiClient;
    await expect(runBulkDelete(api, "products", [])).rejects.toThrow(RangeError);
    await expect(runBulkDelete(api, "products", Array.from({ length: 101 }, (_, i) => String(i)))).rejects.toThrow(
      RangeError,
    );
    expect(bulkDelete).not.toHaveBeenCalled();
  });
});
