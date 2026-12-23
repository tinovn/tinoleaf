// Every fixture of schema/v1 passes the JSON Schema (the contract), and every Page fixture renders.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { Ajv2020 } from "ajv/dist/2020.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "./api/client";
import { ApiContext, createQueryClient } from "./api/queries";
import { createSessionGuard } from "./api/session-guard";
import { TextProvider } from "./i18n";
import { SchemaPage } from "./pages/schema-page";
import { createRouter, pageHref, RouterContext } from "./router";
import { TinoUIProvider, ToastProvider } from "./tino-ui";
import { parseBoot, type Page } from "./schema";

// Vitest runs from renderer/ (pnpm -C renderer test); import.meta.url is not a file URL under jsdom.
const dir = `${resolve(process.cwd(), "../schema/v1")}/`;
const schema = JSON.parse(readFileSync(`${dir}tinoleaf.schema.json`, "utf8")) as object;
const fixtures = readdirSync(`${dir}fixtures`)
  .filter((name) => name.endsWith(".json") && name !== "vn-validation-vectors.json")
  .map((name) => [name, JSON.parse(readFileSync(`${dir}fixtures/${name}`, "utf8")) as unknown] as const);

// "page.shop-products-list.json" → $defs/Page; "validation-error.login.json" → $defs/ValidationError.
const defOf = (name: string) => {
  if (name.startsWith("widget-data.chart-")) return "ChartWidgetData";
  if (name.startsWith("global-search.")) return "GlobalSearchResponse";
  if (name.startsWith("notifications-list.")) return "NotificationsListResponse";
  if (name.startsWith("table-preference.")) return "TablePreferencePayload";
  if (name.startsWith("saved-views-list.")) return "SavedViewsListResponse";
  if (name.startsWith("tab-counts.")) return "TabCountsResponse";
  if (name === "error.record-conflict.json") return "RecordConflictError";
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

  it("rejects invalid v1.8 RepeaterField, Table.reorderable, visible_when, ReorderRequest, and ActionResult.fill_form shapes", () => {
    const oneSub = [{ type: "text", name: "label", label: "Nhãn" }];

    const validateRepeater = ajv.getSchema("tinoleaf#/$defs/RepeaterField")!;
    expect(validateRepeater({ type: "repeater", name: "items", label: "Mục" })).toBe(false);
    expect(validateRepeater({ type: "repeater", name: "items", label: "Mục", fields: [] })).toBe(false);
    expect(
      validateRepeater({
        type: "repeater",
        name: "items",
        label: "Mục",
        fields: Array.from({ length: 31 }, (_, i) => ({ type: "text", name: `f_${i + 1}`, label: `F ${i + 1}` })),
      }),
    ).toBe(false);
    expect(validateRepeater({ type: "repeater", name: "items", label: "Mục", fields: oneSub, max_items: 0 })).toBe(
      false,
    );
    expect(validateRepeater({ type: "repeater", name: "items", label: "Mục", fields: oneSub, max_items: 201 })).toBe(
      false,
    );
    expect(validateRepeater({ type: "repeater", name: "items", label: "Mục", fields: oneSub, min_items: -1 })).toBe(
      false,
    );
    expect(validateRepeater({ type: "repeater", name: "items", label: "Mục", fields: oneSub, min_items: 201 })).toBe(
      false,
    );
    expect(validateRepeater({ type: "repeater", name: "items", label: "Mục", fields: oneSub, columns: 0 })).toBe(false);
    expect(validateRepeater({ type: "repeater", name: "items", label: "Mục", fields: oneSub, columns: 5 })).toBe(false);
    expect(
      validateRepeater({ type: "repeater", name: "items", label: "Mục", fields: oneSub, reorderable: false }),
    ).toBe(false);
    expect(
      validateRepeater({ type: "repeater", name: "items", label: "Mục", fields: oneSub, collapsible: false }),
    ).toBe(false);
    expect(validateRepeater({ type: "repeater", name: "items", label: "Mục", fields: oneSub, cloneable: false })).toBe(
      false,
    );
    expect(
      validateRepeater({ type: "repeater", name: "items", label: "Mục", fields: oneSub, placeholder: "Không hợp lệ" }),
    ).toBe(false);
    expect(
      validateRepeater({
        type: "repeater",
        name: "items",
        label: "Mục",
        fields: oneSub,
        visible_when: { field: "status" },
      }),
    ).toBe(false);

    const validateTextField = ajv.getSchema("tinoleaf#/$defs/TextField")!;
    expect(
      validateTextField({
        type: "text",
        name: "note",
        label: "Ghi chú",
        visible_when: { field: "status", value: "archived" },
      }),
    ).toBe(false);

    const validateTable = ajv.getSchema("tinoleaf#/$defs/Table")!;
    expect(
      validateTable({
        columns: [{ type: "text", name: "name", label: "Tên" }],
        reorderable: false,
      }),
    ).toBe(false);

    const validateReorder = ajv.getSchema("tinoleaf#/$defs/ReorderRequest")!;
    expect(validateReorder({ keys: [] })).toBe(false);
    expect(validateReorder({ keys: ["1", "2", "1"] })).toBe(false);
    expect(validateReorder({ keys: Array.from({ length: 201 }, (_, i) => String(i + 1)) })).toBe(false);

    const validateActionResult = ajv.getSchema("tinoleaf#/$defs/ActionResult")!;
    expect(validateActionResult({ notification: { status: "success", title: "OK" }, fill_form: [] })).toBe(false);
    expect(validateActionResult({ notification: { status: "success", title: "OK" }, fill_form: "abc" })).toBe(false);
    expect(validateActionResult({ notification: { status: "success", title: "OK" }, fill_form: null })).toBe(false);
    expect(validateActionResult({ notification: { status: "success", title: "OK" }, fill_form: { "1bad": "x" } })).toBe(
      false,
    );
    expect(
      validateActionResult({
        notification: { status: "success", title: "OK" },
        fill_form: { specs: { nested: 1 } },
      }),
    ).toBe(false);

    const validateFieldValue = ajv.getSchema("tinoleaf#/$defs/FieldValue")!;
    expect(validateFieldValue([])).toBe(true);
    expect(validateFieldValue(["a", "b"])).toBe(true);
    expect(validateFieldValue([{ code: "s", locked: true, values: [] }])).toBe(true);
    expect(validateFieldValue({ a: 1 })).toBe(false);
    expect(validateFieldValue([1, 2])).toBe(false);
    expect(validateFieldValue([null])).toBe(false);
    expect(validateFieldValue(["a", { label: "S" }])).toBe(false);
  });

  it("rejects invalid v1.9 dependent options, OptionsRequest, Options >200, Text link, and _urls shapes", () => {
    const deps11 = Array.from({ length: 11 }, (_, i) => `f_${i + 1}`);
    const validateSelect = ajv.getSchema("tinoleaf#/$defs/SelectField")!;
    expect(validateSelect({ type: "select", name: "v", label: "V", options_from_server: false })).toBe(false);
    expect(
      validateSelect({ type: "select", name: "v", label: "V", options_from_server: true, depends_on: [] }),
    ).toBe(false);
    expect(
      validateSelect({ type: "select", name: "v", label: "V", options_from_server: true, depends_on: deps11 }),
    ).toBe(false);
    expect(
      validateSelect({ type: "select", name: "v", label: "V", options_from_server: true, depends_on: ["a", "a"] }),
    ).toBe(false);

    const validateMulti = ajv.getSchema("tinoleaf#/$defs/MultiSelectField")!;
    expect(validateMulti({ type: "multi_select", name: "v", label: "V", options_from_server: false })).toBe(false);
    expect(
      validateMulti({ type: "multi_select", name: "v", label: "V", options_from_server: true, depends_on: [] }),
    ).toBe(false);
    expect(
      validateMulti({ type: "multi_select", name: "v", label: "V", options_from_server: true, depends_on: deps11 }),
    ).toBe(false);

    const validateOptionsReq = ajv.getSchema("tinoleaf#/$defs/OptionsRequest")!;
    expect(validateOptionsReq({ form: {} })).toBe(true);
    expect(validateOptionsReq({ q: "dâu" })).toBe(false);
    expect(validateOptionsReq({ form: [] })).toBe(false);
    expect(validateOptionsReq({ form: {}, item_index: [] })).toBe(false);
    expect(validateOptionsReq({ form: {}, item_index: [0, 1, 2] })).toBe(false);
    expect(validateOptionsReq({ form: {}, item_index: [-1] })).toBe(false);
    expect(validateOptionsReq({ form: {}, q: "a".repeat(101) })).toBe(false);
    expect(validateOptionsReq({ form: {}, extra: true })).toBe(false);

    const validateOptions = ajv.getSchema("tinoleaf#/$defs/Options")!;
    expect(validateOptions({ data: Array.from({ length: 51 }, (_, i) => ({ value: String(i), label: "a" })) })).toBe(
      true,
    );
    expect(validateOptions({ data: Array.from({ length: 200 }, (_, i) => ({ value: String(i), label: "a" })) })).toBe(
      true,
    );
    expect(validateOptions({ data: Array.from({ length: 201 }, (_, i) => ({ value: String(i), label: "a" })) })).toBe(
      false,
    );

    const validateTextCol = ajv.getSchema("tinoleaf#/$defs/TextColumn")!;
    expect(validateTextCol({ type: "text", name: "code", label: "Mã", link: "page" })).toBe(true);
    expect(validateTextCol({ type: "text", name: "code", label: "Mã", link: "download" })).toBe(true);
    expect(validateTextCol({ type: "text", name: "code", label: "Mã", link: "external" })).toBe(true);
    expect(validateTextCol({ type: "text", name: "code", label: "Mã", link: "other" })).toBe(false);

    const validateTextEntry = ajv.getSchema("tinoleaf#/$defs/TextEntry")!;
    expect(validateTextEntry({ type: "text", name: "code", label: "Mã", link: "page" })).toBe(true);
    expect(validateTextEntry({ type: "text", name: "code", label: "Mã", link: "download" })).toBe(true);
    expect(validateTextEntry({ type: "text", name: "code", label: "Mã", link: "other" })).toBe(false);

    const validateRow = ajv.getSchema("tinoleaf#/$defs/Row")!;
    const validateInfolist = ajv.getSchema("tinoleaf#/$defs/InfolistRecord")!;
    const maxUrl = `/${"a".repeat(2047)}`;
    expect(
      validateRow({
        _key: "1",
        _can: { update: true, delete: false },
        _urls: { code: "/admin/orders/1", root: "/", long_url: maxUrl, post: "https://example.com/bai-viet?a=@b" },
      }),
    ).toBe(true);
    expect(
      validateInfolist({
        key: "1",
        data: {},
        _urls: { original_image: "/admin/_files/products/1/image_path", root: "/", long_url: maxUrl },
        can: { update: true, delete: false },
      }),
    ).toBe(true);

    expect(
      validateRow({ _key: "1", _can: { update: true, delete: false }, _urls: { "1bad": "/ok" } }),
    ).toBe(false);
    expect(
      validateInfolist({ key: "1", data: {}, _urls: { "1bad": "/ok" }, can: { update: true, delete: false } }),
    ).toBe(false);

    for (const badUrl of [
      "javascript:alert(1)",
      "//evil.example",
      "/a\\b",
      "/a b",
      "https://user:pass@x",
      "https:///x",
      "ftp://x",
      "",
      "/a\tb",
      "/a\nb",
      "/a\u0000b",
      "/a\u007fb",
      `/${"a".repeat(2048)}`,
    ]) {
      expect(
        validateRow({ _key: "1", _can: { update: true, delete: false }, _urls: { code: badUrl } }),
        `Row _urls should reject ${JSON.stringify(badUrl)}`,
      ).toBe(false);
      expect(
        validateInfolist({
          key: "1",
          data: {},
          _urls: { code: badUrl },
          can: { update: true, delete: false },
        }),
        `InfolistRecord _urls should reject ${JSON.stringify(badUrl)}`,
      ).toBe(false);
    }
  });

  it("rejects invalid v1.10 chrome_color, link CustomAction, Row._action_urls, and EmptyStateAction shapes", () => {
    const hex = (digits: string) => `${String.fromCharCode(35)}${digits}`;
    const validateBrand = ajv.getSchema("tinoleaf#/$defs/Brand")!;
    expect(validateBrand({ name: "Bếp & Kho", color: hex("0f766e"), chrome_color: hex("134e4a") })).toBe(true);
    for (const badColor of [hex("12345"), "blue", hex("12345g"), hex("1234567")]) {
      expect(
        validateBrand({ name: "Shop", chrome_color: badColor }),
        `Brand.chrome_color should reject ${badColor}`,
      ).toBe(false);
    }

    const validateAction = ajv.getSchema("tinoleaf#/$defs/CustomAction")!;
    expect(
      validateAction({
        type: "custom",
        name: "view-category",
        label: "Xem danh mục",
        link: true,
        url: "/admin/categories/1/edit",
      }),
    ).toBe(true);
    expect(
      validateAction({
        type: "custom",
        name: "view-customer",
        label: "Xem khách hàng",
        link: true,
        new_tab: true,
      }),
    ).toBe(true);
    expect(validateAction({ type: "custom", name: "go", label: "Đi", link: false })).toBe(false);
    expect(validateAction({ type: "custom", name: "go", label: "Đi", new_tab: false })).toBe(false);
    expect(validateAction({ type: "custom", name: "go", label: "Đi", link: true, new_tab: false })).toBe(false);
    expect(
      validateAction({
        type: "custom",
        name: "go",
        label: "Đi",
        link: true,
        fields: [{ type: "text", name: "note", label: "Ghi chú" }],
      }),
    ).toBe(false);
    expect(
      validateAction({
        type: "custom",
        name: "go",
        label: "Đi",
        link: true,
        confirm: { kind: "confirm", title: "Xác nhận?" },
      }),
    ).toBe(false);
    expect(validateAction({ type: "custom", name: "go", label: "Đi", url: "/admin/tags" })).toBe(false);
    expect(validateAction({ type: "custom", name: "go", label: "Đi", new_tab: true })).toBe(false);

    const validateRow = ajv.getSchema("tinoleaf#/$defs/Row")!;
    const maxUrl = `/${"a".repeat(2047)}`;
    expect(
      validateRow({
        _key: "1",
        _can: { update: true, delete: false, actions: { "view-customer": true } },
        _action_urls: { "view-customer": "/admin/customers/1", root: "/", "long-link": maxUrl },
      }),
    ).toBe(true);
    expect(
      validateRow({
        _key: "1",
        _can: { update: true, delete: false },
        _action_urls: { Bad_Slug: "/admin/x" },
      }),
    ).toBe(false);
    expect(
      validateRow({
        _key: "1",
        _can: { update: true, delete: false },
        _action_urls: { "-bad": "/admin/x" },
      }),
    ).toBe(false);

    const validateEmptyAction = ajv.getSchema("tinoleaf#/$defs/EmptyStateAction")!;
    expect(validateEmptyAction({ label: "a".repeat(60), url: maxUrl })).toBe(true);
    expect(validateEmptyAction({ url: "/admin/tags" })).toBe(false);
    expect(validateEmptyAction({ label: "", url: "/admin/tags" })).toBe(false);
    expect(validateEmptyAction({ label: "a".repeat(61), url: "/admin/tags" })).toBe(false);
    expect(validateEmptyAction({ label: "Xem danh sách nhãn" })).toBe(false);
    expect(validateEmptyAction({ label: "Xem danh sách nhãn", url: "/admin/tags", new_tab: true })).toBe(false);

    for (const badUrl of [
      "javascript:alert(1)",
      "//evil.example",
      "/a\\b",
      "/a b",
      "http://x",
      "",
      "/a\tb",
      "/a\nb",
      "/a\u0000b",
      "/a\u007fb",
      `/${"a".repeat(2048)}`,
    ]) {
      expect(
        validateAction({ type: "custom", name: "go", label: "Đi", link: true, url: badUrl }),
        `CustomAction.url should reject ${JSON.stringify(badUrl)}`,
      ).toBe(false);
      expect(
        validateRow({
          _key: "1",
          _can: { update: true, delete: false },
          _action_urls: { "view-customer": badUrl },
        }),
        `Row._action_urls should reject ${JSON.stringify(badUrl)}`,
      ).toBe(false);
      expect(
        validateEmptyAction({ label: "Xem", url: badUrl }),
        `EmptyStateAction.url should reject ${JSON.stringify(badUrl)}`,
      ).toBe(false);
    }
  });

  it("validates v1.11 Brand.login_scene and rejects non-true values", () => {
    const validateBrand = ajv.getSchema("tinoleaf#/$defs/Brand")!;
    expect(validateBrand({ name: "Tiệm bánh Lá", logo_url: "/images/logo.svg", login_scene: true })).toBe(true);
    expect(validateBrand({ name: "Tiệm bánh Lá", login_scene: false })).toBe(false);
    expect(validateBrand({ name: "Tiệm bánh Lá", login_scene: "true" })).toBe(false);
    expect(validateBrand({ name: "Tiệm bánh Lá", login_scene: null })).toBe(false);
  });

  it("validates v1.12 ClusterNav, ClusterSection, and PageMeta.kind=cluster and rejects invalid shapes", () => {
    const validateCluster = ajv.getSchema("tinoleaf#/$defs/ClusterNav")!;
    const validateSection = ajv.getSchema("tinoleaf#/$defs/ClusterSection")!;
    const validateMeta = ajv.getSchema("tinoleaf#/$defs/PageMeta")!;
    const validItem = { label: "Nhãn", page: "tags", icon: "tag" };
    const validSection = { label: "Phân loại", items: [validItem] };

    expect(validateCluster({ slug: "cai-dat", label: "Cài đặt", sections: [{ items: [validItem] }] })).toBe(true);
    expect(validateCluster({ slug: "cai-dat", label: "Cài đặt", icon: "gear", sections: [validSection] })).toBe(true);
    expect(
      validateMeta({ kind: "cluster", title: "Cài đặt", can: { create: false, update: false, delete: false } }),
    ).toBe(true);

    expect(validateCluster({ slug: "cai-dat", label: "Cài đặt" })).toBe(false);
    expect(validateCluster({ slug: "cai-dat", label: "Cài đặt", sections: [] })).toBe(false);
    expect(validateCluster({ slug: "cai-dat", label: "Cài đặt", sections: [{ label: "Phân loại", items: [] }] })).toBe(
      false,
    );
    expect(validateSection({ label: "Phân loại", items: [] })).toBe(false);
    expect(validateSection({ label: "", items: [validItem] })).toBe(false);
    expect(validateSection({ items: [validItem], extra: true })).toBe(false);
    expect(validateCluster({ slug: "Cai_Dat", label: "Cài đặt", sections: [validSection] })).toBe(false);
    expect(validateCluster({ slug: "-cai-dat", label: "Cài đặt", sections: [validSection] })).toBe(false);
    expect(validateCluster({ slug: "", label: "Cài đặt", sections: [validSection] })).toBe(false);
    expect(validateCluster({ slug: "a".repeat(65), label: "Cài đặt", sections: [validSection] })).toBe(false);
    expect(validateCluster({ slug: "cai-dat", label: "", sections: [validSection] })).toBe(false);
    expect(validateCluster({ slug: "cai-dat", label: "Cài đặt", icon: "not-an-icon", sections: [validSection] })).toBe(
      false,
    );
    expect(validateCluster({ slug: "cai-dat", label: "Cài đặt", sections: [validSection], extra: true })).toBe(false);
  });

  it("validates v1.13 compact_topbar, LoginHero, ContextPickerRef, and ContextChoices", () => {
    const validatePanel = ajv.getSchema("tinoleaf#/$defs/PanelInfo")!;
    const validateHero = ajv.getSchema("tinoleaf#/$defs/LoginHero")!;
    const validatePicker = ajv.getSchema("tinoleaf#/$defs/ContextPickerRef")!;
    const validateChoices = ajv.getSchema("tinoleaf#/$defs/ContextChoices")!;

    const basePanel = {
      id: "admin",
      path: "/admin",
      brand: { name: "Shop" },
      locale: "vi",
      timezone: "Asia/Ho_Chi_Minh",
    };
    expect(validatePanel({ ...basePanel, compact_topbar: true })).toBe(true);
    expect(validatePanel({ ...basePanel, compact_topbar: false })).toBe(false);

    expect(validateHero({ image_url: "/images/hero.svg" })).toBe(true);
    expect(
      validateHero({
        image_url: "/images/hero.svg",
        label: "Không gian",
        title: "Quản trị tập trung.",
        text: "Theo dõi đơn hàng.",
      }),
    ).toBe(true);
    expect(validateHero({ image_url: "//evil.example/hero.svg" })).toBe(false);
    expect(validateHero({ image_url: "/images/hero.svg", label: "" })).toBe(false);
    expect(validateHero({ image_url: "/images/hero.svg", label: "a".repeat(41) })).toBe(false);
    expect(validateHero({ image_url: "/images/hero.svg", title: "a".repeat(121) })).toBe(false);
    expect(validateHero({ image_url: "/images/hero.svg", text: "a".repeat(241) })).toBe(false);

    expect(validatePicker({ label: "Đơn vị làm việc", endpoint: "/admin/_working-unit" })).toBe(true);
    expect(validatePicker({ label: "", endpoint: "/admin/_working-unit" })).toBe(false);
    expect(validatePicker({ label: "Đơn vị làm việc", endpoint: "https://evil.example/x" })).toBe(false);

    expect(
      validateChoices({
        value: null,
        all_label: "Tất cả cửa hàng",
        options: [{ value: "s1", label: "Cửa hàng 1" }],
      }),
    ).toBe(true);
    expect(validateChoices({ value: "s1", options: [{ value: "s1", label: "Cửa hàng 1", note: "Chính" }] })).toBe(true);
    expect(validateChoices({ value: null, options: [] })).toBe(false);
    expect(validateChoices({ value: "", options: [] })).toBe(false);
  });

  it("validates v1.14 CustomPageBlock variants and PageMeta.kind=custom", () => {
    const validateMeta = ajv.getSchema("tinoleaf#/$defs/PageMeta")!;
    const validateBlock = ajv.getSchema("tinoleaf#/$defs/CustomPageBlock")!;

    expect(
      validateMeta({ kind: "custom", title: "Vận hành ca", can: { create: false, update: false, delete: false } }),
    ).toBe(true);
    expect(
      validateBlock({
        type: "widgets",
        id: "shift-kpis",
        widgets: [{ type: "stats", id: "shift-summary" }],
      }),
    ).toBe(true);
    expect(validateBlock({ type: "widgets", id: "shift-kpis", widgets: [] })).toBe(false);
    expect(
      validateBlock({
        type: "table",
        id: "urgent-orders",
        title: "Đơn chờ xác nhận",
        resource: "orders",
        table: { columns: [{ type: "text", name: "code", label: "Mã đơn" }] },
      }),
    ).toBe(true);
    expect(
      validateBlock({
        type: "form",
        id: "handover-note",
        title: "Sổ bàn giao ca",
        can_save: false,
        form: { sections: [{ fields: [{ type: "text", name: "note", label: "Ghi chú" }] }] },
      }),
    ).toBe(true);
    expect(
      validateBlock({
        type: "form",
        id: "handover-note",
        title: "Sổ bàn giao ca",
        form: { sections: [{ fields: [{ type: "text", name: "note", label: "Ghi chú" }] }] },
      }),
    ).toBe(false);
  });

  it("validates v1.15 EditableCellSpec, CellUpdateRequest, and RowCan.editable_columns", () => {
    const validateSpec = ajv.getSchema("tinoleaf#/$defs/EditableCellSpec")!;
    const validateReq = ajv.getSchema("tinoleaf#/$defs/CellUpdateRequest")!;
    const validateRowCan = ajv.getSchema("tinoleaf#/$defs/RowCan")!;

    expect(validateSpec({ kind: "money", required: true, min: 0 })).toBe(true);
    expect(
      validateSpec({
        kind: "select",
        required: true,
        options: [{ value: "new", label: "Mới" }],
      }),
    ).toBe(true);
    expect(validateSpec({ kind: "toggle" })).toBe(true);
    expect(validateSpec({ kind: "date" })).toBe(false);
    expect(validateSpec({ kind: "text", required: false })).toBe(false);
    expect(validateSpec({ kind: "number", step: 0 })).toBe(false);
    expect(validateSpec({ kind: "text", max_length: 0 })).toBe(false);
    expect(validateSpec({ kind: "select", options: [] })).toBe(false);
    expect(validateSpec({ kind: "text", extra: true })).toBe(false);

    expect(validateReq({ column: "price", value: 390000 })).toBe(true);
    expect(validateReq({ column: "note", value: null })).toBe(true);
    expect(validateReq({ column: "price" })).toBe(false);
    expect(validateReq({ column: "1bad", value: 1 })).toBe(false);
    expect(validateReq({ column: "price", value: [1] })).toBe(false);
    expect(validateReq({ column: "price", value: 1, extra: true })).toBe(false);

    expect(validateRowCan({ update: true, delete: false, editable_columns: ["price", "stock"] })).toBe(true);
    expect(validateRowCan({ update: true, delete: false, editable_columns: [] })).toBe(false);
    expect(validateRowCan({ update: true, delete: false, editable_columns: ["1bad"] })).toBe(false);
  });

  it("validates v1.15 DateRangeFilter, Table.advanced_filters, and FilterQuery", () => {
    const validateFilter = ajv.getSchema("tinoleaf#/$defs/DateRangeFilter")!;
    const validateQuery = ajv.getSchema("tinoleaf#/$defs/FilterQuery")!;

    expect(
      validateFilter({
        type: "date_range",
        name: "placed_at",
        label: "Ngày đặt",
        presets: true,
      }),
    ).toBe(true);
    expect(
      validateFilter({
        type: "date_range",
        name: "placed_at",
        label: "Ngày đặt",
        default_from: "22/12/2026",
      }),
    ).toBe(false);
    expect(
      validateQuery({
        match: "any",
        rules: [
          { field: "total", op: "gte", value: 200000 },
          { field: "note", op: "is_empty" },
        ],
      }),
    ).toBe(true);
    expect(validateQuery({ match: "all", rules: [] })).toBe(false);
    expect(
      validateQuery({
        match: "all",
        rules: Array.from({ length: 11 }, () => ({ field: "total", op: "gt", value: 0 })),
      }),
    ).toBe(false);
  });

  it("validates v1.16 TableTabSpec, SavedViewsCapability, SavedViewState, SavedViewItem, and TabCountsResponse", () => {
    const validateTab = ajv.getSchema("tinoleaf#/$defs/TableTabSpec")!;
    const validateCap = ajv.getSchema("tinoleaf#/$defs/SavedViewsCapability")!;
    const validateState = ajv.getSchema("tinoleaf#/$defs/SavedViewState")!;
    const validateItem = ajv.getSchema("tinoleaf#/$defs/SavedViewItem")!;
    const validateCounts = ajv.getSchema("tinoleaf#/$defs/TabCountsResponse")!;

    expect(validateTab({ slug: "all", label: "Tất cả", badge: true, is_all: true })).toBe(true);
    expect(validateTab({ slug: "pending", label: "Chờ xử lý", badge: true, badge_color: "warning" })).toBe(true);
    expect(validateTab({ slug: "Bad Slug", label: "X" })).toBe(false);
    expect(validateTab({ slug: "pending", label: "", badge: true })).toBe(false);
    expect(validateTab({ slug: "pending", label: "X", badge: false })).toBe(false);

    expect(validateCap({ can_share: true })).toBe(true);
    expect(validateCap({ can_share: false })).toBe(true);
    expect(validateCap({})).toBe(false);

    expect(
      validateState({
        tab: "pending",
        q: "lan",
        filters: { placed_at: "2026-12-01..2026-12-22" },
        rules: { match: "all", rules: [{ field: "total", op: "gte", value: 500000 }] },
        sort: "total",
        dir: "desc",
        column_order: ["code", "total"],
        hidden_columns: ["note"],
      }),
    ).toBe(true);
    expect(validateState({ dir: "sideways" })).toBe(false);

    expect(
      validateItem({
        id: "1",
        name: "Đơn lớn từ 500k",
        is_shared: true,
        can_manage: true,
        state: { tab: "all" },
      }),
    ).toBe(true);
    expect(
      validateItem({
        id: "1",
        name: "x".repeat(61),
        is_shared: false,
        can_manage: true,
        state: {},
      }),
    ).toBe(false);

    expect(validateCounts({ counts: { all: 100, pending: 0 } })).toBe(true);
    expect(validateCounts({ counts: { all: -1 } })).toBe(false);
  });

  it("validates v1.17 SummaryKind, ColumnSummaryValue, column summaries, and Rows.summaries", () => {
    const validateKind = ajv.getSchema("tinoleaf#/$defs/SummaryKind")!;
    const validateValue = ajv.getSchema("tinoleaf#/$defs/ColumnSummaryValue")!;
    const validateText = ajv.getSchema("tinoleaf#/$defs/TextColumn")!;
    const validateMoney = ajv.getSchema("tinoleaf#/$defs/MoneyColumn")!;
    const validateNumber = ajv.getSchema("tinoleaf#/$defs/NumberColumn")!;
    const validateRows = ajv.getSchema("tinoleaf#/$defs/Rows")!;

    expect(
      validateText({
        type: "text",
        name: "title",
        label: "Title",
        summaries: ["sum"],
      }),
    ).toBe(false);

    for (const kind of ["sum", "avg", "min", "max"]) {
      expect(validateKind(kind)).toBe(true);
    }
    expect(validateKind("median")).toBe(false);

    expect(validateValue({ sum: 64250000, avg: 501953.125, min: 85000, max: 2850000 })).toBe(true);
    expect(validateValue({ sum: "64250000" })).toBe(false);
    expect(validateValue({ sum: 100, extra: 1 })).toBe(false);

    expect(
      validateMoney({
        type: "money",
        name: "total",
        label: "Tổng",
        currency: "VND",
        summaries: ["sum", "avg"],
      }),
    ).toBe(true);
    expect(
      validateMoney({
        type: "money",
        name: "total",
        label: "Tổng",
        currency: "VND",
        summaries: [],
      }),
    ).toBe(false);
    expect(
      validateMoney({
        type: "money",
        name: "total",
        label: "Tổng",
        currency: "VND",
        summaries: ["sum", "sum"],
      }),
    ).toBe(false);

    expect(
      validateNumber({
        type: "number",
        name: "stock",
        label: "Tồn kho",
        summaries: ["sum", "min", "max"],
      }),
    ).toBe(true);

    expect(
      validateRows({
        current_page: 1,
        data: [],
        from: 1,
        to: 1,
        last_page: 1,
        per_page: 25,
        total: 1,
        summaries: { total: { sum: 450000, avg: 450000 } },
      }),
    ).toBe(true);
    expect(
      validateRows({
        current_page: 1,
        data: [],
        from: 1,
        to: 1,
        last_page: 1,
        per_page: 25,
        total: 1,
        summaries: { "bad-field!": { sum: 1 } },
      }),
    ).toBe(false);
  });

  it("validates v1.18 Palette, PanelFont, Corners, and Appearance", () => {
    const validatePalette = ajv.getSchema("tinoleaf#/$defs/Palette")!;
    const validateFont = ajv.getSchema("tinoleaf#/$defs/PanelFont")!;
    const validateCorners = ajv.getSchema("tinoleaf#/$defs/Corners")!;
    const validateAppearance = ajv.getSchema("tinoleaf#/$defs/Appearance")!;

    for (const p of ["leaf", "ocean", "indigo", "violet", "lotus", "amber", "teal", "slate"]) {
      expect(validatePalette(p)).toBe(true);
    }
    expect(validatePalette("red")).toBe(false);

    for (const f of ["inter", "nunito", "plex", "source", "system"]) {
      expect(validateFont(f)).toBe(true);
    }
    expect(validateFont("lexend")).toBe(false);

    for (const c of ["round", "soft"]) {
      expect(validateCorners(c)).toBe(true);
    }
    expect(validateCorners("sharp")).toBe(false);

    expect(validateAppearance({ palette: "ocean", font: "nunito", corners: "soft", user_choice: true })).toBe(true);
    expect(validateAppearance({ user_choice: false })).toBe(false);
    expect(validateAppearance({ palette: "ocean", extra: true })).toBe(false);
  });

  it("validates v1.19 RecordVersion, RecordConflictError, VnTextFormat, donut ChartWidget, and Stat.sparkline", () => {
    const validateVersion = ajv.getSchema("tinoleaf#/$defs/RecordVersion")!;
    const validateConflict = ajv.getSchema("tinoleaf#/$defs/RecordConflictError")!;
    const validateVn = ajv.getSchema("tinoleaf#/$defs/VnTextFormat")!;
    const validateChart = ajv.getSchema("tinoleaf#/$defs/ChartWidget")!;
    const validateStat = ajv.getSchema("tinoleaf#/$defs/Stat")!;

    const ver = "v1:8f3c1e09b2a44d719c6e5a013b8f24d9";
    expect(validateVersion(ver)).toBe(true);
    expect(validateVersion("v2:8f3c1e09b2a44d719c6e5a013b8f24d9")).toBe(false);
    expect(validateVersion("v1:short")).toBe(false);

    expect(validateConflict({ message: "Conflict", current_version: ver })).toBe(true);
    expect(validateConflict({ current_version: ver })).toBe(false);
    expect(validateConflict({ message: "Conflict", current_version: ver, extra: true })).toBe(false);

    for (const fmt of ["tax_code", "enterprise_tax_code", "cccd", "phone", "phone_with_landline"]) {
      expect(validateVn(fmt)).toBe(true);
    }
    expect(validateVn("cmnd")).toBe(false);

    expect(
      validateChart({
        type: "chart",
        id: "orders-by-status",
        title: "Tỷ trọng đơn",
        variant: "donut",
        table_view: true,
        csv_download: true,
      }),
    ).toBe(true);
    expect(
      validateChart({
        type: "chart",
        id: "orders-by-status",
        title: "Tỷ trọng đơn",
        variant: "donut",
        table_view: false,
      }),
    ).toBe(false);

    expect(
      validateStat({
        label: "Doanh thu",
        value: 140570000,
        format: "money",
        currency: "VND",
        sparkline: [12500000, 18400000, 28000000],
      }),
    ).toBe(true);
    expect(validateStat({ label: "A", value: 1, format: "number", sparkline: [1] })).toBe(false);
    expect(
      validateStat({ label: "A", value: 1, format: "number", sparkline: Array.from({ length: 61 }, () => 1) }),
    ).toBe(false);
  });

  it("validates v1.20 Form flags, ChoiceWithDescription icon/color, RadioField.buttons, ListKpis, Table.quick_view, and InfolistRecord", () => {
    const validateForm = ajv.getSchema("tinoleaf#/$defs/Form")!;
    const validateRadio = ajv.getSchema("tinoleaf#/$defs/RadioField")!;
    const validateUpload = ajv.getSchema("tinoleaf#/$defs/FileUploadField")!;
    const validateTable = ajv.getSchema("tinoleaf#/$defs/Table")!;
    const validateListKpisSpec = ajv.getSchema("tinoleaf#/$defs/ListKpisSpec")!;
    const validateListKpiItem = ajv.getSchema("tinoleaf#/$defs/ListKpiItemData")!;
    const validateListKpisData = ajv.getSchema("tinoleaf#/$defs/ListKpisData")!;
    const validateInfolistRecord = ajv.getSchema("tinoleaf#/$defs/InfolistRecord")!;

    expect(
      validateForm({
        sections: [{ fields: [{ type: "text", name: "a", label: "A", no_character_count: true, keep_on_create_another: true }] }],
        create_another: true,
        no_unsaved_warning: true,
        no_floating_save_bar: true,
      }),
    ).toBe(true);
    expect(
      validateForm({
        sections: [{ fields: [{ type: "text", name: "a", label: "A" }] }],
        create_another: false,
      }),
    ).toBe(false);

    expect(
      validateRadio({
        type: "radio",
        name: "mode",
        label: "Mode",
        options: [{ value: "a", label: "A", icon: "crown", color: "warning" }],
        buttons: true,
        keep_on_create_another: true,
      }),
    ).toBe(true);
    expect(
      validateRadio({
        type: "radio",
        name: "mode",
        label: "Mode",
        options: [{ value: "a", label: "A" }],
        buttons: false,
      }),
    ).toBe(false);

    expect(
      validateUpload({
        type: "file_upload",
        name: "photos",
        label: "Photos",
        max_kb: 1024,
        accept: ["image/png"],
        no_constraints_hint: true,
      }),
    ).toBe(true);
    expect(
      validateUpload({
        type: "file_upload",
        name: "photos",
        label: "Photos",
        max_kb: 1024,
        accept: ["image/png"],
        keep_on_create_another: true,
      }),
    ).toBe(false);

    expect(validateTable({ columns: [{ type: "text", name: "a", label: "A" }], quick_view: true })).toBe(true);
    expect(validateTable({ columns: [{ type: "text", name: "a", label: "A" }], quick_view: false })).toBe(false);

    expect(validateListKpisSpec({ items: [{ id: "pending", label: "Chờ xử lý", format: "number", filter_tab: "pending" }] })).toBe(true);
    expect(validateListKpisSpec({ items: [] })).toBe(false);
    expect(
      validateListKpisSpec({
        items: Array.from({ length: 7 }, (_, i) => ({ id: `k-${i}`, label: `K${i}`, format: "number" })),
      }),
    ).toBe(false);

    expect(validateListKpiItem({ id: "pending", value: 0, note: "Hôm nay: +3" })).toBe(true);
    expect(validateListKpiItem({ id: "cancel-rate", error: true })).toBe(true);
    expect(validateListKpiItem({ id: "pending" })).toBe(false);
    expect(validateListKpiItem({ id: "pending", value: 1, error: true })).toBe(false);
    expect(validateListKpiItem({ id: "pending", note: "x", error: true })).toBe(false);
    expect(validateListKpiItem({ id: "pending", value: 1, error: false })).toBe(false);

    expect(validateListKpisData({ items: [{ id: "pending", value: 12 }, { id: "cancel-rate", error: true }] })).toBe(true);
    expect(validateListKpisData({ items: [] })).toBe(false);

    expect(
      validateInfolistRecord({
        key: "1",
        data: { name: "Lan" },
        can: { view: true, update: true, delete: false },
        title: "Lan",
        actions: [{ type: "custom", name: "upgrade-vip", label: "Nâng hạng" }],
      }),
    ).toBe(true);
    expect(
      validateInfolistRecord({
        key: "1",
        data: { name: "Lan" },
        can: { view: true, update: true, delete: false },
        title: "",
      }),
    ).toBe(false);
  });

  it("boot.shop parses as Boot", () => {
    const boot = fixtures.find(([n]) => n === "boot.shop.json")![1];
    expect(parseBoot(JSON.stringify(boot)).panel.path).toBe("/admin");
    const warehouseBoot = fixtures.find(([n]) => n === "boot.shop-warehouse-chrome.json")![1];
    expect(parseBoot(JSON.stringify(warehouseBoot)).panel.brand.chrome_color).toBe(
      `${String.fromCharCode(35)}134e4a`,
    );
    const loginSceneBoot = fixtures.find(([n]) => n === "boot.shop-login-scene.json")![1];
    const parsedLoginScene = parseBoot(JSON.stringify(loginSceneBoot));
    expect(parsedLoginScene.panel.brand.logo_url).toBe("/images/logo.svg");
    expect(parsedLoginScene.panel.brand.login_scene).toBe(true);
    expect(() => parseBoot(JSON.stringify({ ...(boot as object), schema: 2 }))).toThrow(/schema 2/);
    expect(() => parseBoot(undefined)).toThrow();
  });
});

describe("Page fixtures render", () => {
  const pages = fixtures.filter(([name]) => name.startsWith("page."));
  const rows = fixtures.find(([n]) => n === "rows.shop-products.json")![1];
  const inlineEditRows = fixtures.find(([n]) => n === "rows.shop-products-inline-edit.json")![1];
  const emptyRows = fixtures.find(([n]) => n === "rows.empty.json")![1];
  const orderRows = fixtures.find(([n]) => n === "rows.shop-orders.json")![1];
  const orderLinkRows = fixtures.find(([n]) => n === "rows.shop-orders-links.json")![1];
  const orderActionUrlRows = fixtures.find(([n]) => n === "rows.shop-orders-action-urls.json")![1];
  const productRecord = fixtures.find(([n]) => n === "record.shop-product.json")![1];
  const productJsonRecord = fixtures.find(([n]) => n === "record.shop-product-json.json")![1];
  const productOptionGroupsRecord = fixtures.find(([n]) => n === "record.shop-product-option-groups.json")![1];
  const infolistRecord = fixtures.find(([n]) => n === "infolist-record.shop-order.json")![1];
  const infolistJsonRecord = fixtures.find(([n]) => n === "infolist-record.shop-product-json.json")![1];
  const infolistDownloadRecord = fixtures.find(([n]) => n === "infolist-record.shop-product-download.json")![1];

  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it.each(pages)("%s", async (name, value) => {
    const page = value as Page;
    const api = createApiClient({
      base: "/admin",
      guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
      fetch: async (input) => {
        const url = String(input);
        let body: unknown = page;
        if (url.includes("/_tab-counts/")) {
          body = { counts: {} };
        } else if (url.includes("/_views/")) {
          body = { items: [] };
        } else if (url.includes("/_table-preferences/")) {
          body = { column_order: [], hidden_columns: [], density: "default" };
        } else if (url.includes("/_relations/") && url.includes("/_rows")) {
          body = name === "page.shop-products-view-tags-empty-action.json" ? emptyRows : rows;
        } else if (url.includes("/_rows/")) {
          body =
            name === "page.shop-orders-row-link-action.json"
              ? orderActionUrlRows
              : name === "page.shop-orders-link-column.json"
                ? orderLinkRows
                : name === "page.shop-orders-filter-defaults.json" || name === "page.list-kpis.json"
                  ? orderRows
                  : name === "page.shop-products-inline-edit.json"
                    ? inlineEditRows
                    : rows;
        } else if (url.includes("/_infolist/")) {
          body =
            name === "page.shop-product-view-download.json" ||
            name === "page.shop-products-view-tags-empty-action.json"
              ? infolistDownloadRecord
              : name === "page.shop-product-view-json.json"
                ? infolistJsonRecord
                : infolistRecord;
        } else if (url.includes("/_records/")) {
          body =
            name === "page.shop-products-edit-conditions.json"
              ? productJsonRecord
              : name === "page.shop-products-edit-option-groups.json" ||
                  name === "page.shop-products-edit-dependent-options.json"
                ? productOptionGroupsRecord
                : productRecord;
        }
        return new Response(JSON.stringify(body), { status: 200 });
      },
      cookie: () => "",
    });
    const router = createRouter();
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ApiContext.Provider value={api}>
          <RouterContext.Provider value={router}>
            <TextProvider locale="vi">
              <TinoUIProvider>
                <ToastProvider>
                  <SchemaPage pageId="x" />
                </ToastProvider>
              </TinoUIProvider>
            </TextProvider>
          </RouterContext.Provider>
        </ApiContext.Provider>
      </QueryClientProvider>,
    );
    const opens =
      page.redirect ?? (page.page.kind === "cluster" ? page.cluster!.sections[0]!.items[0]!.page : undefined);
    if (opens !== undefined) {
      await waitFor(() => expect(router.current()).toBe(pageHref(page.panel.path, opens)));
      expect(screen.getByRole("status", { name: "Đang tải" })).toBeTruthy();
      return;
    }
    expect(await screen.findByRole("heading", { name: page.page.title })).toBeTruthy();
  });

  it("renders v1.7 fixtures completely with zero unsupported node warnings", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const renderFixture = (name: string) => {
        const page = fixtures.find(([n]) => n === name)![1] as Page;
        const api = createApiClient({
          base: "/admin",
          guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
          fetch: async (input) => {
            const url = String(input);
            let body: unknown = page;
            if (url.includes("/_rows/")) body = orderRows;
            else if (url.includes("/_records/")) body = productJsonRecord;
            else if (url.includes("/_infolist/")) body = infolistJsonRecord;
            return new Response(JSON.stringify(body), { status: 200 });
          },
          cookie: () => "",
        });
        return render(
          <QueryClientProvider client={createQueryClient()}>
            <ApiContext.Provider value={api}>
              <RouterContext.Provider value={createRouter()}>
                <TextProvider locale="vi">
                  <TinoUIProvider>
                    <ToastProvider>
                      <SchemaPage pageId="x" />
                    </ToastProvider>
                  </TinoUIProvider>
                </TextProvider>
              </RouterContext.Provider>
            </ApiContext.Provider>
          </QueryClientProvider>,
        );
      };

      // 1. Filter defaults + TextColumn.limit
      const r1 = renderFixture("page.shop-orders-filter-defaults.json");
      expect(await screen.findByText("Trạng thái: Chờ xác nhận")).toBeTruthy();
      expect(screen.getByText("Thanh toán: Chưa thanh toán")).toBeTruthy();
      r1.unmount();
      window.history.replaceState(null, "", "/");

      // 2. Edit form with disabled_when + JsonField
      const r2 = renderFixture("page.shop-products-edit-conditions.json");
      expect(await screen.findByLabelText("Thuộc tính kỹ thuật")).toBeTruthy();
      expect((screen.getByLabelText("Lý do ngừng bán") as HTMLTextAreaElement).disabled).toBe(true);
      expect(
        (screen.getByRole("textbox", { name: "Giá khuyến mãi, đơn vị đồng" }) as HTMLInputElement).disabled,
      ).toBe(true);
      r2.unmount();

      // 3. View page with JsonEntry + placeholder
      const r3 = renderFixture("page.shop-product-view-json.json");
      expect(await screen.findByText(/Ngăn mát 2–6°C/)).toBeTruthy();
      expect(screen.getByText("Trống")).toBeTruthy();
      r3.unmount();

      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("ignores v1.20 form, list_kpis, and quick_view fields gracefully without crashing", async () => {
    const createBase = fixtures.find(([n]) => n === "page.shop-products-create.json")![1] as Page;
    const formV20 = fixtures.find(([n]) => n === "form.v1-20.json")![1] as Page["form"];
    const quickViewRecord = fixtures.find(([n]) => n === "infolist-record.quick-view.json")![1];
    const viewBase = fixtures.find(([n]) => n === "page.shop-order-view.json")![1] as Page;

    const renderPage = (page: Page, infolistBody: unknown = infolistRecord) => {
      const api = createApiClient({
        base: "/admin",
        guard: createSessionGuard({ reload: () => {}, toLogin: () => {} }),
        fetch: async (input) => {
          const url = String(input);
          if (url.includes("/_options/")) return new Response(JSON.stringify({ data: [] }), { status: 200 });
          if (url.includes("/_infolist/")) return new Response(JSON.stringify(infolistBody), { status: 200 });
          return new Response(JSON.stringify(page), { status: 200 });
        },
        cookie: () => "",
      });
      return render(
        <QueryClientProvider client={createQueryClient()}>
          <ApiContext.Provider value={api}>
            <RouterContext.Provider value={createRouter()}>
              <TextProvider locale="vi">
                <TinoUIProvider>
                  <ToastProvider>
                    <SchemaPage pageId="x" />
                  </ToastProvider>
                </TinoUIProvider>
              </TextProvider>
            </RouterContext.Provider>
          </ApiContext.Provider>
        </QueryClientProvider>,
      );
    };

    const formRender = renderPage({ ...createBase, form: formV20 });
    expect(await screen.findByLabelText(/Tên sản phẩm/)).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Kiểu hiển thị" })).toBeTruthy();
    formRender.unmount();

    const viewRender = renderPage(viewBase, quickViewRecord);
    expect(await screen.findByRole("heading", { name: viewBase.page.title })).toBeTruthy();
    viewRender.unmount();
  });
});
