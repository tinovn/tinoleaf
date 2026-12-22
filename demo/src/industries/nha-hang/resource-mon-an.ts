// Resource `mon-an` (Món) for `nha-hang` with CSV import/export and belongs_to_many ingredients.
import type { DemoResourceSpec } from "../types";
import { DISH_CATEGORY_BADGES, DISH_CATEGORY_CHOICES, INGREDIENT_STATUS_BADGES } from "./shared";

export const monAnResource: DemoResourceSpec = {
  slug: "mon-an",
  label: "Món",
  singularLabel: "món ăn",
  icon: "layers",
  titleField: "name",
  subtitleField: "code",
  belongsToMany: {
    ingredient_ids: { resource: "nguyen-lieu", titleField: "name" },
  },
  rowMedia: (record) => ({
    thumbnail:
      typeof record.thumbnail === "string" && record.thumbnail.startsWith("/")
        ? record.thumbnail
        : "/demo/media/service-1.svg",
  }),
  table: {
    reorderable: true,
    per_page: 25,
    csv_export: { filename: "thuc-don-nha-hang.csv", max_rows: 1000 },
    csv_import: {
      max_rows: 500,
      max_kb: 512,
      columns: [
        { name: "code", label: "Mã món", required: true },
        { name: "name", label: "Tên món", required: true },
        { name: "category", label: "Nhóm món", required: true },
        { name: "prep_minutes", label: "Thời gian chế biến (phút)", required: true },
        { name: "unit_price", label: "Giá bán (VND)", required: true },
      ],
    },
    columns: [
      { type: "image", name: "thumbnail", label: "Ảnh", rounded: "md" },
      { type: "text", name: "code", label: "Mã món", mono: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên món", searchable: true, sortable: true },
      { type: "badge", name: "category", label: "Nhóm món", sortable: true, options: DISH_CATEGORY_BADGES },
      { type: "number", name: "prep_minutes", label: "Ra món", suffix: "phút", sortable: true, hide_below: "lg" },
      {
        type: "money",
        name: "unit_price",
        label: "Giá bán",
        currency: "VND",
        sortable: true,
        summaries: ["avg", "min", "max"],
        editable: { kind: "money", min: 10_000, max: 10_000_000 },
      },
      { type: "toggle", name: "is_signature", label: "Món đặc trưng", sortable: true, hide_below: "md" },
      { type: "toggle", name: "available", label: "Đang phục vụ", sortable: true },
    ],
    filters: [
      { type: "select", name: "category", label: "Nhóm thực đơn", display: "chips", options: DISH_CATEGORY_CHOICES },
      { type: "ternary", name: "available", label: "Tình trạng phục vụ", true_label: "Đang phục vụ", false_label: "Tạm ngưng" },
    ],
    actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin món trong thực đơn",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã món", required: true, mono: true, default: "MA-099" },
          { type: "text", name: "name", label: "Tên món ăn hoặc thức uống", required: true, max_length: 140 },
          { type: "select", name: "category", label: "Nhóm món", required: true, default: "mon_chinh", options: DISH_CATEGORY_CHOICES },
          { type: "number", name: "prep_minutes", label: "Thời gian chế biến", required: true, min: 2, max: 90, default: 15, suffix: "phút" },
          { type: "money", name: "unit_price", label: "Giá bán niêm yết", required: true, currency: "VND", min: 10_000, default: 150_000, in_words: true },
          { type: "money", name: "cost_price", label: "Giá vốn ước tính", required: true, currency: "VND", min: 0, default: 55_000 },
          { type: "toggle", name: "is_signature", label: "Đánh dấu món đặc trưng nhà hàng", default: false },
          { type: "toggle", name: "available", label: "Đang mở phục vụ", default: true },
          { type: "multi_select", name: "ingredient_ids", label: "Nguyên liệu định lượng chính", searchable: true, span: "full" },
          { type: "textarea", name: "description", label: "Mô tả hương vị và cách trình bày", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết món ăn",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã món", mono: true },
          { type: "badge", name: "category", label: "Nhóm món", options: DISH_CATEGORY_BADGES },
          { type: "text", name: "name", label: "Tên món", span: "full" },
          { type: "money", name: "unit_price", label: "Giá bán niêm yết", currency: "VND", in_words: true },
          { type: "money", name: "cost_price", label: "Giá vốn ước tính", currency: "VND" },
          { type: "number", name: "prep_minutes", label: "Thời gian chế biến", suffix: "phút" },
          { type: "boolean", name: "available", label: "Đang phục vụ" },
          { type: "text", name: "description", label: "Mô tả món", span: "full" },
        ],
      },
    ],
  },
  relations: [
    {
      fieldOnParent: "ingredient_ids",
      schema: {
        name: "nguyen-lieu-dinh-luong",
        kind: "belongs_to_many",
        title: "Nguyên liệu chế biến chính",
        icon: "cube",
        resource: { slug: "nguyen-lieu", label: "Nguyên liệu", singular_label: "nguyên liệu" },
        can: { create: false, attach: true, detach: true },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã nguyên liệu", mono: true },
            { type: "text", name: "name", label: "Tên nguyên liệu", searchable: true },
            { type: "number", name: "stock_qty", label: "Tồn kho" },
            { type: "badge", name: "status", label: "Trạng thái", options: INGREDIENT_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
