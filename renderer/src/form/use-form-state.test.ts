import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Field } from "../schema";
import { getItemUid } from "./repeater-utils";
import {
  canonicalFieldValue,
  initialValues,
  payloadOf,
  sameFieldValue,
  useFormState,
} from "./use-form-state";

const ALL_15_FIELDS: readonly Field[] = [
  { type: "text", name: "name", label: "Tên" },
  { type: "textarea", name: "bio", label: "Mô tả" },
  { type: "select", name: "category_id", label: "Danh mục", keep_on_create_another: true },
  {
    type: "radio",
    name: "display",
    label: "Hiển thị",
    buttons: true,
    keep_on_create_another: true,
    options: [
      { value: "buttons", label: "Nút" },
      { value: "dropdown", label: "Danh sách" },
    ],
  },
  { type: "date", name: "published_on", label: "Ngày mở bán" },
  { type: "datetime", name: "starts_at", label: "Bắt đầu" },
  { type: "number", name: "stock", label: "Tồn kho" },
  { type: "money", name: "price", label: "Giá bán", currency: "VND" },
  { type: "toggle", name: "visible", label: "Hiện" },
  { type: "multi_select", name: "allergens", label: "Dị ứng" },
  {
    type: "checkbox_list",
    name: "channels",
    label: "Kênh",
    options: [
      { value: "web", label: "Web" },
      { value: "pos", label: "POS" },
    ],
  },
  { type: "tags", name: "tags", label: "Thẻ" },
  {
    type: "file_upload",
    name: "image_path",
    label: "Ảnh",
    max_kb: 1024,
    accept: ["image/png"],
  },
  { type: "json", name: "specs", label: "Thông số" },
  {
    type: "repeater",
    name: "groups",
    label: "Nhóm",
    item_key: "code",
    lock_field: "locked",
    fields: [
      { type: "text", name: "title", label: "Tiêu đề" },
      { type: "toggle", name: "active", label: "Bật" },
    ],
  },
];

describe("canonicalFieldValue across all 15 field types (v1.20)", () => {
  it("treats empty string and null identically on text, textarea, select, radio, date, and json", () => {
    for (const name of ["name", "bio", "category_id", "display", "published_on", "specs"]) {
      const f = ALL_15_FIELDS.find((x) => x.name === name)!;
      expect(canonicalFieldValue(f, undefined)).toBeNull();
      expect(canonicalFieldValue(f, null)).toBeNull();
      expect(canonicalFieldValue(f, "")).toBeNull();
      expect(sameFieldValue(f, "", null)).toBe(true);
      expect(sameFieldValue(f, "abc", null)).toBe(false);
    }
  });

  it("normalizes RFC 3339 datetimes across timezone offsets to epoch ms while keeping partial invalid strings dirty", () => {
    const dt = ALL_15_FIELDS.find((x) => x.name === "starts_at")!;
    expect(sameFieldValue(dt, "2026-12-22T10:00:00Z", "2026-12-22T17:00:00+07:00")).toBe(true);
    expect(sameFieldValue(dt, "", null)).toBe(true);
    expect(sameFieldValue(dt, "2026-12-22Tbad", null)).toBe(false);
  });

  it("normalizes number, money, toggle, multi_select, checkbox_list, tags, file_upload, and repeater", () => {
    const stock = ALL_15_FIELDS.find((x) => x.name === "stock")!;
    const price = ALL_15_FIELDS.find((x) => x.name === "price")!;
    const toggle = ALL_15_FIELDS.find((x) => x.name === "visible")!;
    const multi = ALL_15_FIELDS.find((x) => x.name === "allergens")!;
    const check = ALL_15_FIELDS.find((x) => x.name === "channels")!;
    const tags = ALL_15_FIELDS.find((x) => x.name === "tags")!;
    const upload = ALL_15_FIELDS.find((x) => x.name === "image_path")!;
    const rep = ALL_15_FIELDS.find((x) => x.name === "groups")!;

    expect(sameFieldValue(stock, 0, "0")).toBe(true);
    expect(sameFieldValue(price, "", null)).toBe(true);
    expect(sameFieldValue(toggle, null, false)).toBe(true);
    expect(sameFieldValue(toggle, true, false)).toBe(false);

    // multi_select and checkbox_list are order-independent sets; tags preserve order.
    expect(sameFieldValue(multi, ["milk", "egg", "milk"], ["egg", "milk"])).toBe(true);
    expect(sameFieldValue(check, ["pos", "web"], ["web", "pos"])).toBe(true);
    expect(sameFieldValue(tags, ["Nến", "Hộp"], ["Hộp", "Nến"])).toBe(false);
    expect(sameFieldValue(tags, ["Nến", "Hộp"], ["Nến", "Hộp"])).toBe(true);

    expect(sameFieldValue(upload, null, "")).toBe(true);
    expect(sameFieldValue(upload, "products/a.png", ["products/a.png"])).toBe(true);

    // Repeater ignores WeakMap UIDs, server `lock_field`, and `""` vs `null` on sub-fields.
    const loadedItem = { code: "size", locked: false, title: null, active: null };
    const uiItem = { code: "size", locked: true, title: "", active: false };
    getItemUid(uiItem);
    expect(sameFieldValue(rep, [loadedItem], [uiItem])).toBe(true);
  });

  it("clears false-dirty when user types into an initially-null text field and clears it back to empty string", () => {
    const init = initialValues(ALL_15_FIELDS);
    const { result } = renderHook(() => useFormState(ALL_15_FIELDS, init, "vi", () => {}, true));

    expect(result.current.dirty).toBe(false);
    act(() => result.current.setValue("name", "Bánh"));
    expect(result.current.dirty).toBe(true);

    act(() => result.current.setValue("name", ""));
    expect(result.current.dirty).toBe(false);
    expect(payloadOf(ALL_15_FIELDS, result.current.values, result.current.baseline)).toEqual({});
  });
});

describe("resetForCreateAnother (v1.20)", () => {
  it("retains keep_on_create_another fields, strips credentials/uploads/item_key, recalculates conditions & dependents, and sets dirty=false", () => {
    const fields: readonly Field[] = [
      { type: "text", name: "name", label: "Tên" },
      { type: "select", name: "category_id", label: "Danh mục", keep_on_create_another: true },
      {
        type: "select",
        name: "brand_id",
        label: "Thương hiệu",
      },
      {
        type: "select",
        name: "sub_brand_id",
        label: "Dòng thương hiệu",
        options_from_server: true,
        depends_on: ["brand_id"],
        keep_on_create_another: true,
      },
      {
        type: "toggle",
        name: "on_sale",
        label: "Khuyến mãi",
        default: false,
      },
      {
        type: "money",
        name: "sale_price",
        label: "Giá giảm",
        currency: "VND",
        keep_on_create_another: true,
        disabled_when: { field: "on_sale", op: "eq", value: false },
      },
      // Defense in depth: forged keep_on_create_another on credential or upload fields must still be wiped.
      { type: "text", name: "api_token", label: "Token", keep_on_create_another: true },
      {
        type: "file_upload",
        name: "photo",
        label: "Ảnh",
        max_kb: 1024,
        accept: ["image/png"],
      },
      {
        type: "repeater",
        name: "variants",
        label: "Biến thể",
        item_key: "id",
        lock_field: "locked",
        keep_on_create_another: true,
        fields: [
          { type: "text", name: "label", label: "Nhãn" },
          { type: "text", name: "secret_pin", label: "Mã PIN" },
        ],
      },
    ];

    const init = initialValues(fields);
    const { result } = renderHook(() => useFormState(fields, init, "vi", () => {}));

    act(() => {
      result.current.setValue("name", "Bánh kem 1");
      result.current.setValue("category_id", "cat-3");
      result.current.setValue("brand_id", "b-1");
      result.current.setValue("sub_brand_id", "sb-9");
      result.current.setValue("on_sale", true);
      result.current.setValue("sale_price", 199000);
      result.current.setValue("api_token", "tok_live_secret");
      result.current.setValue("photo", "upload:staging-123");
      result.current.setValue("variants", [{ id: "v-old", locked: true, label: "20 cm", secret_pin: "9999" }]);
    });
    expect(result.current.dirty).toBe(true);
    expect(result.current.isDisabled("sale_price")).toBe(false);

    let firstField: string | undefined;
    act(() => {
      firstField = result.current.resetForCreateAnother();
    });

    expect(firstField).toBe("name");
    expect(result.current.dirty).toBe(false);
    expect(result.current.values.name).toBeNull();
    expect(result.current.values.category_id).toBe("cat-3");
    // `brand_id` was not kept -> reset to null -> dependent `sub_brand_id` was cleared even though it had keep_on_create_another.
    expect(result.current.values.brand_id).toBeNull();
    expect(result.current.values.sub_brand_id).toBeNull();
    // `on_sale` reset to false -> `sale_price` condition recalculated as disabled!
    expect(result.current.values.on_sale).toBe(false);
    expect(result.current.isDisabled("sale_price")).toBe(true);
    // Credential & upload fields wiped.
    expect(result.current.values.api_token).toBeNull();
    expect(result.current.values.photo).toBeNull();
    // Kept repeater stripped `id` (`item_key`), reset `locked` to false, and wiped `secret_pin`.
    expect(result.current.values.variants).toEqual([{ locked: false, label: "20 cm", secret_pin: null }]);
  });
});
