import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRouter,
  goToLogin,
  isSafeLinkUrl,
  isSafeSameOriginUrl,
  loginHref,
  MAX_SAFE_LINK_URL_LENGTH,
  pageHref,
  pageIdOf,
  parseRoute,
  safeNext,
} from "./router";

describe("parseRoute", () => {
  it.each([
    ["/admin", { name: "dashboard" }],
    ["/admin/", { name: "dashboard" }],
    ["/admin/login", { name: "login" }],
    ["/admin/products", { name: "list", resource: "products" }],
    ["/admin/products/", { name: "list", resource: "products" }],
    ["/admin/products/create", { name: "create", resource: "products" }],
    ["/admin/products/12/edit", { name: "edit", resource: "products", key: "12" }],
    ["/admin/products/a%20b/edit", { name: "edit", resource: "products", key: "a b" }],
    ["/admin/products/12", { name: "view", resource: "products", key: "12" }],
    ["/admin/orders/a%20b", { name: "view", resource: "orders", key: "a b" }],
    ["/admin/products/_infolist", { name: "not-found" }],
    ["/admin/login/12", { name: "not-found" }],
    ["/admin/products/12/other", { name: "not-found" }],
    ["/admin/products/12/edit/x", { name: "not-found" }],
    ["/admin/_rows/products", { name: "not-found" }],
    ["/admin/products/_x/edit", { name: "not-found" }],
    ["/admin//products", { name: "not-found" }],
    ["/admin/login/create", { name: "not-found" }],
    ["/admin/products/%E0%A4%A/edit", { name: "not-found" }],
    ["/adminx", { name: "not-found" }],
    ["/other", { name: "not-found" }],
  ])("%s", (path, route) => {
    expect(parseRoute(path, "/admin")).toEqual(route);
  });

  it("works with a trailing slash in the base and with a panel at the site root", () => {
    expect(parseRoute("/admin/products", "/admin/")).toEqual({ name: "list", resource: "products" });
    expect(parseRoute("/", "/")).toEqual({ name: "dashboard" });
    expect(parseRoute("/products/create", "")).toEqual({ name: "create", resource: "products" });
  });
});

describe("page ids and links", () => {
  it("maps routes to the page id of _schema", () => {
    expect(pageIdOf({ name: "dashboard" })).toBe("");
    expect(pageIdOf({ name: "list", resource: "products" })).toBe("products");
    expect(pageIdOf({ name: "create", resource: "products" })).toBe("products/create");
    expect(pageIdOf({ name: "view", resource: "orders", key: "1" })).toBe("orders/1");
    expect(pageIdOf({ name: "edit", resource: "products", key: "12" })).toBe("products/12/edit");
    expect(pageIdOf({ name: "login" })).toBeNull();
    expect(pageIdOf({ name: "not-found" })).toBeNull();
  });

  it("builds URLs from page ids", () => {
    expect(pageHref("/admin", "")).toBe("/admin");
    expect(pageHref("/", "")).toBe("/");
    expect(pageHref("/admin", "products/a b/edit")).toBe("/admin/products/a%20b/edit");
    // A record key "." or ".." stays a segment instead of being resolved away by the browser.
    expect(pageHref("/admin", "tags/../edit")).toBe("/admin/tags/%2E%2E/edit");
    expect(pageHref("/admin", "tags/./edit")).toBe("/admin/tags/%2E/edit");
  });
});

describe("safeNext", () => {
  it.each([
    ["/admin/products?page=2#top", "/admin/products?page=2#top"],
    ["/admin", "/admin"],
    ["/admin/x/../products", "/admin/products"],
  ])("keeps %s", (next, kept) => {
    expect(safeNext(next, "/admin")).toBe(kept);
  });

  it.each([
    null,
    "",
    "https://evil.example/admin",
    "//evil.example/admin",
    "/\\evil.example",
    "admin/products",
    "/other",
    "/adminx/products",
    "/admin/../other",
    "/admin/login",
    "/admin/login?next=/admin",
    "javascript:alert(1)",
  ])("drops %s", (next) => {
    expect(safeNext(next, "/admin")).toBeNull();
  });

  it("a panel at the site root drops a next that normalises to //host", () => {
    expect(safeNext("/products?page=2", "/")).toBe("/products?page=2");
    expect(safeNext("/..//evil.example", "/")).toBeNull();
    expect(safeNext("/a/..//evil.example/x", "")).toBeNull();
  });

  it("loginHref carries only a safe next", () => {
    expect(loginHref("/admin", "/admin/products?page=2")).toBe("/admin/login?next=%2Fadmin%2Fproducts%3Fpage%3D2");
    expect(loginHref("/admin", "https://evil.example")).toBe("/admin/login");
  });
});

describe("isSafeSameOriginUrl", () => {
  it("takes only paths on this origin", () => {
    expect(isSafeSameOriginUrl("/admin/_files/products/1/image_path")).toBe(true);
    for (const url of ["//evil.test/a.png", "/\\evil.test/a.png", "https://evil.test/a.png", "javascript:alert(1)", "", undefined]) {
      expect(isSafeSameOriginUrl(url)).toBe(false);
    }
  });
});

describe("isSafeLinkUrl", () => {
  it("accepts safe relative URLs up to 2048 characters including paths with underscore", () => {
    expect(isSafeLinkUrl("/")).toBe(true);
    expect(isSafeLinkUrl("/admin/orders/1")).toBe(true);
    expect(isSafeLinkUrl("/admin/_files/products/1/image_path")).toBe(true);
    expect(isSafeLinkUrl("/exports/report.pdf?id=12#top")).toBe(true);
    expect(isSafeLinkUrl(`/${"a".repeat(MAX_SAFE_LINK_URL_LENGTH - 1)}`)).toBe(true);
  });

  it.each([
    ["javascript scheme", "javascript:alert(1)"],
    ["protocol-relative", "//evil.example/x"],
    ["double slash only", "//"],
    ["http external", "http://evil.example/x"],
    ["https external", "https://evil.example/x"],
    ["missing leading slash", "admin/orders/1"],
    ["empty string", ""],
    ["backslash after slash", "/\\evil.example"],
    ["backslash inside path", "/admin\\orders"],
    ["space in path", "/a b"],
    ["tab in path", "/a\tb"],
    ["newline in path", "/a\nb"],
    ["carriage return", "/a\rb"],
    ["NUL control char", "/a\x00b"],
    ["unit separator control char", "/a\x1fb"],
    ["DEL control char", "/a\x7fb"],
    ["C1 control char", "/a\u0085b"],
    ["non-breaking space", "/a\u00a0b"],
    ["longer than 2048 chars", `/${"a".repeat(MAX_SAFE_LINK_URL_LENGTH)}`],
    ["undefined", undefined],
    ["null", null],
    ["number", 123],
  ])("rejects %s", (_label, value) => {
    expect(isSafeLinkUrl(value)).toBe(false);
  });
});

describe("History API router", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/admin/products?page=2");
  });

  it("navigates with pushState and notifies subscribers; replace does not add history", () => {
    const router = createRouter();
    const seen = vi.fn();
    const stop = router.subscribe(seen);
    const length = window.history.length;
    router.navigate("/admin/products/create");
    expect(router.current()).toBe("/admin/products/create");
    expect(window.history.length).toBe(length + 1);
    router.navigate("/admin/products?q=banh", { replace: true });
    expect(router.current()).toBe("/admin/products?q=banh");
    expect(window.history.length).toBe(length + 1);
    expect(seen).toHaveBeenCalledTimes(2);
    stop();
    router.navigate("/admin");
    expect(seen).toHaveBeenCalledTimes(2);
  });

  it("goToLogin remembers the current page, and does nothing on the login page", () => {
    const router = createRouter();
    goToLogin(router, "/admin");
    expect(router.current()).toBe("/admin/login?next=%2Fadmin%2Fproducts%3Fpage%3D2");
    goToLogin(router, "/admin");
    expect(router.current()).toBe("/admin/login?next=%2Fadmin%2Fproducts%3Fpage%3D2");
  });
});
