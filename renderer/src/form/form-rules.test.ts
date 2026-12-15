import { describe, expect, it } from "vitest";
import { vi as text } from "../i18n/vi";
import type { Field } from "../schema";
import { checkField } from "./client-rules";
import { fromLocalInput, toLocalInput } from "./datetime-value";
import { mapErrors } from "./map-errors";
import { equalFieldValue, initialValues, payloadOf } from "./use-form-state";

const check = (field: Field, value: Parameters<typeof checkField>[1]) => checkField(field, value, text, "vi");

describe("checkField (browser mirror of server rules)", () => {
  const name: Field = { type: "text", name: "name", label: "Tên", required: true, max_length: 5 };

  it("required: empty, blank and null fail; a value passes", () => {
    expect(check(name, "")).toBe(text.ruleRequired);
    expect(check(name, "   ")).toBe(text.ruleRequired);
    expect(check(name, null)).toBe(text.ruleRequired);
    expect(check(name, "Bánh")).toBeUndefined();
  });

  it("max_length counts characters, not UTF-16 units", () => {
    expect(check(name, "🎂🎂🎂🎂🎂")).toBeUndefined();
    expect(check(name, "Bánh k")).toBe(text.ruleMaxLength("5"));
  });

  it("optional empty fields, disabled fields and switches never block", () => {
    expect(check({ ...name, required: false }, "")).toBeUndefined();
    expect(check({ ...name, disabled: true }, "")).toBeUndefined();
    expect(check({ type: "toggle", name: "visible", label: "Hiện", required: true }, null)).toBeUndefined();
  });

  it("min and max of numbers and money, shown in the panel language", () => {
    const stock: Field = { type: "number", name: "stock", label: "Tồn kho", min: 0, max: 1000 };
    expect(check(stock, -1)).toBe(text.ruleMin("0"));
    expect(check(stock, 1001)).toBe(text.ruleMax("1.000"));
    expect(check(stock, "abc")).toBe(text.ruleNumber);
    const price: Field = { type: "money", name: "price", label: "Giá", currency: "VND", min: 1000 };
    expect(check(price, 999)).toBe(text.ruleMin("1.000 đ"));
    expect(check(price, 1000)).toBeUndefined();
  });

  it("checks required, min_items, max_items and max_tag_length on array fields", () => {
    const multi: Field = {
      type: "multi_select",
      name: "allergens",
      label: "Dị ứng",
      required: true,
      min_items: 2,
      max_items: 3,
      options: [
        { value: "milk", label: "Sữa" },
        { value: "egg", label: "Trứng" },
        { value: "nut", label: "Hạt" },
        { value: "gluten", label: "Gluten" },
      ],
    };
    expect(check(multi, [])).toBe(text.ruleRequired);
    expect(check(multi, ["milk"])).toBe(text.ruleMinItems("2"));
    expect(check(multi, ["milk", "egg"])).toBeUndefined();
    expect(check(multi, ["milk", "egg", "nut", "gluten"])).toBe(text.ruleMaxItems("3"));

    const checks: Field = {
      type: "checkbox_list",
      name: "channels",
      label: "Kênh",
      min_items: 1,
      max_items: 2,
      options: [
        { value: "web", label: "Web" },
        { value: "pos", label: "POS" },
        { value: "app", label: "App" },
      ],
    };
    expect(check(checks, [])).toBeUndefined();
    expect(check(checks, ["web", "pos", "app"])).toBe(text.ruleMaxItems("2"));

    const tags: Field = {
      type: "tags",
      name: "options",
      label: "Tuỳ chọn",
      required: true,
      max_items: 2,
      max_tag_length: 4,
    };
    expect(check(tags, [])).toBe(text.ruleRequired);
    expect(check(tags, ["Nến", "Quà", "Thêm"])).toBe(text.ruleMaxItems("2"));
    expect(check(tags, ["Bánh kem"])).toBe(text.ruleMaxTagLength("4"));
    expect(check(tags, ["🎂🎂🎂🎂"])).toBeUndefined();
  });
});

describe("mapErrors (422 → fields)", () => {
  it("maps exact and nested keys to the field; unknown keys stay apart", () => {
    const mapped = mapErrors(
      {
        name: ["Tên quá dài.", "Tên đã có."],
        "items.0.name": ["Tên dòng 1 bắt buộc."],
        "items.1.qty": ["Số lượng sai."],
        token: ["Không hợp lệ."],
      },
      ["name", "items"],
    );
    expect(mapped.byField).toEqual({ name: "Tên quá dài.", items: "Tên dòng 1 bắt buộc." });
    expect(mapped.other).toEqual(["Không hợp lệ."]);
  });

  it("prefers the longest matching field name", () => {
    expect(mapErrors({ "price.sale.0": ["x"] }, ["price", "price.sale"]).byField).toEqual({ "price.sale": "x" });
  });
});

describe("initialValues and payloadOf", () => {
  const fields: Field[] = [
    { type: "text", name: "name", label: "Tên" },
    { type: "number", name: "stock", label: "Tồn kho", default: 0 },
    { type: "toggle", name: "visible", label: "Hiện" },
    { type: "text", name: "slug", label: "Đường dẫn", disabled: true },
  ];

  it("create starts from defaults; a switch without default starts off", () => {
    expect(initialValues(fields)).toEqual({ name: null, stock: 0, visible: false, slug: null });
  });

  it("edit starts from the record, missing keys as null", () => {
    const record = { key: "1", data: { name: "Bánh", stock: 3 }, can: { update: true, delete: true } };
    expect(initialValues(fields, record)).toEqual({ name: "Bánh", stock: 3, visible: null, slug: null });
  });

  it("create sends only enabled form fields, leaves empty ones out, never extra keys", () => {
    const values = { name: "  ", stock: 2, visible: true, slug: "x", extra: "nope" };
    expect(payloadOf(fields, values)).toEqual({ stock: 2, visible: true });
    expect(payloadOf(fields, { name: "Bánh", stock: null, visible: false })).toEqual({ name: "Bánh", visible: false });
  });

  it("edit sends only what changed, and null for a field emptied", () => {
    const loaded = { name: "Bánh", stock: 3, visible: true, slug: "banh" };
    expect(payloadOf(fields, { ...loaded, name: "Bánh mới" }, loaded)).toEqual({ name: "Bánh mới" });
    expect(payloadOf(fields, { ...loaded, name: " ", stock: null }, loaded)).toEqual({ name: null, stock: null });
    expect(payloadOf(fields, loaded, loaded)).toEqual({});
  });

  it("handles array fields for defaults, dirty equality, create omission and edit clearing", () => {
    const multiFields: Field[] = [
      { type: "tags", name: "options", label: "Tuỳ chọn", default: ["Nến"] },
      {
        type: "checkbox_list",
        name: "channels",
        label: "Kênh",
        options: [
          { value: "web", label: "Web" },
          { value: "pos", label: "POS" },
        ],
      },
      {
        type: "multi_select",
        name: "allergens",
        label: "Dị ứng",
        options: [{ value: "milk", label: "Sữa" }],
      },
    ];
    expect(initialValues(multiFields)).toEqual({ options: ["Nến"], channels: [], allergens: [] });

    const record = {
      key: "1",
      data: { options: ["Ghi chữ", "Nến"], channels: ["web"] },
      can: { update: true, delete: true },
    };
    const loaded = initialValues(multiFields, record);
    expect(loaded).toEqual({ options: ["Ghi chữ", "Nến"], channels: ["web"], allergens: [] });

    expect(equalFieldValue(["a", "b"], ["a", "b"])).toBe(true);
    expect(equalFieldValue(["a", "b"], ["b", "a"])).toBe(false);
    expect(equalFieldValue(["a"], ["a", "b"])).toBe(false);

    // Create leaves empty arrays out
    expect(payloadOf(multiFields, { options: ["Nến"], channels: [], allergens: [] })).toEqual({ options: ["Nến"] });
    // Edit sends only changed arrays, including [] when cleared
    expect(payloadOf(multiFields, { ...loaded, options: ["Ghi chữ", "Nến"] }, loaded)).toEqual({});
    expect(payloadOf(multiFields, { ...loaded, channels: [], allergens: ["milk"] }, loaded)).toEqual({
      channels: [],
      allergens: ["milk"],
    });
  });
});

describe("datetime values in the panel time zone", () => {
  it("shows RFC 3339 as wall time of the panel zone", () => {
    expect(toLocalInput("2026-12-01T08:00:00+07:00", "Asia/Ho_Chi_Minh")).toBe("2026-12-01T08:00");
    expect(toLocalInput("2026-12-14T05:33:43.984424Z", "Asia/Ho_Chi_Minh")).toBe("2026-12-14T12:33");
    expect(toLocalInput(null, "Asia/Ho_Chi_Minh")).toBe("");
    expect(toLocalInput("not a date", "Asia/Ho_Chi_Minh")).toBe("");
  });

  it("sends wall time back as RFC 3339 with the zone offset, across clock changes", () => {
    expect(fromLocalInput("2026-12-01T09:30", "Asia/Ho_Chi_Minh")).toBe("2026-12-01T09:30:00+07:00");
    expect(fromLocalInput("2026-07-01T09:30", "America/New_York")).toBe("2026-07-01T09:30:00-04:00");
    expect(fromLocalInput("2026-12-01T09:30", "America/New_York")).toBe("2026-12-01T09:30:00-05:00");
    expect(fromLocalInput("2026-12-01T09:30", "UTC")).toBe("2026-12-01T09:30:00+00:00");
    expect(fromLocalInput("", "UTC")).toBeNull();
  });
});
