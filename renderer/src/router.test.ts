import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRouter,
  goToLogin,
  isSafeExternalUrl,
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

describe("isSafeExternalUrl", () => {
  it("accepts complete addresses of other sites", () => {
    for (const url of ["https://example.com", "https://example.com:8443/a?b=@c#d", "http://example.com/a", "https://tiệm-bánh.vn/bài"]) {
      expect(isSafeExternalUrl(url), url).toBe(true);
    }
  });

  it.each([
    "",
    "/admin",
    "//example.com",
    "https://",
    "https:///a",
    "https://user@example.com",
    "https://user:pass@example.com",
    "https://example.com:99999",
    "https://example.com/a b",
    "https://example.com\\@evil.example",
    "https://example.com/a\nb",
    "javascript:alert(1)",
    "data:text/html,x",
    `https://example.com/${"a".repeat(MAX_SAFE_LINK_URL_LENGTH)}`,
    undefined,
    7,
  ])("rejects %s", (url) => {
    expect(isSafeExternalUrl(url)).toBe(false);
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

  it("supports browser Back and Forward when no blocker is active", async () => {
    const router = createRouter();
    const seen = vi.fn();
    const stop = router.subscribe(seen);
    try {
      router.navigate("/admin/orders");
      router.navigate("/admin/customers");
      expect(router.current()).toBe("/admin/customers");

      window.history.back();
      await vi.waitFor(() => expect(router.current()).toBe("/admin/orders"));

      window.history.forward();
      await vi.waitFor(() => expect(router.current()).toBe("/admin/customers"));
    } finally {
      stop();
    }
  });

  it("blocks navigate when a blocker returns true, coalesces multiple blockers, and proceeds on confirm", () => {
    const router = createRouter();
    const seen = vi.fn();
    const stopSub = router.subscribe(seen);
    let pendingConfirm: (() => void) | null = null;
    let pendingCancel: (() => void) | null = null;
    const onConfirm1 = vi.fn();
    const onConfirm2 = vi.fn();
    const shouldBlock2 = vi.fn(() => true);

    const stop1 = router.registerBlocker({
      shouldBlock: (_nextUrl, _kind, confirm, cancel) => {
        pendingConfirm = confirm;
        pendingCancel = cancel;
        return true;
      },
      onConfirmLeave: onConfirm1,
    });
    const stop2 = router.registerBlocker({
      shouldBlock: shouldBlock2,
      onConfirmLeave: onConfirm2,
    });

    try {
      router.navigate("/admin/orders");
      expect(router.current()).toBe("/admin/products?page=2");
      expect(seen).not.toHaveBeenCalled();
      // Second blocker was not invoked once the first blocked, preventing duplicate confirmation dialogs.
      expect(shouldBlock2).not.toHaveBeenCalled();

      pendingCancel!();
      expect(router.current()).toBe("/admin/products?page=2");

      router.navigate("/admin/orders");
      pendingConfirm!();
      expect(onConfirm1).toHaveBeenCalledTimes(1);
      expect(onConfirm2).toHaveBeenCalledTimes(1);
      expect(router.current()).toBe("/admin/orders");
      expect(seen).toHaveBeenCalledTimes(1);
    } finally {
      stop1();
      stop2();
      stopSub();
    }
  });

  it("restores history stack on rapid Back x2 -> Cancel, then pops to target on Confirm", async () => {
    window.history.replaceState(null, "", "/admin");
    const router = createRouter();
    const seen = vi.fn();
    const stopSub = router.subscribe(seen);

    router.navigate("/admin/products");
    router.navigate("/admin/products/create");
    expect(router.current()).toBe("/admin/products/create");
    seen.mockClear();

    let pendingConfirm: (() => void) | null = null;
    let pendingCancel: (() => void) | null = null;
    const onConfirmLeave = vi.fn();
    const stopBlocker = router.registerBlocker({
      shouldBlock: (_nextUrl, _kind, confirm, cancel) => {
        pendingConfirm = confirm;
        pendingCancel = cancel;
        return true;
      },
      onConfirmLeave,
    });

    try {
      // Simulate rapid Back twice in a row (Entry 2 -> Entry 1 -> Entry 0) before user answers the dialog.
      window.history.replaceState({ __tlIdx: 1 }, "", "/admin/products");
      window.dispatchEvent(new PopStateEvent("popstate", { state: { __tlIdx: 1 } }));
      window.history.replaceState({ __tlIdx: 0 }, "", "/admin");
      window.dispatchEvent(new PopStateEvent("popstate", { state: { __tlIdx: 0 } }));

      // Router kept active URL stable without unmounting subscribers.
      expect(router.current()).toBe("/admin/products/create");
      expect(seen).not.toHaveBeenCalled();
      expect(pendingCancel).toBeTruthy();

      // Simulate browser completing restoration back to __tlIdx: 2 and user clicking Cancel ("Stay").
      window.history.replaceState({ __tlIdx: 2 }, "", "/admin/products/create");
      window.dispatchEvent(new PopStateEvent("popstate", { state: { __tlIdx: 2 } }));
      pendingCancel!();
      expect(router.current()).toBe("/admin/products/create");
      expect(seen).not.toHaveBeenCalled();

      // Now user presses real JSDOM history.back() and confirms leaving.
      window.history.back();
      await vi.waitFor(() => expect(pendingConfirm).toBeTruthy());
      expect(router.current()).toBe("/admin/products/create");
      await vi.waitFor(() => expect(window.location.pathname).toBe("/admin/products/create"));

      pendingConfirm!();
      expect(onConfirmLeave).toHaveBeenCalledTimes(1);
      await vi.waitFor(() => expect(router.current()).toBe("/admin/products"));
      expect(seen).toHaveBeenCalledTimes(1);
    } finally {
      stopBlocker();
      stopSub();
    }
  });
});
