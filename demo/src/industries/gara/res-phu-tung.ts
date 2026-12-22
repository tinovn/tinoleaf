// Resource declaration for `phu-tung` (Phụ tùng) inside `gara`.
// Guarantees non-negative inventory (`stock_qty >= 0`) and keeps `stock_status` synchronized on every write.
import type { DemoResourceSpec } from "../types";
import {
  computeStockStatus,
  PART_CATEGORY_BADGES,
  PART_CATEGORY_CHOICES,
  STOCK_STATUS_BADGES,
  STOCK_STATUS_CHOICES,
} from "./constants";

export const phuTungResource: DemoResourceSpec = {
  slug: "phu-tung",
  label: "Phụ tùng",
  singularLabel: "phụ tùng",
  icon: "layers",
  titleField: "name",
  subtitleField: "code",
  rowMedia: (record) => ({
    thumbnail:
      typeof record.thumbnail === "string" && record.thumbnail.startsWith("/")
        ? record.thumbnail
        : "/demo/media/service-1.svg",
  }),
  tabFilter: {
    "sap-het": (rec) => Number(rec.stock_qty ?? 0) <= Number(rec.min_stock ?? 0),
    "du-ton": (rec) => Number(rec.stock_qty ?? 0) > Number(rec.min_stock ?? 0),
  },
  validate: (input) => {
    if (Number(input.stock_qty ?? 0) < 0) {
      return {
        stock_qty: ["Số lượng tồn kho không được nhỏ hơn 0."],
      };
    }
    return undefined;
  },
  beforeSave: (data) => {
    const qty = Math.max(0, Math.round(Number(data.stock_qty ?? 0)));
    const minStock = Math.max(0, Math.round(Number(data.min_stock ?? 4)));
    return {
      ...data,
      stock_qty: qty,
      min_stock: minStock,
      stock_status: computeStockStatus(qty, minStock),
    };
  },
  table: {
    reorderable: true,
    per_page: 25,
    csv_export: { filename: "ton-kho-phu-tung.csv", max_rows: 2000 },
    csv_import: {
      max_rows: 300,
      max_kb: 512,
      columns: [
        { name: "code", label: "Mã phụ tùng", required: true },
        { name: "name", label: "Tên phụ tùng", required: true },
        { name: "category", label: "Nhóm phụ tùng", required: true },
        { name: "stock_qty", label: "Tồn kho", required: true },
        { name: "min_stock", label: "Định mức tối thiểu", required: true },
        { name: "unit_price", label: "Đơn giá bán (VND)", required: true },
      ],
    },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "sap-het", label: "Cần nhập thêm", icon: "warning", badge: true, badge_color: "warning" },
      { slug: "du-ton", label: "Đủ tồn kho", icon: "check", badge: true, badge_color: "success" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "image", name: "thumbnail", label: "Hình", rounded: "md" },
      { type: "text", name: "code", label: "Mã phụ tùng", mono: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên phụ tùng", description: "shelf_location", searchable: true, sortable: true },
      { type: "badge", name: "category", label: "Nhóm hàng", sortable: true, options: PART_CATEGORY_BADGES, hide_below: "md" },
      {
        type: "number",
        name: "stock_qty",
        label: "Tồn hiện tại",
        sortable: true,
        summaries: ["sum"],
        editable: { kind: "number", min: 0, max: 10_000 },
      },
      { type: "number", name: "min_stock", label: "Định mức", sortable: true, hide_below: "lg" },
      {
        type: "money",
        name: "unit_price",
        label: "Đơn giá bán",
        currency: "VND",
        sortable: true,
        summaries: ["avg"],
        editable: { kind: "money", min: 0, max: 100_000_000 },
      },
      { type: "badge", name: "stock_status", label: "Tình trạng kho", sortable: true, options: STOCK_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "category", label: "Nhóm hàng", options: PART_CATEGORY_CHOICES },
      { type: "select", name: "stock_status", label: "Tình trạng kho", display: "chips", options: STOCK_STATUS_CHOICES },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "nhap-bo-sung-kho",
        label: "Nhập bổ sung kho",
        icon: "inbox",
        color: "success",
        fields: [
          { type: "number", name: "add_qty", label: "Số lượng nhập thêm", required: true, min: 1, max: 500, default: 10 },
        ],
      },
      { type: "delete" },
    ],
  },
  actions: {
    "nhap-bo-sung-kho": ({ record, data, updateRecord }) => {
      if (record) {
        const addQty = Math.max(1, Math.round(Number(data.add_qty ?? 10)));
        const nextQty = Number(record.stock_qty ?? 0) + addQty;
        const minStock = Number(record.min_stock ?? 4);
        updateRecord("phu-tung", record._key, {
          stock_qty: nextQty,
          stock_status: computeStockStatus(nextQty, minStock),
        });
      }
      return { notification: { status: "success", title: "Đã cập nhật số lượng nhập kho phụ tùng" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin phụ tùng và định mức tồn",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã phụ tùng", required: true, mono: true, default: "PT-099" },
          { type: "text", name: "name", label: "Tên phụ tùng", required: true, max_length: 140 },
          { type: "select", name: "category", label: "Nhóm phụ tùng", required: true, default: "dau_loc", options: PART_CATEGORY_CHOICES },
          { type: "text", name: "shelf_location", label: "Vị trí kệ kho", required: true, default: "Kệ A-1", max_length: 40 },
          { type: "number", name: "stock_qty", label: "Số lượng tồn kho", required: true, min: 0, max: 10_000, default: 12 },
          { type: "number", name: "min_stock", label: "Định mức tồn tối thiểu", required: true, min: 0, max: 1_000, default: 6 },
          { type: "money", name: "unit_price", label: "Đơn giá bán lẻ", required: true, currency: "VND", min: 0, default: 350_000, in_words: true },
          { type: "textarea", name: "notes", label: "Ghi chú tương thích dòng xe", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết mã phụ tùng",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã phụ tùng", mono: true, copyable: true },
          { type: "badge", name: "stock_status", label: "Tình trạng kho", options: STOCK_STATUS_BADGES },
          { type: "text", name: "name", label: "Tên phụ tùng" },
          { type: "badge", name: "category", label: "Nhóm hàng", options: PART_CATEGORY_BADGES },
          { type: "text", name: "shelf_location", label: "Vị trí kệ kho" },
          { type: "number", name: "stock_qty", label: "Tồn kho hiện tại" },
          { type: "number", name: "min_stock", label: "Định mức tối thiểu" },
          { type: "money", name: "unit_price", label: "Đơn giá bán lẻ", currency: "VND", in_words: true },
          { type: "text", name: "notes", label: "Ghi chú", span: "full" },
        ],
      },
    ],
  },
};
