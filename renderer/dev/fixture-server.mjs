#!/usr/bin/env node
// Fixture server: answers like a Tinoleaf server (schema/v1/http-contract.md) from schema/v1/fixtures, so the
// renderer runs without the Rust side. Node standard library only.
//   node dev/fixture-server.mjs [--port 47601] [--dist dist]
// Serves the HTML shell (data-boot), the built bundle under /vendor/tinoleaf/, and the JSON endpoints, with
// the same security headers and CSP as a real server (§7). Sign in with any email and the password "password";
// the email 2fa@example.com then asks for the code 123456 (or a recovery code of recovery-codes-response.json).
// The profile page is at /admin/profile. `--staff` draws the staff frame (boot.staff, me.staff).
// State (session, product rows) lives in memory and resets on restart. Not for production.
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const fixturesDir = resolve(here, "../../schema/v1/fixtures");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

export const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; " +
  "font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";

const MIME = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
};

export function loadFixtures(dir = fixturesDir) {
  const out = {};
  for (const name of readdirSync(dir)) {
    if (name.endsWith(".json")) out[name.slice(0, -5)] = JSON.parse(readFileSync(join(dir, name), "utf8"));
  }
  return out;
}

const fold = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();

const escapeAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function parseCookies(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0) out[part.slice(0, eq).trim()] = decodeURIComponent(part.slice(eq + 1).trim());
  }
  return out;
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

/** The pages of the tab cluster of page.tabs.json: its root, the fixture itself, and the second tab. */
function tabClusterPages(tabs) {
  const { table, ...frame } = tabs;
  const staff = { slug: "staff", label: "Nhân viên", singular_label: "nhân viên" };
  return {
    [tabs.cluster.slug]: {
      ...frame,
      page: { kind: "cluster", title: tabs.cluster.label, can: { create: false, update: false, delete: false } },
    },
    [tabs.page.resource.slug]: tabs,
    staff: { ...frame, table, page: { ...tabs.page, title: staff.label, resource: staff } },
  };
}

const TAB_CLUSTER_ROWS = {
  categories: [
    { _key: "1", name: "Bánh kem", slug: "banh-kem" },
    { _key: "2", name: "Bánh mì", slug: "banh-mi" },
    { _key: "3", name: "Đồ uống", slug: "do-uong" },
  ],
  staff: [
    { _key: "1", name: "Trần Thu Hà", slug: "tran-thu-ha" },
    { _key: "2", name: "Lê Quốc Bảo", slug: "le-quoc-bao" },
  ],
};

/** Creates the request handler. `dist` is the built renderer (vite build) served under /vendor/tinoleaf/. */
export function createFixtureHandler({ dist, fixtures = loadFixtures(), staff = false } = {}) {
  const shopBoot = fixtures["boot.shop"];
  // Every panel of the fixture server has a profile; --staff takes the staff frame of boot.staff.
  const panelExtras = staff
    ? { area: "staff", environment_label: fixtures["boot.staff"].panel.environment_label, has_profile: true }
    : { has_profile: true };
  const boot = { ...shopBoot, panel: { ...shopBoot.panel, ...panelExtras } };
  const me = staff ? fixtures["me.staff"] : fixtures["me.admin"];
  const base = boot.panel.path;
  const sessions = new Set();
  // Sign-ins waiting for their code (two-step sign-in), and whether two-step sign-in is on.
  const pendingTwoFactor = new Set();
  let twoFactorOn = false;
  let products = [
    ...structuredClone(fixtures["rows.shop-products"].data),
    ...structuredClone(fixtures["rows.shop-products-trashed"].data),
  ];
  let orders = structuredClone(fixtures["rows.shop-orders"].data);
  let customerOrders = [
    {
      _key: "10482",
      _can: { view: true, update: true, delete: true },
      code: "DH-10482",
      total: 450000,
      status: "paid",
      placed_at: "2026-12-14T02:30:00Z",
    },
    {
      _key: "10485",
      _can: { view: true, update: true, delete: true },
      code: "DH-10485",
      total: 285000,
      status: "new",
      placed_at: "2026-12-15T03:15:00Z",
    },
    {
      _key: "10471",
      _can: { view: true, update: true, delete: true },
      code: "DH-10471",
      total: 620000,
      status: "paid",
      placed_at: "2026-12-11T09:45:00Z",
    },
    {
      _key: "10459",
      _can: { view: true, update: true, delete: true },
      code: "DH-10459",
      total: 190000,
      status: "cancel",
      placed_at: "2026-12-08T07:10:00Z",
    },
  ];
  const allTags = [
    { _key: "1", _can: { view: true, update: false, delete: false }, name: "Bán chạy", slug: "ban-chay" },
    { _key: "2", _can: { view: true, update: false, delete: false }, name: "Ít ngọt", slug: "it-ngot" },
    { _key: "3", _can: { view: true, update: false, delete: false }, name: "Sinh nhật", slug: "sinh-nhat" },
    { _key: "4", _can: { view: true, update: false, delete: false }, name: "Theo mùa", slug: "theo-mua" },
    { _key: "5", _can: { view: true, update: false, delete: false }, name: "Ăn chay", slug: "an-chay" },
    { _key: "6", _can: { view: true, update: false, delete: false }, name: "Giao nhanh", slug: "giao-nhanh" },
  ];
  let productAttachedTagIds = ["1", "2", "3"];
  let nextKey = 100;

  const ordersListPage = structuredClone(fixtures["page.shop-orders-actions"]);
  if (fixtures["page.shop-orders-csv"]?.table?.csv_export && ordersListPage.table) {
    ordersListPage.table.csv_export = structuredClone(fixtures["page.shop-orders-csv"].table.csv_export);
  }
  const productsListPage = structuredClone(fixtures["page.shop-products-trashed"]);
  if (fixtures["page.shop-products-csv"]?.table?.csv_export && productsListPage.table) {
    productsListPage.table.csv_export = structuredClone(fixtures["page.shop-products-csv"].table.csv_export);
  }
  if (fixtures["page.shop-products-csv"]?.table?.csv_import && productsListPage.table) {
    productsListPage.table.csv_import = structuredClone(fixtures["page.shop-products-csv"].table.csv_import);
  }
  const statusCol = ordersListPage.table?.columns?.find((c) => c.type === "badge" && c.name === "status");
  if (statusCol && Array.isArray(statusCol.options)) {
    const existing = new Set(statusCol.options.map((o) => o.value));
    if (!existing.has("paid")) statusCol.options.push({ value: "paid", label: "Đã thanh toán", color: "success" });
    if (!existing.has("done")) statusCol.options.push({ value: "done", label: "Hoàn tất", color: "success" });
  }

  const globalSearchConfig = fixtures["page.shop-dashboard-search"]?.global_search;
  const withGlobalSearch = (page) =>
    page && globalSearchConfig && !page.global_search ? { ...page, global_search: globalSearchConfig } : page;
  const dashboardPage = withGlobalSearch(fixtures["page.shop-dashboard-chart"] ?? fixtures["page.shop-dashboard"]);
  const pages = {
    "": dashboardPage,
    products: withGlobalSearch(productsListPage),
    "products/create": withGlobalSearch(fixtures["page.shop-products-create"]),
    orders: withGlobalSearch(ordersListPage),
    // schema/v1 1.21: a full-frame page with a host application component, and a cluster drawn as tabs.
    "shift-ops": withGlobalSearch(fixtures["page.app"]),
    ...tabClusterPages(fixtures["page.tabs"]),
  };
  const widgetData = {};
  const chartWidgets = new Map();
  for (const widget of dashboardPage.widgets ?? []) {
    if (widget.type === "stats") widgetData[widget.id] = fixtures["stats-data.shop"];
    else if (widget.type === "table") widgetData[widget.id] = fixtures["table-widget-data.shop-orders"];
    else if (widget.type === "chart") chartWidgets.set(widget.id, widget);
  }

  function chartFixtureForRange(range) {
    const baseChart = fixtures["widget-data.chart-revenue"];
    if (!range || range === "14d") return baseChart;
    if (range === "7d") {
      const labels = baseChart.labels.slice(-7);
      const values = baseChart.series[0].values.slice(-7);
      const sum = values.reduce((a, b) => a + b, 0);
      return {
        ...baseChart,
        labels,
        series: [{ ...baseChart.series[0], values }],
        summary: `${sum.toLocaleString("vi-VN")} đ`,
        delta: "+9,4%",
      };
    }
    if (range === "30d") {
      const labels = [];
      const values = [];
      const src = baseChart.series[0].values;
      for (let i = 0; i < 30; i++) {
        const day = i + 1;
        labels.push(`${String(day).padStart(2, "0")}/11`);
        values.push(src[i % src.length]);
      }
      const sum = values.reduce((a, b) => a + b, 0);
      return {
        ...baseChart,
        labels,
        series: [{ ...baseChart.series[0], values }],
        summary: `${sum.toLocaleString("vi-VN")} đ`,
        delta: "+18,6%",
      };
    }
    return null;
  }

  function securityHeaders(res) {
    res.setHeader("Content-Security-Policy", CSP);
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
  }

  function send(res, status, body, headers = {}) {
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    if (body === undefined) {
      res.writeHead(status).end();
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    // A page answers with the same panel info as the boot.
    const out = body && body.schema === 1 && body.panel ? { ...body, panel: { ...body.panel, ...panelExtras } } : body;
    res.writeHead(status).end(JSON.stringify(out));
  }

  const error = (res, status, message, headers) => send(res, status, { message }, headers);

  function serveAsset(res, rel) {
    if (!dist) return error(res, 404, "Not Found");
    const root = resolve(dist);
    const file = normalize(join(root, rel));
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return error(res, 404, "Not Found");
    res.setHeader("Content-Type", MIME[extname(file)] ?? "application/octet-stream");
    res.writeHead(200).end(readFileSync(file));
  }

  function shell(res) {
    const html =
      `<!DOCTYPE html>\n<html lang="${boot.panel.locale}">\n<head>\n<meta charset="utf-8">\n` +
      `<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escapeAttr(boot.panel.brand.name)}</title>\n` +
      `<link rel="stylesheet" href="/vendor/tinoleaf/tinoleaf.css?id=fixture">\n` +
      `<script type="module" src="/vendor/tinoleaf/tinoleaf.js?id=fixture"></script>\n</head>\n` +
      `<body><div id="tinoleaf" data-boot="${escapeAttr(JSON.stringify(boot))}"></div></body>\n</html>\n`;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.writeHead(200).end(html);
  }

  function listRows(url) {
    const trashed = url.searchParams.get("trashed") ?? "without";
    let rows = products.filter((r) => {
      const isTrashed = Boolean(r._can?.trashed);
      if (trashed === "only") return isTrashed;
      if (trashed === "with") return true;
      return !isTrashed;
    });
    const q = fold(url.searchParams.get("q")?.trim());
    if (q) rows = rows.filter((r) => fold(r.name).includes(q) || fold(r.sku).includes(q));
    const visible = url.searchParams.get("filter[visible]");
    if (visible === "true" || visible === "false") rows = rows.filter((r) => String(r.visible) === visible);
    const sort = url.searchParams.get("sort") ?? "name";
    const dir = url.searchParams.get("dir") === "desc" ? -1 : 1;
    rows.sort((a, b) => (a[sort] > b[sort] ? dir : a[sort] < b[sort] ? -dir : 0));
    const perPage = [10, 25, 50, 100].includes(Number(url.searchParams.get("per_page")))
      ? Number(url.searchParams.get("per_page"))
      : 25;
    const lastPage = Math.max(1, Math.ceil(rows.length / perPage));
    const page = Math.min(Math.max(1, Number(url.searchParams.get("page")) || 1), lastPage);
    const data = rows.slice((page - 1) * perPage, page * perPage);
    const from = data.length ? (page - 1) * perPage + 1 : null;
    return {
      current_page: page,
      data,
      from,
      to: from === null ? null : from + data.length - 1,
      last_page: lastPage,
      per_page: perPage,
      total: rows.length,
    };
  }

  function listOrderRows(url) {
    const q = fold(url.searchParams.get("q")?.trim());
    let rows = q ? orders.filter((r) => fold(r.code).includes(q) || fold(r["customer.name"]).includes(q)) : orders.slice();
    const sort = url.searchParams.get("sort") ?? "code";
    const dir = url.searchParams.get("dir") === "asc" ? 1 : -1;
    rows.sort((a, b) => (a[sort] > b[sort] ? dir : a[sort] < b[sort] ? -dir : 0));
    const perPage = [10, 25, 50, 100].includes(Number(url.searchParams.get("per_page")))
      ? Number(url.searchParams.get("per_page"))
      : 25;
    const lastPage = Math.max(1, Math.ceil(rows.length / perPage));
    const page = Math.min(Math.max(1, Number(url.searchParams.get("page")) || 1), lastPage);
    const data = rows.slice((page - 1) * perPage, page * perPage);
    const from = data.length ? (page - 1) * perPage + 1 : null;
    return {
      current_page: page,
      data,
      from,
      to: from === null ? null : from + data.length - 1,
      last_page: lastPage,
      per_page: perPage,
      total: rows.length,
    };
  }

  function paginateRows(rows, url, defaultSort = "code", defaultDir = "desc") {
    const sort = url.searchParams.get("sort") ?? defaultSort;
    const dir = (url.searchParams.get("dir") ?? defaultDir) === "asc" ? 1 : -1;
    const sorted = rows.slice().sort((a, b) => (a[sort] > b[sort] ? dir : a[sort] < b[sort] ? -dir : 0));
    const perPage = [10, 25, 50, 100].includes(Number(url.searchParams.get("per_page")))
      ? Number(url.searchParams.get("per_page"))
      : 10;
    const lastPage = Math.max(1, Math.ceil(sorted.length / perPage));
    const page = Math.min(Math.max(1, Number(url.searchParams.get("page")) || 1), lastPage);
    const data = sorted.slice((page - 1) * perPage, page * perPage);
    const from = data.length ? (page - 1) * perPage + 1 : null;
    return {
      current_page: page,
      data,
      from,
      to: from === null ? null : from + data.length - 1,
      last_page: lastPage,
      per_page: perPage,
      total: sorted.length,
    };
  }

  function orderEditPage(order) {
    const basePage = fixtures["page.shop-orders-actions"];
    const customActions = (basePage.table?.actions ?? []).filter(
      (a) => a.type === "custom" && order._can?.actions?.[a.name] === true,
    );
    return {
      schema: basePage.schema,
      panel: basePage.panel,
      navigation: basePage.navigation,
      page: {
        kind: "edit",
        title: `Đơn #${order.code}`,
        resource: basePage.page.resource,
        record_key: order._key,
        can: { create: false, update: true, delete: false },
      },
      actions: customActions,
      form: {
        columns: 2,
        sections: [
          {
            title: "Thông tin đơn hàng",
            fields: [
              { type: "text", name: "code", label: "Mã đơn", mono: true, disabled: true },
              { type: "text", name: "customer_name", label: "Khách hàng", disabled: true },
              {
                type: "select",
                name: "status",
                label: "Trạng thái",
                required: true,
                options: [
                  { value: "new", label: "Chờ xử lý" },
                  { value: "ship", label: "Đang giao" },
                  { value: "paid", label: "Đã thanh toán" },
                  { value: "done", label: "Hoàn tất" },
                  { value: "cancel", label: "Đã huỷ" },
                ],
              },
              { type: "money", name: "total", label: "Tổng tiền", currency: "VND", disabled: true },
            ],
          },
        ],
      },
    };
  }

  async function api(req, res, url, rest) {
    const method = req.method ?? "GET";
    const cookies = parseCookies(req.headers.cookie);
    const signedIn = sessions.has(cookies.tinoleaf_fixture_session);

    // Like the framework: renew XSRF-TOKEN on every response; writes need the header unless same-origin.
    const token = cookies["XSRF-TOKEN"] ?? randomBytes(16).toString("hex");
    res.setHeader("Set-Cookie", [`XSRF-TOKEN=${encodeURIComponent(token)}; Path=/; SameSite=Lax`]);
    if (method !== "GET" && req.headers["sec-fetch-site"] !== "same-origin" && req.headers["x-xsrf-token"] !== token) {
      return error(res, 403, "CSRF token mismatch.", { "X-CSRF-Error": "token-mismatch" });
    }

    const startSession = () => {
      const id = randomBytes(16).toString("hex");
      sessions.add(id);
      res.setHeader("Set-Cookie", [
        `XSRF-TOKEN=${encodeURIComponent(randomBytes(16).toString("hex"))}; Path=/; SameSite=Lax`,
        `tinoleaf_fixture_session=${id}; Path=/; HttpOnly; SameSite=Lax`,
      ]);
    };
    if (rest === "_login/2fa" && method === "POST") {
      const body = await readBody(req);
      const waiting = cookies.tinoleaf_fixture_pending;
      if (!waiting || !pendingTwoFactor.has(waiting)) {
        return send(res, 422, { message: "Validation failed.", errors: { code: ["Phiên đăng nhập đã hết hạn. Đăng nhập lại bằng email và mật khẩu."] } });
      }
      const typed = String(body?.code ?? "").trim().toUpperCase();
      if (typed !== "123456" && !fixtures["recovery-codes-response"].recovery_codes.includes(typed)) {
        return send(res, 422, { message: "Validation failed.", errors: { code: ["Mã xác thực không đúng hoặc đã được dùng."] } });
      }
      pendingTwoFactor.delete(waiting);
      startSession();
      return send(res, 204);
    }
    if (rest === "_login" && method === "POST") {
      const body = await readBody(req);
      if (!body || body.password !== "password") return send(res, 422, fixtures["validation-error.login"]);
      if (body.email === "2fa@example.com" || twoFactorOn) {
        const waiting = randomBytes(16).toString("hex");
        pendingTwoFactor.add(waiting);
        res.setHeader("Set-Cookie", [`tinoleaf_fixture_pending=${waiting}; Path=/; HttpOnly; SameSite=Lax`]);
        return send(res, 200, fixtures["login-challenge-response.2fa"]);
      }
      const id = randomBytes(16).toString("hex");
      sessions.add(id);
      res.setHeader("Set-Cookie", [
        `XSRF-TOKEN=${encodeURIComponent(randomBytes(16).toString("hex"))}; Path=/; SameSite=Lax`,
        `tinoleaf_fixture_session=${id}; Path=/; HttpOnly; SameSite=Lax`,
      ]);
      return send(res, 204);
    }
    if (rest === "_logout" && method === "POST") {
      sessions.delete(cookies.tinoleaf_fixture_session);
      res.setHeader("Set-Cookie", ["tinoleaf_fixture_session=; Path=/; Max-Age=0"]);
      return send(res, 204);
    }
    if (!signedIn) return send(res, 401, fixtures["error.unauthenticated"]);

    const parts = rest.split("/").map(decodeURIComponent);
    const [endpoint, resource, third, fourth] = parts;

    if (endpoint === "_me" && method === "GET") return send(res, 200, me);
    if (endpoint === "_profile") {
      const body = method === "GET" ? null : await readBody(req);
      const wrongPassword = () =>
        send(res, 422, { message: "Validation failed.", errors: { current_password: ["Mật khẩu hiện tại không đúng."] } });
      const path = parts.slice(1).join("/");
      if (path === "sessions" && method === "GET") return send(res, 200, fixtures["sessions-response"]);
      if (path === "2fa/confirm" && method === "POST") {
        if (String(body?.code ?? "") !== "123456") {
          return send(res, 422, { message: "Validation failed.", errors: { code: ["Mã xác thực không đúng hoặc đã được dùng."] } });
        }
        twoFactorOn = true;
        return send(res, 200, fixtures["recovery-codes-response"]);
      }
      if (body?.current_password !== "password") return wrongPassword();
      if (path === "password" && method === "POST") {
        if (String(body.password ?? "").length < 12) {
          return send(res, 422, { message: "Validation failed.", errors: { password: ["Mật khẩu mới cần ít nhất 12 ký tự."] } });
        }
        if (body.password !== body.password_confirmation) {
          return send(res, 422, { message: "Validation failed.", errors: { password_confirmation: ["Mật khẩu nhập lại không khớp."] } });
        }
        return send(res, 204);
      }
      if (path === "2fa/setup" && method === "POST") return send(res, 200, fixtures["two-factor-setup-response"]);
      if (path === "2fa/recovery-codes" && method === "POST") return send(res, 200, fixtures["recovery-codes-response"]);
      if (path === "2fa" && method === "DELETE") {
        twoFactorOn = false;
        return send(res, 204);
      }
      if (path === "sessions/revoke-others" && method === "POST") return send(res, 204);
      return error(res, 404, "Not Found");
    }
    if (endpoint === "_search" && method === "GET") {
      const raw = (url.searchParams.get("q") ?? "").trim();
      if ([...raw].length > 100) {
        return send(res, 422, { message: "Validation failed.", errors: { q: ["Từ khoá tìm kiếm tối đa 100 ký tự."] } });
      }
      if (!raw) return send(res, 200, { hits: [] });
      const folded = fold(raw);
      const sourceHits = fixtures["global-search.shop"]?.hits ?? [];
      const hits = sourceHits.filter(
        (h) => fold(h.title).includes(folded) || fold(h.subtitle).includes(folded) || fold(h.resource_label).includes(folded),
      );
      return send(res, 200, { hits });
    }
    if (endpoint === "_schema" && method === "GET") {
      const page = url.searchParams.get("page") ?? "";
      if (page === "products/tags/edit" && fixtures["page.shop-product-tags"]) {
        return send(res, 200, structuredClone(fixtures["page.shop-product-tags"]));
      }
      const edit = /^products\/([^/]+)\/edit$/.exec(page);
      if (edit) {
        const row = products.find((r) => r._key === edit[1]);
        if (!row) return error(res, 404, "Not Found");
        const doc = structuredClone(fixtures["page.shop-products-edit"]);
        doc.page.record_key = edit[1];
        doc.page.title = String(row.name ?? edit[1]);
        if (row._can?.trashed) {
          doc.page.trashed = true;
          doc.page.can = { create: false, update: false, delete: false };
        }
        return send(res, 200, doc);
      }
      const orderView = /^orders\/([^/]+)$/.exec(page);
      if (orderView && orderView[1] !== "create") {
        const orderRow = fixtures["rows.shop-orders"].data.find((r) => r._key === orderView[1]);
        if (!orderRow) return error(res, 404, "Not Found");
        const doc = structuredClone(fixtures["page.shop-order-view"]);
        doc.page.record_key = orderView[1];
        doc.page.title = String(orderRow.code ?? orderView[1]);
        return send(res, 200, doc);
      }
      const editOrder = /^orders\/([^/]+)\/edit$/.exec(page);
      if (editOrder) {
        const order = orders.find((r) => r._key === editOrder[1]);
        if (!order) return error(res, 404, "Not Found");
        return send(res, 200, orderEditPage(order));
      }
      if (page === "customers/1/edit" && fixtures["page.shop-customer-relations"]) {
        return send(res, 200, structuredClone(fixtures["page.shop-customer-relations"]));
      }
      if (page === "customers/2/edit" && fixtures["page.shop-customer-relations"] && fixtures["page.shop-product-tags"]) {
        const doc = structuredClone(fixtures["page.shop-customer-relations"]);
        doc.page.record_key = "2";
        doc.page.title = "Trần Minh Khoa";
        const tagsRel = structuredClone(fixtures["page.shop-product-tags"].relations[0]);
        tagsRel.title = "Nhãn phân nhóm";
        doc.relations = [...doc.relations, tagsRel];
        return send(res, 200, doc);
      }
      if (page === "profile") {
        const doc = structuredClone(fixtures["page.profile"]);
        doc.profile.two_factor_enabled = twoFactorOn;
        if (twoFactorOn) doc.profile.recovery_codes_left = fixtures["recovery-codes-response"].recovery_codes.length;
        return send(res, 200, doc);
      }
      return pages[page] ? send(res, 200, pages[page]) : error(res, 404, "Not Found");
    }
    if (endpoint === "_relations" && parts.length >= 5) {
      const [, relResource, , relName, sub, childKey] = parts;
      if (relResource === "customers" && relName === "orders") {
        if (sub === "_rows" && method === "GET") {
          const q = fold(url.searchParams.get("q")?.trim());
          const filtered = q ? customerOrders.filter((r) => fold(r.code).includes(q)) : customerOrders;
          return send(res, 200, paginateRows(filtered, url, "placed_at", "desc"));
        }
        if (sub === "_records" && method === "POST" && !childKey) {
          const body = await readBody(req);
          if (!body || typeof body.code !== "string" || body.code.trim() === "") {
            return send(res, 422, { message: "Validation failed.", errors: { code: ["Mã đơn không được để trống."] } });
          }
          const created = {
            _key: String(10500 + nextKey++),
            _can: { view: true, update: true, delete: true },
            code: body.code.trim(),
            total: Number(body.total ?? 0),
            status: "new",
            placed_at: new Date().toISOString(),
          };
          customerOrders.unshift(created);
          return send(res, 201, { key: created._key });
        }
        if (sub === "_records" && childKey) {
          const row = customerOrders.find((r) => r._key === childKey);
          if (!row) return error(res, 404, "Not Found");
          if (method === "PATCH") {
            const body = (await readBody(req)) ?? {};
            if (body.code !== undefined) row.code = String(body.code);
            if (body.total !== undefined) row.total = Number(body.total);
            return send(res, 200, { key: row._key });
          }
          if (method === "DELETE") {
            customerOrders = customerOrders.filter((r) => r._key !== childKey);
            return send(res, 204);
          }
        }
      }
      if (relName === "tags") {
        if (sub === "_rows" && method === "GET") {
          const attached = allTags.filter((t) => productAttachedTagIds.includes(t._key));
          const q = fold(url.searchParams.get("q")?.trim());
          const filtered = q ? attached.filter((t) => fold(t.name).includes(q) || fold(t.slug).includes(q)) : attached;
          return send(res, 200, paginateRows(filtered, url, "name", "asc"));
        }
        if (sub === "_attach-options" && method === "GET") {
          const q = fold(url.searchParams.get("q")?.trim());
          const avail = allTags
            .filter((t) => !productAttachedTagIds.includes(t._key))
            .filter((t) => !q || fold(t.name).includes(q))
            .map((t) => ({ value: t._key, label: t.name }));
          return send(res, 200, { data: avail });
        }
        if (sub === "_attach" && method === "POST") {
          const body = (await readBody(req)) ?? {};
          const id = String(body.id ?? "");
          if (!allTags.some((t) => t._key === id)) return error(res, 404, "Not Found");
          if (!productAttachedTagIds.includes(id)) productAttachedTagIds.push(id);
          return send(res, 200, { notification: { status: "success", title: "Đã thêm nhãn" } });
        }
        if (sub === "_detach" && method === "POST") {
          const body = (await readBody(req)) ?? {};
          const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
          productAttachedTagIds = productAttachedTagIds.filter((id) => !ids.includes(id));
          return send(res, 200, { notification: { status: "success", title: `Đã gỡ ${ids.length} nhãn` } });
        }
      }
      return error(res, 404, "Not Found");
    }
    if (resource === "customers" && endpoint === "_records" && parts.length === 3 && fourth === undefined) {
      if (third === "1" || third === "2") {
        if (method === "GET") {
          return send(res, 200, {
            key: third,
            data:
              third === "1"
                ? { name: "Lan Nguyễn", email: "lan.nguyen@example.com", phone: "0903 456 789" }
                : { name: "Trần Minh Khoa", email: "khoa.tran@example.com", phone: "0912 345 678" },
            can: { update: true, delete: false },
          });
        }
        if (method === "PATCH") return send(res, 200, { key: third });
      }
      return error(res, 404, "Not Found");
    }
    if (endpoint === "_widgets" && method === "GET") {
      if (chartWidgets.has(resource)) {
        const range = url.searchParams.get("range");
        const chart = chartFixtureForRange(range);
        if (!chart) {
          return send(res, 422, { message: "Validation failed.", errors: { range: ["Khoảng thời gian không hợp lệ."] } });
        }
        return send(res, 200, chart);
      }
      return widgetData[resource] ? send(res, 200, widgetData[resource]) : error(res, 404, "Not Found");
    }
    if (resource === "orders") {
      if (endpoint === "_export" && method === "GET" && parts.length === 2) {
        const csv = "\uFEFFMã đơn,Khách hàng,Trạng thái,Tổng tiền\r\n10482,Lan Nguyễn,Chờ xử lý,515000\r\n";
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", 'attachment; filename="don-hang.csv"');
        res.setHeader("Cache-Control", "no-store");
        res.writeHead(200).end(csv);
        return;
      }
      if (endpoint === "_rows" && method === "GET" && parts.length === 2) {
        return send(res, 200, listOrderRows(url));
      }
      if (endpoint === "_records" && parts.length === 3 && fourth === undefined) {
        const order = orders.find((r) => r._key === third);
        if (!order) return error(res, 404, "Not Found");
        if (method === "GET") {
          return send(res, 200, {
            key: order._key,
            data: { code: order.code, customer_name: order["customer.name"], status: order.status, total: order.total },
            can: order._can,
          });
        }
        if (method === "PATCH") {
          const body = await readBody(req);
          if (body?.status) order.status = String(body.status);
          return send(res, 200, { key: order._key });
        }
      }
      if (endpoint === "_action" && method === "POST" && parts.length === 3) {
        const body = (await readBody(req)) ?? {};
        if (third === "confirm-order") {
          const order = orders.find((r) => r._key === String(body.key ?? ""));
          if (!order) return error(res, 404, "Not Found");
          order.status = "ship";
          order._can.actions = { ...order._can.actions, "confirm-order": false };
          return send(res, 200, {
            notification: { status: "success", title: "Đã xác nhận đơn hàng", body: "Đơn đã chuyển sang trạng thái Đang giao." },
          });
        }
        if (third === "cancel-order") {
          const order = orders.find((r) => r._key === String(body.key ?? ""));
          if (!order) return error(res, 404, "Not Found");
          const reason = typeof body.reason === "string" ? body.reason.trim() : "";
          if ([...reason].length < 10) {
            return send(res, 422, {
              message: "Validation failed.",
              errors: { reason: ["Lý do phải có ít nhất 10 ký tự."] },
            });
          }
          order.status = "cancel";
          order._can.actions = { "confirm-order": false, "cancel-order": false };
          return send(res, 200, {
            notification: {
              status: "warning",
              title: "Đã huỷ đơn hàng",
              body: body.data?.restock ? "Đã ghi nhận hoàn tồn kho cho đơn hàng." : undefined,
            },
          });
        }
        if (third === "mark-paid") {
          const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
          let updated = 0;
          for (const order of orders) {
            if (ids.includes(order._key) && (order.status === "new" || order.status === "ship")) {
              order.status = "paid";
              order._can.actions = { ...order._can.actions, "confirm-order": false };
              updated++;
            }
          }
          return send(res, 200, {
            notification: { status: "success", title: `Đã đánh dấu ${updated} đơn đã thanh toán` },
          });
        }
        if (third === "recalculate-stock") {
          return send(res, 200, {
            notification: { status: "success", title: "Đã đồng bộ tồn kho toàn cửa hàng" },
          });
        }
      }
      if (endpoint === "_infolist" && method === "GET" && parts.length === 3) {
        const orderRow = orders.find((r) => r._key === third);
        if (!orderRow) return error(res, 404, "Not Found");
        const rec = structuredClone(fixtures["infolist-record.shop-order"]);
        rec.key = orderRow._key;
        rec.data.code = orderRow.code ?? rec.data.code;
        rec.data["customer.name"] = orderRow["customer.name"] ?? null;
        rec.data.status = orderRow.status ?? rec.data.status;
        rec.data.total = orderRow.total ?? rec.data.total;
        rec.data.placed_at = orderRow.placed_at ?? rec.data.placed_at;
        rec.can = { ...rec.can, ...orderRow._can };
        return send(res, 200, rec);
      }
      return error(res, 404, "Not Found");
    }
    if (endpoint === "_rows" && method === "GET" && TAB_CLUSTER_ROWS[parts[1]]) {
      const rows = TAB_CLUSTER_ROWS[parts[1]].map((r) => ({ ...r, _can: { view: false, update: true, delete: true } }));
      return send(res, 200, paginateRows(rows, url, "name", "asc"));
    }
    if (resource !== "products") return error(res, 404, "Not Found");

    if (endpoint === "_export" && method === "GET" && parts.length === 2) {
      const csv = "\uFEFFTên sản phẩm,SKU,Danh mục,Giá bán,Tồn kho\r\nCroissant bơ,BN-0007,Bánh ngọt,35000,6\r\n";
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="san-pham.csv"');
      res.setHeader("Cache-Control", "no-store");
      res.writeHead(200).end(csv);
      return;
    }
    if (endpoint === "_import" && method === "GET" && third === "template" && parts.length === 3) {
      const csv = "\uFEFFTên sản phẩm,SKU,ID danh mục,Giá bán (VND),Tồn kho\r\n";
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="san-pham-mau.csv"');
      res.setHeader("Cache-Control", "no-store");
      res.writeHead(200).end(csv);
      return;
    }
    if (endpoint === "_import" && method === "POST" && parts.length === 2) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString("utf8");
      if (raw.includes("loi.csv") || raw.includes("ERROR")) {
        return send(res, 422, fixtures["csv-import-failed.rows"]);
      }
      return send(res, 200, fixtures["csv-import-result.ok"]);
    }

    if (endpoint === "_rows" && method === "GET" && parts.length === 2) {
      if ((url.searchParams.get("q") ?? "").length > 100) return send(res, 422, { message: "q", errors: { q: ["q"] } });
      return send(res, 200, listRows(url));
    }
    if (endpoint === "_options" && method === "GET" && parts.length === 3) {
      const q = fold(url.searchParams.get("q"));
      const data = fixtures["options.shop-categories"].data.filter((c) => fold(c.label).includes(q));
      return send(res, 200, { data: data.slice(0, 50) });
    }
    if (endpoint === "_action" && method === "POST" && parts.length === 3) {
      const body = await readBody(req);
      if (third === "bulk_delete") {
        const ids = Array.isArray(body?.ids) ? body.ids.map(String) : [];
        if (ids.length < 1 || ids.length > 100) return send(res, 422, { message: "ids", errors: { ids: ["ids"] } });
        for (const r of products) {
          if (ids.includes(r._key) && !r._can.trashed && r._can.delete) {
            r._can = { update: false, delete: false, restore: true, force_delete: true, trashed: true };
          }
        }
        return send(res, 200, fixtures["action-result.bulk-delete"]);
      }
      if (third === "restore") {
        const row = products.find((r) => r._key === String(body?.key ?? "") && r._can?.trashed);
        if (!row) return error(res, 404, "Not Found");
        row._can = { update: true, delete: true };
        return send(res, 200, { notification: { status: "success", title: "Đã khôi phục sản phẩm" } });
      }
      if (third === "bulk_restore") {
        const ids = Array.isArray(body?.ids) ? body.ids.map(String) : [];
        if (ids.length < 1 || ids.length > 100) return send(res, 422, { message: "ids", errors: { ids: ["ids"] } });
        let count = 0;
        for (const r of products) {
          if (ids.includes(r._key) && r._can?.trashed && r._can?.restore) {
            r._can = { update: true, delete: true };
            count++;
          }
        }
        return send(res, 200, { notification: { status: "success", title: `Đã khôi phục ${count} sản phẩm` } });
      }
      if (third === "force_delete") {
        const row = products.find((r) => r._key === String(body?.key ?? "") && r._can?.trashed);
        if (!row) return error(res, 404, "Not Found");
        products = products.filter((r) => r !== row);
        return send(res, 200, { notification: { status: "success", title: "Đã xoá vĩnh viễn sản phẩm" } });
      }
      if (third === "bulk_force_delete") {
        const ids = Array.isArray(body?.ids) ? body.ids.map(String) : [];
        if (ids.length < 1 || ids.length > 100) return send(res, 422, { message: "ids", errors: { ids: ["ids"] } });
        const before = products.length;
        products = products.filter((r) => !(ids.includes(r._key) && r._can?.trashed && r._can?.force_delete));
        return send(res, 200, {
          notification: { status: "success", title: `Đã xoá vĩnh viễn ${before - products.length} sản phẩm` },
        });
      }
    }
    if (endpoint === "_records") {
      const key = third;
      const row = key === undefined ? undefined : products.find((r) => r._key === key);
      if (method === "POST" && parts.length === 2) {
        const body = await readBody(req);
        if (!body || typeof body.name !== "string" || body.name.trim() === "" || body.name.length > 120) {
          return send(res, 422, fixtures["validation-error.product"]);
        }
        const created = { _key: String(nextKey++), _can: { update: true, delete: true }, "category.name": null, ...body };
        products.push(created);
        return send(res, 201, { key: created._key });
      }
      if (parts.length !== 3 || fourth !== undefined) return error(res, 404, "Not Found");
      if (!row) return error(res, 404, "Not Found");
      if (method === "GET") {
        const record = structuredClone(fixtures["record.shop-product"]);
        record.key = row._key;
        record.data = {
          ...record.data,
          name: row.name ?? record.data.name,
          sku: row.sku ?? record.data.sku,
          price: row.price ?? record.data.price,
          stock: row.stock ?? record.data.stock,
          visible: row.visible ?? record.data.visible,
        };
        record.can = row._can;
        return send(res, 200, record);
      }
      if (method === "PATCH") {
        const body = await readBody(req);
        if (!row._can.update) return error(res, 403, "This action is unauthorized.");
        if (body && typeof body.name === "string" && body.name.trim() === "") {
          return send(res, 422, fixtures["validation-error.product"]);
        }
        Object.assign(row, body ?? {});
        return send(res, 200, { key: row._key });
      }
      if (method === "DELETE") {
        if (!row._can.delete) return error(res, 403, "This action is unauthorized.");
        row._can = { update: false, delete: false, restore: true, force_delete: true, trashed: true };
        return send(res, 204);
      }
    }
    return error(res, 404, "Not Found");
  }

  return async function handle(req, res) {
    const url = new URL(req.url ?? "/", "http://fixture.invalid");
    const path = url.pathname;
    if (path.startsWith("/vendor/tinoleaf/")) return serveAsset(res, path.slice("/vendor/tinoleaf/".length));
    if (path !== base && !path.startsWith(`${base}/`)) return error(res, 404, "Not Found");
    securityHeaders(res);
    const rest = path.slice(base.length).replace(/^\/+/, "");
    if (rest.startsWith("_")) return api(req, res, url, rest);
    if (req.method !== "GET" && req.method !== "HEAD") return error(res, 405, "Method Not Allowed");
    return shell(res);
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(arg("port", process.env.FIXTURE_PORT ?? 47601));
  const dist = resolve(here, "..", arg("dist", "dist"));
  const handler = createFixtureHandler({ dist, staff: process.argv.includes("--staff") });
  createServer((req, res) => {
    handler(req, res).catch((err) => {
      console.error(err);
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "Server Error" }));
    });
  }).listen(port, "127.0.0.1", () => {
    console.log(`fixture server: http://127.0.0.1:${port}/admin (bundle from ${dist})`);
  });
}
