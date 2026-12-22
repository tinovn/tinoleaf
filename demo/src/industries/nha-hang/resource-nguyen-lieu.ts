// Resource `nguyen-lieu` (Nguyên liệu) for `nha-hang` with non-negative stock enforcement.
import type { DemoResourceSpec, DemoValidationErrors } from "../types";
import {
  INGREDIENT_GROUP_BADGES,
  INGREDIENT_GROUP_CHOICES,
  INGREDIENT_STATUS_BADGES,
} from "./shared";

export const nguyenLieuResource: DemoResourceSpec = {
  slug: "nguyen-lieu",
  label: "Nguyên liệu",
  singularLabel: "nguyên liệu",
  icon: "cube",
  titleField: "name",
  subtitleField: "code",
  validate: (input) => {
    const errors: DemoValidationErrors = {};
    if (Number(input.stock_qty ?? 0) < 0) {
      errors.stock_qty = ["Số lượng tồn kho không được nhỏ hơn 0."];
    }
    if (Number(input.min_stock ?? 0) < 0) {
      errors.min_stock = ["Ngưỡng cảnh báo nhập thêm không được âm."];
    }
    return Object.keys(errors).length > 0 ? errors : undefined;
  },
  beforeSave: (data) => {
    const qty = Math.max(0, Number(data.stock_qty ?? 0));
    const min = Math.max(0, Number(data.min_stock ?? 0));
    const cost = Math.max(0, Number(data.unit_cost ?? 0));
    const status = qty <= 0 ? "het_hang" : qty <= min ? "sap_het" : "du_hang";
    return {
      ...data,
      stock_qty: qty,
      min_stock: min,
      unit_cost: cost,
      stock_value: qty * cost,
      status,
    };
  },
  tabFilter: {
    "can-nhap-them": (r) => r.status === "sap_het" || r.status === "het_hang",
    "du-hang": (r) => r.status === "du_hang",
  },
  table: {
    per_page: 25,
    default_sort: { column: "stock_qty", direction: "asc" },
    csv_export: { filename: "ton-kho-nguyen-lieu.csv", max_rows: 1000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "can-nhap-them", label: "Cần nhập thêm", icon: "warning", badge: true, badge_color: "danger" },
      { slug: "du-hang", label: "Đủ dùng", icon: "check", badge: true, badge_color: "success" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã kho", mono: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên nguyên liệu", description: "supplier_name", searchable: true, sortable: true },
      { type: "badge", name: "group", label: "Nhóm nguyên liệu", sortable: true, options: INGREDIENT_GROUP_BADGES, hide_below: "md" },
      {
        type: "number",
        name: "stock_qty",
        label: "Tồn hiện tại",
        sortable: true,
        editable: { kind: "number", min: 0, max: 10_000 },
      },
      { type: "text", name: "unit", label: "Đơn vị", hide_below: "md" },
      { type: "number", name: "min_stock", label: "Mức tối thiểu", sortable: true, hide_below: "lg" },
      { type: "money", name: "stock_value", label: "Giá trị tồn", currency: "VND", sortable: true, summaries: ["sum"] },
      { type: "badge", name: "status", label: "Tình trạng", sortable: true, options: INGREDIENT_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "group", label: "Nhóm nguyên liệu", options: INGREDIENT_GROUP_CHOICES },
      {
        type: "select",
        name: "status",
        label: "Tình trạng kho",
        display: "chips",
        options: INGREDIENT_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
      },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "nhap-bo-sung-kho",
        label: "Nhập bổ sung kho",
        icon: "cube",
        color: "success",
        fields: [
          { type: "number", name: "added_qty", label: "Số lượng nhập thêm", required: true, min: 1, max: 500, default: 10 },
        ],
      },
      { type: "delete" },
    ],
  },
  actions: {
    "nhap-bo-sung-kho": ({ record, data, updateRecord }) => {
      if (record) {
        const added = Math.max(1, Number(data.added_qty ?? 10));
        const nextQty = Math.max(0, Number(record.stock_qty ?? 0)) + added;
        const minStock = Number(record.min_stock ?? 0);
        const unitCost = Number(record.unit_cost ?? 0);
        const status = nextQty <= 0 ? "het_hang" : nextQty <= minStock ? "sap_het" : "du_hang";
        updateRecord("nguyen-lieu", record._key, {
          stock_qty: nextQty,
          stock_value: nextQty * unitCost,
          status,
        });
      }
      return { notification: { status: "success", title: "Đã cập nhật số lượng tồn kho nguyên liệu" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ nguyên liệu bếp",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã nguyên liệu", required: true, mono: true, default: "NL-099" },
          { type: "text", name: "name", label: "Tên nguyên liệu", required: true, max_length: 140 },
          { type: "select", name: "group", label: "Nhóm nguyên liệu", required: true, default: "thit_hai_san", options: INGREDIENT_GROUP_CHOICES },
          { type: "text", name: "unit", label: "Đơn vị tính", required: true, default: "Kilôgam", max_length: 30 },
          { type: "number", name: "stock_qty", label: "Tồn kho hiện tại", required: true, min: 0, max: 10_000, default: 10 },
          { type: "number", name: "min_stock", label: "Ngưỡng báo sắp hết", required: true, min: 0, max: 10_000, default: 5 },
          { type: "money", name: "unit_cost", label: "Đơn giá nhập chuẩn", required: true, currency: "VND", min: 1_000, default: 100_000 },
          { type: "text", name: "supplier_name", label: "Đơn vị cung ứng", required: true, max_length: 140 },
          { type: "textarea", name: "notes", label: "Quy cách bảo quản", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết nguyên liệu",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã kho", mono: true },
          { type: "badge", name: "status", label: "Tình trạng tồn", options: INGREDIENT_STATUS_BADGES },
          { type: "text", name: "name", label: "Tên nguyên liệu" },
          { type: "badge", name: "group", label: "Nhóm nguyên liệu", options: INGREDIENT_GROUP_BADGES },
          { type: "number", name: "stock_qty", label: "Tồn hiện tại" },
          { type: "number", name: "min_stock", label: "Mức tối thiểu" },
          { type: "money", name: "unit_cost", label: "Đơn giá nhập", currency: "VND" },
          { type: "money", name: "stock_value", label: "Tổng giá trị tồn kho", currency: "VND" },
          { type: "text", name: "supplier_name", label: "Đơn vị cung ứng", span: "full" },
          { type: "text", name: "notes", label: "Bảo quản và lưu ý", span: "full" },
        ],
      },
    ],
  },
};
