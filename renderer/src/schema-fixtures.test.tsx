// Every fixture of schema/v1 passes the JSON Schema (the contract), and every Page fixture renders.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { createApiClient } from "./api/client";
import { ApiContext, createQueryClient } from "./api/queries";
import { createSessionGuard } from "./api/session-guard";
import { TextProvider } from "./i18n";
import { SchemaPage } from "./pages/schema-page";
import { createRouter, RouterContext } from "./router";
import { ToastProvider } from "./tino-ui";
import { parseBoot, type Page } from "./schema";

// Vitest runs from renderer/ (pnpm -C renderer test); import.meta.url is not a file URL under jsdom.
const dir = `${resolve(process.cwd(), "../schema/v1")}/`;
const schema = JSON.parse(readFileSync(`${dir}tinoleaf.schema.json`, "utf8")) as object;
const fixtures = readdirSync(`${dir}fixtures`)
  .filter((name) => name.endsWith(".json"))
  .map((name) => [name, JSON.parse(readFileSync(`${dir}fixtures/${name}`, "utf8")) as unknown] as const);

// "page.shop-products-list.json" → $defs/Page; "validation-error.login.json" → $defs/ValidationError.
const defOf = (name: string) => {
  if (name.startsWith("widget-data.chart-")) return "ChartWidgetData";
  if (name.startsWith("global-search.")) return "GlobalSearchResponse";
  if (name.startsWith("notifications-list.")) return "NotificationsListResponse";
  return name
    .split(".")[0]!
    .split("-")
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join("");
};

describe("schema/v1 fixtures", () => {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  ajv.addFormat("date-time", /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/);
  ajv.addSchema(schema, "tinoleaf");

  it("has fixtures", () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(20);
  });

  it.each(fixtures)("%s passes the JSON Schema", (name, value) => {
    const validate = ajv.getSchema(`tinoleaf#/$defs/${defOf(name)}`);
    expect(validate, `no $defs/${defOf(name)}`).toBeDefined();
    const ok = validate!(value);
    expect(validate!.errors ?? [], name).toEqual([]);
    expect(ok).toBe(true);
  });

  it("rejects empty Section and empty Form without tabs", () => {
    const validateSection = ajv.getSchema("tinoleaf#/$defs/Section")!;
    expect(validateSection({ fields: [] })).toBe(false);
    expect(validateSection({ fields: [], items: [] })).toBe(false);
    expect(validateSection({})).toBe(false);

    const validateForm = ajv.getSchema("tinoleaf#/$defs/Form")!;
    expect(validateForm({ sections: [] })).toBe(false);
    expect(validateForm({ sections: [], tabs: [] })).toBe(false);
    expect(validateForm({})).toBe(false);
  });

  it("rejects invalid DetachRequest, CsvImportResult with row_errors, and >20 GlobalSearchResponse hits", () => {
    const validateDetach = ajv.getSchema("tinoleaf#/$defs/DetachRequest")!;
    expect(validateDetach({ ids: [] })).toBe(false);
    expect(validateDetach({ ids: Array.from({ length: 101 }, (_, i) => String(i + 1)) })).toBe(false);

    const validateCsvOk = ajv.getSchema("tinoleaf#/$defs/CsvImportResult")!;
    expect(
      validateCsvOk({
        imported: 1,
        notification: { status: "success", title: "OK" },
        row_errors: [],
      }),
    ).toBe(false);
    expect(validateCsvOk({ imported: 0, notification: { status: "success", title: "OK" } })).toBe(false);

    const validateSearch = ajv.getSchema("tinoleaf#/$defs/GlobalSearchResponse")!;
    expect(
      validateSearch({
        hits: Array.from({ length: 21 }, (_, i) => ({
          resource: "products",
          resource_label: "Sản phẩm",
          key: String(i + 1),
          title: `Item ${i + 1}`,
          href: `/admin/products/${i + 1}`,
        })),
      }),
    ).toBe(false);

    const validateHit = ajv.getSchema("tinoleaf#/$defs/GlobalSearchHit")!;
    expect(
      validateHit({
        resource: "products",
        resource_label: "Sản phẩm",
        icon: "not-an-icon",
        key: "1",
        title: "Bánh",
        href: "/admin/products/1",
      }),
    ).toBe(false);
  });

  it("rejects invalid v1.5 FileUploadField, FileItem, Row.media, Page.panels, and Notifications shapes", () => {
    const validateUpload = ajv.getSchema("tinoleaf#/$defs/FileUploadField")!;
    expect(
      validateUpload({
        type: "file_upload",
        name: "photo",
        label: "Ảnh",
        max_kb: 20481,
        accept: ["image/png"],
      }),
    ).toBe(false);
    expect(
      validateUpload({
        type: "file_upload",
        name: "photo",
        label: "Ảnh",
        max_kb: 1024,
        accept: [],
      }),
    ).toBe(false);
    expect(
      validateUpload({
        type: "file_upload",
        name: "photo",
        label: "Ảnh",
        max_kb: 1024,
        accept: ["image/png"],
        help: "use hint",
      }),
    ).toBe(false);
    expect(
      validateUpload({
        type: "file_upload",
        name: "photo",
        label: "Ảnh",
        max_kb: 1024,
        accept: ["image/png"],
        column_span: 2,
      }),
    ).toBe(false);

    const validateFileItem = ajv.getSchema("tinoleaf#/$defs/FileItem")!;
    expect(validateFileItem({ value: "products/a.png", url: "https://cdn.example/a.png" })).toBe(false);

    const validateRow = ajv.getSchema("tinoleaf#/$defs/Row")!;
    expect(
      validateRow({
        _key: "1",
        _can: { update: true, delete: false },
        media: { image_path: "https://cdn.example/a.png" },
      }),
    ).toBe(false);

    const validatePage = ajv.getSchema("tinoleaf#/$defs/Page")!;
    expect(
      validatePage({
        schema: 1,
        panel: {
          id: "admin",
          path: "/admin",
          brand: { name: "Shop" },
          locale: "vi",
          timezone: "Asia/Ho_Chi_Minh",
        },
        navigation: [],
        page: {
          kind: "dashboard",
          title: "Tổng quan",
          can: { create: false, update: false, delete: false },
        },
        panels: [{ id: "admin", name: "Shop", path: "/admin", current: true }],
      }),
    ).toBe(false);

    const validateNotifList = ajv.getSchema("tinoleaf#/$defs/NotificationsListResponse")!;
    expect(
      validateNotifList({
        unread_count: 1,
        items: Array.from({ length: 51 }, (_, i) => ({
          id: `n-${i + 1}`,
          status: "info",
          title: `Thông báo ${i + 1}`,
          read: true,
          created_at: "2026-12-16T08:00:00+07:00",
        })),
      }),
    ).toBe(false);

    const validateNotifItem = ajv.getSchema("tinoleaf#/$defs/PanelNotificationItem")!;
    expect(
      validateNotifItem({
        id: "n-1",
        status: "info",
        title: "Kiểm tra",
        href: "https://evil.example/phish",
        read: false,
        created_at: "2026-12-16T08:00:00+07:00",
      }),
    ).toBe(false);
    expect(
      validateNotifItem({
        id: "n-1",
        tone: "info",
        title: "Kiểm tra",
        read: false,
        created_at: "2026-12-16T08:00:00+07:00",
      }),
    ).toBe(false);
  });

  it("rejects invalid v1.7 TextColumn.limit, FieldCondition, JsonField, JsonEntry, and Filter.default shapes", () => {
    const validateTextCol = ajv.getSchema("tinoleaf#/$defs/TextColumn")!;
    expect(validateTextCol({ type: "text", name: "note", label: "Ghi chú", limit: 0 })).toBe(false);
    expect(validateTextCol({ type: "text", name: "note", label: "Ghi chú", limit: 501 })).toBe(false);

    const validateCond = ajv.getSchema("tinoleaf#/$defs/FieldCondition")!;
    expect(validateCond({ field: "on_sale", op: "eq" })).toBe(false);
    expect(validateCond({ field: "on_sale", op: "neq", value: false, values: [false] })).toBe(false);
    expect(validateCond({ field: "status", op: "in", value: "archived" })).toBe(false);
    expect(validateCond({ field: "status", op: "in", values: [] })).toBe(false);
    expect(validateCond({ field: "status", op: "not_in", value: "a", values: ["a"] })).toBe(false);
    expect(
      validateCond({
        field: "status",
        op: "in",
        values: Array.from({ length: 51 }, (_, i) => String(i + 1)),
      }),
    ).toBe(false);
    expect(validateCond({ field: "note", op: "filled", value: true })).toBe(false);
    expect(validateCond({ field: "note", op: "blank", values: [""] })).toBe(false);
    expect(validateCond({ field: "status", op: "contains", value: "x" })).toBe(false);
    expect(validateCond({ field: "status", op: "eq", value: null })).toBe(false);

    const validateJsonField = ajv.getSchema("tinoleaf#/$defs/JsonField")!;
    expect(validateJsonField({ type: "json", name: "specs", label: "Thuộc tính", rows: 3 })).toBe(false);
    expect(validateJsonField({ type: "json", name: "specs", label: "Thuộc tính", rows: 31 })).toBe(false);

    const validateJsonEntry = ajv.getSchema("tinoleaf#/$defs/JsonEntry")!;
    expect(validateJsonEntry({ type: "json", name: "specs", label: "Thuộc tính", mono: true })).toBe(false);
    expect(validateJsonEntry({ type: "json", name: "specs", label: "Thuộc tính", copyable: true })).toBe(false);

    const validateTernary = ajv.getSchema("tinoleaf#/$defs/TernaryFilter")!;
    expect(validateTernary({ type: "ternary", name: "paid", label: "Thanh toán", default: "false" })).toBe(false);

    const validateSelect = ajv.getSchema("tinoleaf#/$defs/SelectFilter")!;
    expect(validateSelect({ type: "select", name: "status", label: "Trạng thái", default: true })).toBe(false);
  });

  it("boot.shop parses as Boot", () => {
    const boot = fixtures.find(([n]) => n === "boot.shop.json")![1];
    expect(parseBoot(JSON.stringify(boot)).panel.path).toBe("/admin");
    expect(() => parseBoot(JSON.stringify({ ...(boot as object), schema: 2 }))).toThrow(/schema 2/);
    expect(() => parseBoot(undefined)).toThrow();
  });
});

describe("Page fixtures render", () => {
  const pages = fixtures.filter(([name]) => name.startsWith("page."));
  const rows = fixtures.find(([n]) => n === "rows.shop-products.json")![1];
  const infolistRecord = fixtures.find(([n]) => n === "infolist-record.shop-order.json")![1];

  it.each(pages)("%s", async (_name, value) => {
    const page = value as Page;
    const api = createApiClient({
      base: "/admin",
      guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
      fetch: async (input) => {
        const url = String(input);
        const body = url.includes("/_rows/") ? rows : url.includes("/_infolist/") ? infolistRecord : page;
        return new Response(JSON.stringify(body), { status: 200 });
      },
      cookie: () => "",
    });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ApiContext.Provider value={api}>
          <RouterContext.Provider value={createRouter()}>
            <TextProvider locale="vi">
              <ToastProvider>
                <SchemaPage pageId="x" />
              </ToastProvider>
            </TextProvider>
          </RouterContext.Provider>
        </ApiContext.Provider>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("heading", { name: page.page.title })).toBeTruthy();
  });
});
