import { describe, expect, it, vi } from "vitest";
import { createApiClient, parseContentDispositionFilename } from "./client";
import { ApiError, parseRetryAfter } from "./errors";
import { createSessionGuard } from "./session-guard";
import { readXsrfToken } from "./xsrf";

interface Reply {
  status: number;
  body?: unknown;
  raw?: string;
  headers?: Record<string, string>;
}

const ME = { id: "1", name: "Minh Anh", email: "minhanh@example.com" };
const OTHER = { id: "2", name: "Lan", email: "lan@example.com" };
/** The `_me` check every write starts with: the session still belongs to the same user. */
const ME_OK: Reply = { status: 200, body: ME };
const UNAUTHENTICATED: Reply = { status: 401, body: { message: "Unauthenticated." } };
const CSRF: Reply = { status: 403, body: { message: "CSRF token mismatch." }, headers: { "X-CSRF-Error": "token-mismatch" } };
const PAGE = { schema: 1, panel: {}, navigation: [], page: { kind: "dashboard", title: "Tổng quan", can: {} } };

function setup(replies: Reply[], cookie = "theme=dark; XSRF-TOKEN=abc%3D%3D") {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const reply = replies.shift();
    if (!reply) throw new Error(`unexpected request ${String(url)}`);
    const payload = reply.raw !== undefined ? reply.raw : reply.body === undefined ? null : JSON.stringify(reply.body);
    return new Response(payload, {
      status: reply.status,
      headers: reply.headers,
    });
  });
  const reload = vi.fn();
  const toLogin = vi.fn();
  const api = createApiClient({
    base: "/admin/",
    guard: createSessionGuard({ reload, toLogin }),
    fetch: fetch as unknown as typeof globalThis.fetch,
    cookie: () => cookie,
  });
  const methods = () => calls.map((c) => `${c.init.method} ${c.url}`);
  return { api, calls, methods, reload, toLogin };
}

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error("expected an ApiError");
}

describe("request headers", () => {
  it("GET: Accept JSON, same-origin credentials, no XSRF header, no body", async () => {
    const { api, calls } = setup([{ status: 200, body: PAGE }]);
    await api.schema("products/12/edit");
    const { url, init } = calls[0]!;
    expect(url).toBe("/admin/_schema?page=products%2F12%2Fedit");
    expect(init.credentials).toBe("same-origin");
    expect(init.headers).toEqual({ Accept: "application/json" });
    expect(init.body).toBeUndefined();
  });

  it("writes copy the XSRF-TOKEN cookie (URL-decoded) into X-XSRF-TOKEN and send JSON", async () => {
    const { api, calls } = setup([ME_OK, { status: 201, body: { key: "9" } }]);
    await expect(api.create("products", { name: "Bánh mì", price: 15000 })).resolves.toEqual({ key: "9" });
    const { url, init } = calls[1]!;
    expect(url).toBe("/admin/_records/products");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-XSRF-TOKEN": "abc==",
    });
    expect(JSON.parse(String(init.body))).toEqual({ name: "Bánh mì", price: 15000 });
  });

  it("no cookie, no header", async () => {
    const { api, calls } = setup([ME_OK, { status: 204 }], "");
    await api.remove("products", "5");
    expect(calls[1]!.init.headers).toEqual({ Accept: "application/json" });
  });

  it("builds the _rows query from the list state; empty filters and blank search are left out", async () => {
    const { api, calls } = setup([{ status: 200, body: { data: [] } }]);
    await api.rows("products", {
      page: 2,
      per_page: 50,
      sort: "price",
      dir: "desc",
      q: "  banh kem ",
      filter: { visible: "true", category_id: "" },
    });
    const url = new URL(calls[0]!.url, "http://x.invalid");
    expect(url.pathname).toBe("/admin/_rows/products");
    expect([...url.searchParams]).toEqual([
      ["page", "2"],
      ["per_page", "50"],
      ["sort", "price"],
      ["dir", "desc"],
      ["q", "banh kem"],
      ["filter[visible]", "true"],
    ]);
  });

  it("includes trashed=with|only in _rows query when given", async () => {
    const { api, calls } = setup([
      { status: 200, body: { data: [] } },
      { status: 200, body: { data: [] } },
    ]);
    await api.rows("products", { trashed: "only" });
    await api.rows("products", { trashed: "with" });
    expect(new URL(calls[0]!.url, "http://x.invalid").searchParams.get("trashed")).toBe("only");
    expect(new URL(calls[1]!.url, "http://x.invalid").searchParams.get("trashed")).toBe("with");
  });

  it("builds _options query with q, record and action", async () => {
    const { api, calls } = setup([{ status: 200, body: { data: [] } }]);
    await api.options("orders", "assignee_id", { q: " lan ", record: "12", action: "assign-order" });
    const url = new URL(calls[0]!.url, "http://x.invalid");
    expect(url.pathname).toBe("/admin/_options/orders/assignee_id");
    expect([...url.searchParams]).toEqual([
      ["q", "lan"],
      ["record", "12"],
      ["action", "assign-order"],
    ]);
  });

  it("dependentOptions sends POST _options/{resource}/{field_path} with XSRF token and retries once on CSRF refresh", async () => {
    const controller = new AbortController();
    const { api, calls, methods } = setup([
      CSRF,
      { status: 200, body: ME },
      { status: 200, body: { data: [{ value: "20cm", label: "20 cm (tiêu chuẩn)" }] } },
    ]);
    const body = {
      record: "1",
      form: { name: "Bánh kem" },
      item: { show_if_group: "size" },
      item_index: [2] as [number],
      q: "20",
    };
    await expect(
      api.dependentOptions("products", "option_groups.show_if_value", body, controller.signal),
    ).resolves.toEqual({ data: [{ value: "20cm", label: "20 cm (tiêu chuẩn)" }] });
    expect(methods()).toEqual([
      "POST /admin/_options/products/option_groups.show_if_value",
      "GET /admin/_me",
      "POST /admin/_options/products/option_groups.show_if_value",
    ]);
    expect(calls[0]!.init.headers).toEqual({
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-XSRF-TOKEN": "abc==",
    });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual(body);
    expect(calls[0]!.init.signal).toBe(controller.signal);
  });

  it("globalSearch calls GET _search?q= with trimmed text and AbortSignal", async () => {
    const controller = new AbortController();
    const { api, calls } = setup([{ status: 200, body: { hits: [] } }]);
    await expect(api.globalSearch("  banh mi  ", controller.signal)).resolves.toEqual({ hits: [] });
    const url = new URL(calls[0]!.url, "http://x.invalid");
    expect(url.pathname).toBe("/admin/_search");
    expect([...url.searchParams]).toEqual([["q", "banh mi"]]);
    expect(calls[0]!.init.method).toBe("GET");
    expect(calls[0]!.init.signal).toBe(controller.signal);
  });

  it("runAction sends POST _action/{resource}/{action} with JSON body and XSRF token", async () => {
    const { api, calls } = setup([ME_OK, { status: 200, body: { notification: { status: "success", title: "OK" } } }]);
    await api.runAction("orders", "cancel-order", { key: "1", reason: "Khách huỷ", data: { restock: true } });
    const { url, init } = calls[1]!;
    expect(url).toBe("/admin/_action/orders/cancel-order");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-XSRF-TOKEN": "abc==",
    });
    expect(JSON.parse(String(init.body))).toEqual({ key: "1", reason: "Khách huỷ", data: { restock: true } });
  });

  it("encodes path segments of keys and slugs", async () => {
    const { api, calls } = setup([{ status: 200, body: { key: "a b", data: {}, can: {} } }]);
    await api.record("products", "a b");
    expect(calls[0]!.url).toBe("/admin/_records/products/a%20b");
  });

  it("encodes the dot segments . and .., which the browser would otherwise resolve away", async () => {
    const { api, calls } = setup([
      { status: 200, body: { key: "..", data: {}, can: {} } },
      { status: 200, body: { key: ".", data: {}, can: {} } },
    ]);
    await api.record("tags", "..");
    await api.record("tags", ".");
    expect(calls.map((c) => c.url)).toEqual(["/admin/_records/tags/%2E%2E", "/admin/_records/tags/%2E"]);
  });
});

describe("status codes", () => {
  it("401 goes to the login page", async () => {
    const { api, toLogin } = setup([{ status: 401, body: { message: "Unauthenticated." } }]);
    const error = await errorOf(api.schema(""));
    expect(error.kind).toBe("unauthenticated");
    expect(toLogin).toHaveBeenCalledTimes(1);
  });

  it("403 without X-CSRF-Error is forbidden and does not call _me", async () => {
    const { api, calls } = setup([{ status: 403, body: { message: "This action is unauthorized." } }]);
    expect((await errorOf(api.schema("products"))).kind).toBe("forbidden");
    expect(calls).toHaveLength(1);
  });

  it("404 is not-found", async () => {
    const { api } = setup([{ status: 404, body: { message: "Not Found" } }]);
    expect((await errorOf(api.record("products", "999"))).kind).toBe("not-found");
  });

  it("409 is conflict and preserves server conflict detail", async () => {
    const { api } = setup([ME_OK, { status: 409, body: { message: "Sản phẩm đang nằm trong 3 đơn hàng." } }]);
    const err = await errorOf(api.runAction("products", "force_delete", { key: "15" }));
    expect(err.kind).toBe("conflict");
    expect(err.status).toBe(409);
    expect(err.detail).toBe("Sản phẩm đang nằm trong 3 đơn hàng.");
  });

  it("422 keeps the field errors (dotted keys) and drops the overall English message", async () => {
    const { api } = setup([
      {
        status: 422,
        body: { message: "The name field is required. (and 1 more error)", errors: { name: ["Bắt buộc."], "address.city": ["Sai."] } },
      },
    ]);
    const error = await errorOf(api.update("products", "1", { name: "" }));
    expect(error.kind).toBe("validation");
    expect(error.fieldErrors).toEqual({ name: ["Bắt buộc."], "address.city": ["Sai."] });
    expect(error.message).not.toContain("required");
  });

  it("429 reads Retry-After", async () => {
    const { api } = setup([{ status: 429, body: { message: "Too Many Attempts." }, headers: { "Retry-After": "900" } }]);
    const error = await errorOf(api.login({ email: "a@b.vn", password: "x" }));
    expect(error.kind).toBe("throttled");
    expect(error.retryAfter).toBe(900);
  });

  it("5xx is a server error with its status", async () => {
    const { api } = setup([{ status: 503, body: { message: "Service Unavailable" } }]);
    const error = await errorOf(api.widget("tong-quan"));
    expect(error.kind).toBe("server");
    expect(error.status).toBe(503);
  });

  it("a failed fetch is a network error", async () => {
    const api = createApiClient({
      base: "/admin",
      guard: createSessionGuard({ reload: vi.fn(), toLogin: vi.fn() }),
      fetch: () => Promise.reject(new TypeError("Failed to fetch")),
      cookie: () => "",
    });
    expect((await errorOf(api.schema(""))).kind).toBe("network");
  });

  it("a body that is not JSON is bad-response", async () => {
    const api = createApiClient({
      base: "/admin",
      guard: createSessionGuard({ reload: vi.fn(), toLogin: vi.fn() }),
      fetch: async () => new Response("<html>", { status: 200 }),
      cookie: () => "",
    });
    expect((await errorOf(api.schema(""))).kind).toBe("bad-response");
  });

  it("_schema with another schema version is refused", async () => {
    const { api } = setup([{ status: 200, body: { ...PAGE, schema: 2 } }]);
    const error = await errorOf(api.schema(""));
    expect(error.kind).toBe("schema-version");
    expect(error.schemaVersion).toBe(2);
  });

  it("204 resolves without a body", async () => {
    const { api } = setup([{ status: 204 }]);
    await expect(api.login({ email: "a@b.vn", password: "x" })).resolves.toBeUndefined();
  });
});

describe("CSRF error (403 + X-CSRF-Error: token-mismatch)", () => {
  it("GET: refreshes with _me, then sends the GET once more", async () => {
    const { api, methods } = setup([CSRF, { status: 200, body: ME }, { status: 200, body: PAGE }]);
    await expect(api.schema("")).resolves.toMatchObject({ schema: 1 });
    expect(methods()).toEqual(["GET /admin/_schema?page=", "GET /admin/_me", "GET /admin/_schema?page="]);
  });

  it("GET: a second CSRF error is not retried again", async () => {
    const { api, methods } = setup([CSRF, { status: 200, body: ME }, CSRF]);
    expect((await errorOf(api.schema(""))).kind).toBe("forbidden");
    expect(methods()).toHaveLength(3);
  });

  const writes: Array<[string, (api: ReturnType<typeof setup>["api"]) => Promise<unknown>, string]> = [
    ["POST _records", (api) => api.create("products", { name: "A" }), "POST /admin/_records/products"],
    ["PATCH _records", (api) => api.update("products", "1", { name: "A" }), "PATCH /admin/_records/products/1"],
    ["DELETE _records", (api) => api.remove("products", "1"), "DELETE /admin/_records/products/1"],
    ["POST _action", (api) => api.bulkDelete("products", ["1", "2"]), "POST /admin/_action/products/bulk_delete"],
    ["POST _action custom", (api) => api.runAction("orders", "confirm-order", { key: "1" }), "POST /admin/_action/orders/confirm-order"],
    ["POST _import", (api) => api.importCsv("products", new File(["name\nBánh"], "p.csv", { type: "text/csv" })), "POST /admin/_import/products"],
    ["POST _uploads", (api) => api.uploadFile("products", "image_path", new File(["x"], "a.png", { type: "image/png" })), "POST /admin/_uploads/products/image_path"],
  ];

  it.each(writes)("%s: refreshes the session, never sends the write again", async (_name, run, first) => {
    const { api, methods, reload, toLogin } = setup([ME_OK, CSRF, { status: 200, body: ME }]);
    const error = await errorOf(run(api));
    expect(error.kind).toBe("session-refreshed");
    expect(methods()).toEqual(["GET /admin/_me", first, "GET /admin/_me"]);
    expect(reload).not.toHaveBeenCalled();
    expect(toLogin).not.toHaveBeenCalled();
  });

  it("_me 401 after a CSRF error: login page, nothing sent again", async () => {
    const { api, methods, toLogin } = setup([ME_OK, CSRF, UNAUTHENTICATED]);
    expect((await errorOf(api.create("products", { name: "A" }))).kind).toBe("unauthenticated");
    expect(toLogin).toHaveBeenCalledTimes(1);
    expect(methods()).toEqual(["GET /admin/_me", "POST /admin/_records/products", "GET /admin/_me"]);
  });

  it("_me 401 after a CSRF error on a GET: login page, the GET is not sent again", async () => {
    const { api, methods, toLogin } = setup([CSRF, { status: 401, body: { message: "Unauthenticated." } }]);
    expect((await errorOf(api.schema(""))).kind).toBe("unauthenticated");
    expect(toLogin).toHaveBeenCalledTimes(1);
    expect(methods()).toHaveLength(2);
  });

  it("_me with another user after a CSRF error: page reload, nothing sent again", async () => {
    const { api, methods, reload } = setup([
      { status: 200, body: ME },
      ME_OK,
      CSRF,
      { status: 200, body: OTHER },
    ]);
    await api.me();
    expect((await errorOf(api.update("products", "1", { name: "A" }))).kind).toBe("user-changed");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(methods()).toEqual([
      "GET /admin/_me",
      "GET /admin/_me",
      "PATCH /admin/_records/products/1",
      "GET /admin/_me",
    ]);
  });

  it("_me with another user after a CSRF error on a GET: reload, the GET is not sent again", async () => {
    const { api, methods, reload } = setup([{ status: 200, body: ME }, CSRF, { status: 200, body: OTHER }]);
    await api.me();
    expect((await errorOf(api.rows("products"))).kind).toBe("user-changed");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(methods()).toHaveLength(3);
  });

  it("login page: _me 401 is expected, the login is not sent again and no redirect happens", async () => {
    const { api, methods, toLogin } = setup([CSRF, { status: 401, body: { message: "Unauthenticated." } }]);
    expect((await errorOf(api.login({ email: "a@b.vn", password: "x" }))).kind).toBe("session-refreshed");
    expect(toLogin).not.toHaveBeenCalled();
    expect(methods()).toEqual(["POST /admin/_login", "GET /admin/_me"]);
  });
});

describe("user change outside CSRF", () => {
  it("_me with another id than the first one reloads the page", async () => {
    const { api, reload } = setup([
      { status: 200, body: ME },
      { status: 200, body: ME },
      { status: 200, body: OTHER },
    ]);
    await api.me();
    await api.me();
    expect(reload).not.toHaveBeenCalled();
    expect((await errorOf(api.me())).kind).toBe("user-changed");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("a write first checks _me: signed in as someone else meanwhile, the page reloads and nothing is written", async () => {
    const { api, methods, reload } = setup([{ status: 200, body: ME }, { status: 200, body: OTHER }]);
    await api.me();
    expect((await errorOf(api.update("products", "1", { name: "A" }))).kind).toBe("user-changed");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(methods()).toEqual(["GET /admin/_me", "GET /admin/_me"]);
  });

  it("a write after the session ended: login page, nothing written", async () => {
    const { api, methods, toLogin } = setup([UNAUTHENTICATED]);
    expect((await errorOf(api.remove("products", "1"))).kind).toBe("unauthenticated");
    expect(toLogin).toHaveBeenCalledTimes(1);
    expect(methods()).toEqual(["GET /admin/_me"]);
  });

  it("a held page (unsaved input) stays on a 401; after the release a 401 goes to the login page", async () => {
    const { api, toLogin } = setup([UNAUTHENTICATED, UNAUTHENTICATED]);
    const release = api.holdPage();
    expect((await errorOf(api.update("products", "1", { name: "A" }))).kind).toBe("unauthenticated");
    expect(toLogin).not.toHaveBeenCalled();
    release();
    release();
    expect((await errorOf(api.schema(""))).kind).toBe("unauthenticated");
    expect(toLogin).toHaveBeenCalledTimes(1);
  });

  it("after a 401 the next user who signs in is accepted without a reload", async () => {
    const { api, reload } = setup([{ status: 200, body: ME }, UNAUTHENTICATED, { status: 200, body: OTHER }]);
    await api.me();
    await errorOf(api.schema(""));
    await expect(api.me()).resolves.toEqual(OTHER);
    expect(reload).not.toHaveBeenCalled();
  });

  it("after sign-out the next user is accepted without a reload", async () => {
    const { api, reload } = setup([{ status: 200, body: ME }, { status: 204 }, { status: 200, body: OTHER }]);
    await api.me();
    await api.logout();
    await expect(api.me()).resolves.toEqual(OTHER);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("helpers", () => {
  it("readXsrfToken finds and URL-decodes the cookie", () => {
    expect(readXsrfToken("a=1; XSRF-TOKEN=eyJpdiI6%3D%3D; b=2")).toBe("eyJpdiI6==");
    expect(readXsrfToken("XSRF-TOKEN=%E0%A4%A")).toBe("%E0%A4%A");
    expect(readXsrfToken("XSRF-TOKENX=1; MY-XSRF-TOKEN=2")).toBeNull();
    expect(readXsrfToken("")).toBeNull();
  });

  it("parseRetryAfter reads seconds and HTTP dates", () => {
    const now = Date.parse("2026-12-14T08:00:00Z");
    expect(parseRetryAfter("120", now)).toBe(120);
    expect(parseRetryAfter("Mon, 14 Dec 2026 08:15:00 GMT", now)).toBe(900);
    expect(parseRetryAfter("soon", now)).toBeUndefined();
    expect(parseRetryAfter(null, now)).toBeUndefined();
  });

  it("parseContentDispositionFilename extracts quoted, bare, RFC 5987, and sanitized filenames", () => {
    expect(parseContentDispositionFilename('attachment; filename="don-hang.csv"')).toBe("don-hang.csv");
    expect(parseContentDispositionFilename("attachment; filename=san-pham.csv")).toBe("san-pham.csv");
    expect(
      parseContentDispositionFilename("attachment; filename=\"fallback.csv\"; filename*=UTF-8''%C4%91%C6%A1n-h%C3%A0ng.csv"),
    ).toBe("đơn-hàng.csv");
    expect(parseContentDispositionFilename('attachment; filename="../../evil/don.csv"')).toBe("don.csv");
    expect(parseContentDispositionFilename(null)).toBeUndefined();
  });
});

describe("CSV export and import", () => {
  it("exportCsv sends active filter/search/sort/trashed or ids[] and returns blob + filename", async () => {
    const csvBody = "\uFEFFMã đơn,Khách hàng\r\n10482,Lan Nguyễn\r\n";
    const { api, calls } = setup([
      {
        status: 200,
        raw: csvBody,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="don-hang.csv"',
        },
      },
      {
        status: 200,
        raw: csvBody,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": "attachment; filename=don-chon.csv",
        },
      },
    ]);

    const all = await api.exportCsv("orders", {
      q: "  lan ",
      filter: { status: "paid", empty: "" },
      sort: "placed_at",
      dir: "desc",
      trashed: "with",
    });
    expect(all.filename).toBe("don-hang.csv");
    expect([...new Uint8Array(await all.blob.arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(await all.blob.text()).toBe(csvBody.slice(1));
    const url1 = new URL(calls[0]!.url, "http://x.invalid");
    expect(url1.pathname).toBe("/admin/_export/orders");
    expect([...url1.searchParams]).toEqual([
      ["sort", "placed_at"],
      ["dir", "desc"],
      ["q", "lan"],
      ["filter[status]", "paid"],
      ["trashed", "with"],
    ]);

    const selected = await api.exportCsv("orders", { ids: ["101", "102"] });
    expect(selected.filename).toBe("don-chon.csv");
    const url2 = new URL(calls[1]!.url, "http://x.invalid");
    expect([...url2.searchParams]).toEqual([
      ["ids[]", "101"],
      ["ids[]", "102"],
    ]);
  });

  it("exportCsv maps 403 and 429 errors and retries once on CSRF mismatch", async () => {
    const { api, methods } = setup([
      CSRF,
      ME_OK,
      { status: 200, raw: "a,b\n1,2\n", headers: { "Content-Disposition": 'attachment; filename="ok.csv"' } },
      { status: 403, body: { message: "Forbidden" } },
      { status: 429, body: { message: "Too Many Requests" }, headers: { "Retry-After": "45" } },
    ]);

    const ok = await api.exportCsv("orders");
    expect(ok.filename).toBe("ok.csv");
    expect(methods()).toEqual(["GET /admin/_export/orders", "GET /admin/_me", "GET /admin/_export/orders"]);

    expect((await errorOf(api.exportCsv("orders"))).kind).toBe("forbidden");
    const throttled = await errorOf(api.exportCsv("orders"));
    expect(throttled.kind).toBe("throttled");
    expect(throttled.retryAfter).toBe(45);
  });

  it("importTemplateUrl and importTemplate target _import/{resource}/template", async () => {
    const { api, calls } = setup([
      {
        status: 200,
        raw: "\uFEFFTên sản phẩm,SKU\r\n",
        headers: { "Content-Disposition": 'attachment; filename="san-pham-mau.csv"' },
      },
    ]);
    expect(api.importTemplateUrl("products")).toBe("/admin/_import/products/template");
    const res = await api.importTemplate("products");
    expect(res.filename).toBe("san-pham-mau.csv");
    expect(calls[0]!.url).toBe("/admin/_import/products/template");
  });

  it("importCsv runs checkSession, sends FormData without Content-Type, keeps X-XSRF-TOKEN", async () => {
    const { api, calls, methods } = setup([
      ME_OK,
      { status: 200, body: { imported: 3, notification: { status: "success", title: "Đã nhập 3 sản phẩm" } } },
    ]);
    const file = new File(["name,sku\nBánh mì,BM-1\n"], "san-pham.csv", { type: "text/csv" });
    const result = await api.importCsv("products", file);

    expect(result.imported).toBe(3);
    expect(methods()).toEqual(["GET /admin/_me", "POST /admin/_import/products"]);
    const post = calls[1]!;
    expect(post.init.headers).toEqual({
      Accept: "application/json",
      "X-XSRF-TOKEN": "abc==",
    });
    expect(post.init.body).toBeInstanceOf(FormData);
    expect((post.init.body as FormData).get("file")).toBe(file);
  });

  it("importCsv preserves 413 payload-too-large, 422 ValidationError, and 422 CsvImportFailed", async () => {
    const file = new File(["name\nA\n"], "p.csv", { type: "text/csv" });
    const { api } = setup([
      ME_OK,
      { status: 413, body: { message: "Payload Too Large" } },
      ME_OK,
      { status: 422, body: { message: "Invalid", errors: { file: ["Tệp CSV trống."] } } },
      ME_OK,
      {
        status: 422,
        body: {
          message: "Có 2 dòng không hợp lệ.",
          row_errors: [{ line: 3, errors: { sku: ["Mã sản phẩm đã tồn tại."] } }],
          total_errors: 52,
        },
      },
    ]);

    expect((await errorOf(api.importCsv("products", file))).kind).toBe("payload-too-large");

    const fileErr = await errorOf(api.importCsv("products", file));
    expect(fileErr.kind).toBe("validation");
    expect(fileErr.fieldErrors).toEqual({ file: ["Tệp CSV trống."] });
    expect(fileErr.rowErrors).toEqual([]);

    const rowErr = await errorOf(api.importCsv("products", file));
    expect(rowErr.kind).toBe("validation");
    expect(rowErr.rowErrors).toEqual([{ line: 3, errors: { sku: ["Mã sản phẩm đã tồn tại."] } }]);
    expect(rowErr.totalErrors).toBe(52);
  });

  it("uploadFile runs checkSession, sends FormData to _uploads/{resource}/{field}, encodes ?record= on edit, and maps 413/415 details", async () => {
    const file = new File(["png"], "cake.png", { type: "image/png" });
    const staged = {
      value: "upload:0123456789abcdef0123456789abcdef",
      url: "/admin/_uploads/0123456789abcdef0123456789abcdef",
      name: "cake.png",
      mime: "image/png",
      size: 3,
    };
    const { api, calls, methods } = setup([
      ME_OK,
      { status: 200, body: staged },
      ME_OK,
      { status: 200, body: staged },
      ME_OK,
      { status: 413, body: { message: "Tệp vượt quá 2 MB." } },
      ME_OK,
      { status: 415, body: { message: "Định dạng tệp không được phép." } },
    ]);

    await expect(api.uploadFile("products", "image_path", file)).resolves.toEqual(staged);
    expect(methods().slice(0, 2)).toEqual(["GET /admin/_me", "POST /admin/_uploads/products/image_path"]);
    const post = calls[1]!;
    expect(post.init.headers).toEqual({
      Accept: "application/json",
      "X-XSRF-TOKEN": "abc==",
    });
    expect(post.init.body).toBeInstanceOf(FormData);
    expect((post.init.body as FormData).get("file")).toBe(file);

    await expect(api.uploadFile("products", "image_path", file, { record: "a b" })).resolves.toEqual(staged);
    expect(calls[3]!.url).toBe("/admin/_uploads/products/image_path?record=a%20b");

    const tooLarge = await errorOf(api.uploadFile("products", "image_path", file));
    expect(tooLarge.kind).toBe("payload-too-large");
    expect(tooLarge.detail).toBe("Tệp vượt quá 2 MB.");

    const unsupported = await errorOf(api.uploadFile("products", "image_path", file));
    expect(unsupported.kind).toBe("unsupported-media-type");
    expect(unsupported.detail).toBe("Định dạng tệp không được phép.");
  });
});

describe("notifications", () => {
  it("listNotifications sends unread_only=false or unread_only=true", async () => {
    const { api, calls } = setup([
      { status: 200, body: { unread_count: 2, items: [] } },
      { status: 200, body: { unread_count: 1, items: [] } },
    ]);

    await expect(api.listNotifications(false)).resolves.toEqual({ unread_count: 2, items: [] });
    await expect(api.listNotifications(true)).resolves.toEqual({ unread_count: 1, items: [] });

    expect(calls[0]!.url).toBe("/admin/_notifications?unread_only=false");
    expect(calls[0]!.init.method).toBe("GET");
    expect(calls[1]!.url).toBe("/admin/_notifications?unread_only=true");
    expect(calls[1]!.init.method).toBe("GET");
  });

  it("markNotificationRead and markAllNotificationsRead check _me, attach XSRF and send empty JSON object", async () => {
    const { api, calls, methods } = setup([
      ME_OK,
      { status: 200, body: { unread_count: 1 } },
      ME_OK,
      { status: 200, body: { unread_count: 0 } },
    ]);

    await expect(api.markNotificationRead("notif/1")).resolves.toEqual({ unread_count: 1 });
    await expect(api.markAllNotificationsRead()).resolves.toEqual({ unread_count: 0 });

    expect(methods()).toEqual([
      "GET /admin/_me",
      "POST /admin/_notifications/notif%2F1/read",
      "GET /admin/_me",
      "POST /admin/_notifications/read-all",
    ]);
    for (const idx of [1, 3]) {
      expect(calls[idx]!.init.headers).toEqual({
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-XSRF-TOKEN": "abc==",
      });
      expect(calls[idx]!.init.body).toBe("{}");
    }
  });

  it("markAllNotificationsRead refreshes _me on CSRF mismatch and does not resend", async () => {
    const { api, methods } = setup([ME_OK, CSRF, ME_OK]);
    const err = await errorOf(api.markAllNotificationsRead());
    expect(err.kind).toBe("session-refreshed");
    expect(methods()).toEqual([
      "GET /admin/_me",
      "POST /admin/_notifications/read-all",
      "GET /admin/_me",
    ]);
  });
});

describe("working-context picker endpoints", () => {
  it("contextChoices calls GET on the root-relative endpoint without prepending base and without logging out on 401", async () => {
    const controller = new AbortController();
    const payload = {
      value: null,
      all_label: "Tất cả cửa hàng",
      options: [{ value: "quan-1", label: "Cửa hàng Quận 1" }],
    };
    const { api, calls, toLogin } = setup([
      { status: 200, body: payload },
      UNAUTHENTICATED,
    ]);

    await expect(api.contextChoices("/shop/working-store", controller.signal)).resolves.toEqual(payload);
    expect(calls[0]!.url).toBe("/shop/working-store");
    expect(calls[0]!.init.method).toBe("GET");
    expect(calls[0]!.init.headers).toEqual({ Accept: "application/json" });
    expect(calls[0]!.init.signal).toBe(controller.signal);

    expect((await errorOf(api.contextChoices("/shop/working-store"))).kind).toBe("unauthenticated");
    expect(toLogin).not.toHaveBeenCalled();
  });

  it("setContextChoice checks _me, sends PUT with X-XSRF-TOKEN and JSON body, and maps 422 to validation", async () => {
    const { api, calls, methods } = setup([
      ME_OK,
      { status: 204 },
      ME_OK,
      { status: 204 },
      ME_OK,
      { status: 422, body: { message: "Cửa hàng làm việc không hợp lệ." } },
    ]);

    await expect(api.setContextChoice("/shop/working-store", "quan-1")).resolves.toBeUndefined();
    await expect(api.setContextChoice("/shop/working-store", null)).resolves.toBeUndefined();
    expect((await errorOf(api.setContextChoice("/shop/working-store", "sai"))).kind).toBe("validation");

    expect(methods()).toEqual([
      "GET /admin/_me",
      "PUT /shop/working-store",
      "GET /admin/_me",
      "PUT /shop/working-store",
      "GET /admin/_me",
      "PUT /shop/working-store",
    ]);
    expect(calls[1]!.init.headers).toEqual({
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-XSRF-TOKEN": "abc==",
    });
    expect(calls[1]!.init.body).toBe('{"value":"quan-1"}');
    expect(calls[3]!.init.body).toBe('{"value":null}');
  });

  it("rejects off-origin or malformed endpoints before calling fetch", async () => {
    const { api, calls } = setup([]);
    expect((await errorOf(api.contextChoices("https://evil.test/ctx"))).kind).toBe("bad-response");
    expect((await errorOf(api.setContextChoice("//evil.test/ctx", "a"))).kind).toBe("bad-response");
    expect(calls).toHaveLength(0);
  });
});
