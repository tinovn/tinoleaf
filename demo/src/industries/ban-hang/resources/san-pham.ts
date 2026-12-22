// Product (`san-pham`) and Category (`danh-muc`) resources for `ban-hang`.
import type { DemoResourceSpec } from "../../types";
import { PRODUCT_STATUS_BADGES } from "./shared";

export const sanPhamResource: DemoResourceSpec = {
  slug: "san-pham",
  label: "Sản phẩm",
  singularLabel: "sản phẩm",
  icon: "cube",
  titleField: "name",
  subtitleField: "code",
  belongsTo: {
    "category.name": { resource: "danh-muc", foreignKey: "category_id", titleField: "name" },
    category_id: { resource: "danh-muc", titleField: "name" },
  },
  rowMedia: (record) => ({
    thumbnail:
      typeof record.thumbnail === "string" && record.thumbnail.startsWith("/")
        ? record.thumbnail
        : "/demo/media/service-1.svg",
  }),
  beforeSave: (data) => {
    const qty = Math.max(0, Number(data.stock_qty ?? 0));
    const status = qty === 0 ? "ngung_ban" : qty <= 8 ? "sap_het" : String(data.status ?? "dang_ban");
    return { ...data, stock_qty: qty, status };
  },
  validate: (input) => {
    const cost = Number(input.cost_price ?? 0);
    const sale = Number(input.sale_price ?? 0);
    if (sale < cost) {
      return { sale_price: ["Giá bán lẻ không được thấp hơn giá vốn nhập hàng."] };
    }
    return undefined;
  },
  canRecord: (record) => ({
    update: true,
    delete: true,
    view: true,
    actions: {
      "cap-nhat-gia": true,
      "tam-ngung-ban": record.status !== "ngung_ban",
    },
  }),
  table: {
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    csv_export: { filename: "danh-muc-san-pham.csv", max_rows: 2000 },
    csv_import: {
      max_rows: 500,
      max_kb: 512,
      columns: [
        { name: "code", label: "Mã sản phẩm", required: true },
        { name: "name", label: "Tên sản phẩm", required: true },
        { name: "unit", label: "Đơn vị tính", required: true },
        { name: "cost_price", label: "Giá vốn (VND)", required: true },
        { name: "sale_price", label: "Giá bán lẻ (VND)", required: true },
        { name: "stock_qty", label: "Tồn quầy", required: true },
      ],
    },
    columns: [
      { type: "image", name: "thumbnail", label: "Ảnh", rounded: "md" },
      { type: "text", name: "code", label: "Mã sản phẩm", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên sản phẩm", searchable: true, sortable: true },
      { type: "text", name: "category.name", label: "Danh mục", searchable: true, sortable: true, hide_below: "md" },
      { type: "money", name: "cost_price", label: "Giá vốn", currency: "VND", sortable: true, hide_below: "lg" },
      {
        type: "money",
        name: "sale_price",
        label: "Giá bán lẻ",
        currency: "VND",
        sortable: true,
        summaries: ["avg", "min", "max"],
        editable: { kind: "money", min: 0, max: 100_000_000 },
      },
      {
        type: "number",
        name: "stock_qty",
        label: "Tồn quầy",
        sortable: true,
        summaries: ["sum"],
        editable: { kind: "number", min: 0, max: 50_000 },
      },
      { type: "toggle", name: "featured", label: "Nổi bật", sortable: true, hide_below: "lg" },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: PRODUCT_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "category_id", label: "Danh mục", searchable: true },
      {
        type: "select",
        name: "status",
        label: "Trạng thái bán",
        display: "chips",
        options: PRODUCT_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
      },
      { type: "ternary", name: "featured", label: "Sản phẩm nổi bật", true_label: "Nổi bật", false_label: "Thường" },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "cap-nhat-gia",
        label: "Điều chỉnh giá bán",
        icon: "coins",
        color: "info",
        fields: [
          { type: "money", name: "sale_price", label: "Giá bán lẻ mới", required: true, currency: "VND", min: 1000, in_words: true },
        ],
      },
      {
        type: "custom",
        name: "tam-ngung-ban",
        label: "Ngừng kinh doanh",
        icon: "warning",
        color: "warning",
        confirm: { kind: "confirm", title: "Ngừng kinh doanh sản phẩm này tại quầy?", confirm_label: "Ngừng bán" },
      },
      { type: "delete" },
    ],
    bulk_actions: [{ type: "bulk_delete" }],
  },
  actions: {
    "cap-nhat-gia": ({ record, data, updateRecord }) => {
      const nextPrice = Number(data.sale_price ?? 0);
      if (record && nextPrice < Number(record.cost_price ?? 0)) {
        return { errors: { sale_price: ["Giá bán mới không được thấp hơn giá vốn."] } };
      }
      if (record) updateRecord("san-pham", record._key, { sale_price: nextPrice });
      return { notification: { status: "success", title: "Đã cập nhật giá bán sản phẩm" } };
    },
    "tam-ngung-ban": ({ record, updateRecord }) => {
      if (record) updateRecord("san-pham", record._key, { status: "ngung_ban" });
      return { notification: { status: "warning", title: "Đã chuyển sản phẩm sang ngừng kinh doanh" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin sản phẩm",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã sản phẩm", required: true, mono: true, default: "SP-099" },
          { type: "text", name: "name", label: "Tên sản phẩm", required: true, max_length: 140 },
          { type: "select", name: "category_id", label: "Danh mục", required: true, searchable: true },
          { type: "text", name: "unit", label: "Đơn vị tính", required: true, default: "Cái", max_length: 30 },
          { type: "money", name: "cost_price", label: "Giá vốn", required: true, currency: "VND", min: 0, default: 100_000 },
          { type: "money", name: "sale_price", label: "Giá bán lẻ", required: true, currency: "VND", min: 0, default: 180_000, in_words: true },
          { type: "number", name: "stock_qty", label: "Số lượng tồn quầy", required: true, min: 0, default: 20 },
          {
            type: "select",
            name: "status",
            label: "Trạng thái",
            required: true,
            default: "dang_ban",
            options: PRODUCT_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
          },
          { type: "toggle", name: "featured", label: "Hiển thị tại kệ nổi bật", default: false },
          { type: "textarea", name: "description", label: "Mô tả sản phẩm", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ sản phẩm",
        columns: 2,
        entries: [
          { type: "image", name: "thumbnail", label: "Hình minh hoạ" },
          { type: "text", name: "code", label: "Mã sản phẩm", mono: true, copyable: true },
          { type: "text", name: "name", label: "Tên sản phẩm" },
          { type: "text", name: "category.name", label: "Danh mục" },
          { type: "text", name: "unit", label: "Đơn vị tính" },
          { type: "badge", name: "status", label: "Trạng thái", options: PRODUCT_STATUS_BADGES },
          { type: "text", name: "description", label: "Mô tả chi tiết", span: "full" },
        ],
      },
      {
        title: "Giá bán và tồn quầy",
        aside: true,
        entries: [
          { type: "money", name: "cost_price", label: "Giá vốn", currency: "VND" },
          { type: "money", name: "sale_price", label: "Giá bán lẻ", currency: "VND", in_words: true },
          { type: "number", name: "stock_qty", label: "Tồn tại quầy" },
          { type: "boolean", name: "featured", label: "Trưng bày nổi bật" },
        ],
      },
    ],
  },
};

export const danhMucResource: DemoResourceSpec = {
  slug: "danh-muc",
  label: "Danh mục",
  singularLabel: "danh mục",
  icon: "layers",
  titleField: "name",
  subtitleField: "code",
  table: {
    reorderable: true,
    per_page: 25,
    columns: [
      { type: "text", name: "code", label: "Mã danh mục", mono: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên danh mục", searchable: true, sortable: true },
      { type: "number", name: "product_count", label: "Số sản phẩm", suffix: "mẫu", sortable: true, summaries: ["sum"] },
      { type: "toggle", name: "active", label: "Đang hiển thị", sortable: true },
    ],
    filters: [{ type: "ternary", name: "active", label: "Trạng thái hiển thị" }],
    actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin danh mục",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã danh mục", required: true, mono: true, default: "DM-07" },
          { type: "text", name: "name", label: "Tên danh mục", required: true, max_length: 100 },
          { type: "toggle", name: "active", label: "Hiển thị tại quầy", default: true },
          { type: "textarea", name: "description", label: "Mô tả nhóm hàng", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết danh mục",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã danh mục", mono: true },
          { type: "text", name: "name", label: "Tên danh mục" },
          { type: "number", name: "product_count", label: "Số sản phẩm trực thuộc", suffix: "mẫu" },
          { type: "boolean", name: "active", label: "Đang hiển thị" },
          { type: "text", name: "description", label: "Mô tả", span: "full" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "category_id",
      schema: {
        name: "san-pham-trong-danh-muc",
        kind: "has_many",
        title: "Sản phẩm thuộc danh mục",
        icon: "cube",
        resource: { slug: "san-pham", label: "Sản phẩm", singular_label: "sản phẩm" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã sản phẩm", mono: true },
            { type: "text", name: "name", label: "Tên sản phẩm", searchable: true },
            { type: "money", name: "sale_price", label: "Giá bán lẻ", currency: "VND" },
            { type: "number", name: "stock_qty", label: "Tồn quầy" },
            { type: "badge", name: "status", label: "Trạng thái", options: PRODUCT_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
