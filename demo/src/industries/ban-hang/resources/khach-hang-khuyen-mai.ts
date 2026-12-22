// Customer (`khach-hang`) and Promotion (`khuyen-mai`) resources for `ban-hang`.
import { maskDemoPhone } from "../../../data";
import type { DemoResourceSpec } from "../../types";
import {
  CUSTOMER_TIER_BADGES,
  ORDER_STATUS_BADGES,
  PROMO_STATUS_BADGES,
} from "./shared";

export const khachHangResource: DemoResourceSpec = {
  slug: "khach-hang",
  label: "Khách hàng",
  singularLabel: "khách hàng",
  icon: "users",
  titleField: "full_name",
  subtitleField: "code",
  maskColumn: {
    phone: maskDemoPhone,
  },
  table: {
    per_page: 25,
    default_sort: { column: "total_spent", direction: "desc" },
    csv_export: { filename: "khach-hang-ban-le.csv", max_rows: 5000, can_export_unmasked: true },
    columns: [
      { type: "text", name: "code", label: "Mã khách hàng", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "full_name", label: "Họ và tên", description: "address", searchable: true, sortable: true },
      { type: "text", name: "phone", label: "Điện thoại", masked: true, copyable: true, searchable: true },
      { type: "badge", name: "tier", label: "Hạng thành viên", sortable: true, options: CUSTOMER_TIER_BADGES },
      { type: "number", name: "order_count", label: "Số đơn mua", suffix: "đơn", sortable: true, hide_below: "md" },
      { type: "number", name: "loyalty_points", label: "Điểm tích luỹ", suffix: "điểm", sortable: true, hide_below: "lg" },
      { type: "money", name: "total_spent", label: "Tổng chi tiêu", currency: "VND", sortable: true, summaries: ["sum", "avg"] },
    ],
    filters: [
      {
        type: "select",
        name: "tier",
        label: "Hạng thành viên",
        display: "chips",
        options: CUSTOMER_TIER_BADGES.map((b) => ({ value: b.value, label: b.label })),
      },
    ],
    actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
    bulk_actions: [{ type: "bulk_delete" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ khách hàng",
        columns: 2,
        fields: [],
        items: [
          {
            type: "fieldset",
            title: "Thông tin liên hệ",
            columns: 2,
            fields: [
              { type: "text", name: "code", label: "Mã khách hàng", required: true, mono: true, default: "KH-1099" },
              { type: "text", name: "full_name", label: "Họ và tên", required: true, max_length: 120 },
              { type: "text", name: "phone", label: "Số điện thoại", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 321" },
              { type: "text", name: "email", label: "Thư điện tử", input: "email", placeholder: "khach.hang@example.com" },
              { type: "text", name: "address", label: "Địa chỉ giao hàng mặc định", span: "full", max_length: 220 },
            ],
          },
        ],
      },
      {
        title: "Chăm sóc và phân hạng",
        aside: true,
        fields: [
          {
            type: "select",
            name: "tier",
            label: "Hạng thành viên",
            required: true,
            default: "dong",
            options: CUSTOMER_TIER_BADGES.map((b) => ({ value: b.value, label: b.label })),
          },
          {
            type: "tags",
            name: "tags",
            label: "Nhãn chăm sóc",
            suggestions: ["Mua định kỳ", "Thích đặt trực tuyến", "Ưu tiên giao sáng", "Khách mua quà"],
            max_items: 6,
          },
          { type: "textarea", name: "notes", label: "Ghi chú sở thích mua sắm", rows: 3, max_length: 260 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin khách hàng",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã khách hàng", mono: true, copyable: true },
          { type: "badge", name: "tier", label: "Hạng thành viên", options: CUSTOMER_TIER_BADGES },
          { type: "text", name: "full_name", label: "Họ và tên" },
          { type: "text", name: "phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "email", label: "Thư điện tử", copyable: true },
          { type: "text", name: "address", label: "Địa chỉ", span: "full" },
        ],
      },
      {
        title: "Lịch sử tích luỹ",
        aside: true,
        entries: [
          { type: "number", name: "order_count", label: "Tổng số đơn thành công", suffix: "đơn" },
          { type: "money", name: "total_spent", label: "Tổng giá trị đã mua", currency: "VND", in_words: true },
          { type: "number", name: "loyalty_points", label: "Điểm thưởng hiện có", suffix: "điểm" },
          { type: "text", name: "notes", label: "Ghi chú", placeholder: "Chưa có ghi chú" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "customer_id",
      schema: {
        name: "lich-su-don-hang",
        kind: "has_many",
        title: "Lịch sử đơn hàng của khách",
        icon: "clipboard",
        resource: { slug: "don-hang", label: "Đơn hàng", singular_label: "đơn hàng" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã đơn", mono: true, sortable: true },
            { type: "date", name: "ordered_at", label: "Ngày đặt", format: "datetime", sortable: true },
            { type: "money", name: "discount_amount", label: "Giảm giá", currency: "VND" },
            { type: "money", name: "total_amount", label: "Thành tiền", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: ORDER_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};

export const khuyenMaiResource: DemoResourceSpec = {
  slug: "khuyen-mai",
  label: "Khuyến mãi",
  singularLabel: "chương trình khuyến mãi",
  icon: "tag",
  titleField: "name",
  subtitleField: "code",
  belongsToMany: {
    category_ids: { resource: "danh-muc", titleField: "name" },
  },
  validate: (input) => {
    const start = typeof input.start_date === "string" ? input.start_date : "";
    const end = typeof input.end_date === "string" ? input.end_date : "";
    if (start && end && end < start) {
      return { end_date: ["Ngày kết thúc phải sau hoặc trùng ngày bắt đầu."] };
    }
    return undefined;
  },
  canRecord: (record) => ({
    update: true,
    delete: record.status !== "dang_chay",
    view: true,
    actions: {
      "kich-hoat-km": record.status === "sap_dien_ra" || record.status === "tam_dung",
      "tam-dung-km": record.status === "dang_chay",
    },
  }),
  table: {
    per_page: 25,
    default_sort: { column: "start_date", direction: "desc" },
    columns: [
      { type: "text", name: "code", label: "Mã ưu đãi", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên chương trình", searchable: true, sortable: true },
      {
        type: "badge",
        name: "discount_type",
        label: "Hình thức giảm",
        options: [
          { value: "percent", label: "Theo phần trăm", color: "info" },
          { value: "fixed", label: "Số tiền cố định", color: "success" },
        ],
      },
      { type: "money", name: "min_order_amount", label: "Đơn tối thiểu", currency: "VND", sortable: true, hide_below: "md" },
      { type: "date", name: "start_date", label: "Bắt đầu", format: "date", sortable: true, hide_below: "lg" },
      { type: "date", name: "end_date", label: "Kết thúc", format: "date", sortable: true },
      { type: "number", name: "used_count", label: "Đã dùng", suffix: "lượt", sortable: true, summaries: ["sum"] },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: PROMO_STATUS_BADGES },
    ],
    filters: [
      {
        type: "select",
        name: "status",
        label: "Trạng thái",
        display: "chips",
        options: PROMO_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
      },
      {
        type: "select",
        name: "discount_type",
        label: "Hình thức giảm",
        options: [
          { value: "percent", label: "Theo phần trăm" },
          { value: "fixed", label: "Số tiền cố định" },
        ],
      },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "kich-hoat-km",
        label: "Kích hoạt áp dụng",
        icon: "check",
        color: "success",
        confirm: { kind: "confirm", title: "Kích hoạt chương trình khuyến mãi này ngay bây giờ?", confirm_label: "Kích hoạt" },
      },
      {
        type: "custom",
        name: "tam-dung-km",
        label: "Tạm dừng chương trình",
        icon: "warning",
        color: "warning",
        confirm: { kind: "confirm", title: "Tạm dừng áp dụng mã khuyến mãi này?", confirm_label: "Tạm dừng" },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "kich-hoat-km": ({ record, updateRecord }) => {
      if (record) updateRecord("khuyen-mai", record._key, { status: "dang_chay" });
      return { notification: { status: "success", title: "Đã kích hoạt chương trình khuyến mãi" } };
    },
    "tam-dung-km": ({ record, updateRecord }) => {
      if (record) updateRecord("khuyen-mai", record._key, { status: "tam_dung" });
      return { notification: { status: "warning", title: "Đã tạm dừng chương trình khuyến mãi" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Cấu hình khuyến mãi",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã ưu đãi", required: true, mono: true, default: "KM-MOI2026" },
          { type: "text", name: "name", label: "Tên chương trình", required: true, max_length: 140 },
          {
            type: "radio",
            name: "discount_type",
            label: "Hình thức giảm giá",
            required: true,
            default: "percent",
            buttons: true,
            options: [
              { value: "percent", label: "Theo phần trăm (%)" },
              { value: "fixed", label: "Tiền cố định (VND)" },
            ],
          },
          { type: "number", name: "discount_value", label: "Mức giảm", required: true, min: 1, default: 10 },
          { type: "money", name: "max_discount", label: "Giảm tối đa", required: true, currency: "VND", min: 0, default: 150_000 },
          { type: "money", name: "min_order_amount", label: "Giá trị đơn tối thiểu", required: true, currency: "VND", min: 0, default: 300_000 },
          { type: "date", name: "start_date", label: "Ngày bắt đầu", required: true },
          { type: "date", name: "end_date", label: "Ngày kết thúc", required: true },
          { type: "number", name: "usage_limit", label: "Giới hạn lượt dùng", required: true, min: 1, default: 200 },
          {
            type: "select",
            name: "status",
            label: "Trạng thái",
            required: true,
            default: "dang_chay",
            options: PROMO_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
          },
          { type: "multi_select", name: "category_ids", label: "Danh mục áp dụng", searchable: true, span: "full" },
          { type: "textarea", name: "description", label: "Điều kiện áp dụng", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin chương trình",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã ưu đãi", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: PROMO_STATUS_BADGES },
          { type: "text", name: "name", label: "Tên chương trình", span: "full" },
          { type: "date", name: "start_date", label: "Ngày bắt đầu", format: "date" },
          { type: "date", name: "end_date", label: "Ngày kết thúc", format: "date" },
          { type: "money", name: "min_order_amount", label: "Đơn tối thiểu", currency: "VND" },
          { type: "money", name: "max_discount", label: "Mức giảm tối đa", currency: "VND" },
          { type: "number", name: "used_count", label: "Số lượt đã áp dụng", suffix: "lượt" },
          { type: "number", name: "usage_limit", label: "Giới hạn tối đa", suffix: "lượt" },
          { type: "text", name: "description", label: "Điều kiện chi tiết", span: "full" },
        ],
      },
    ],
  },
  relations: [
    {
      fieldOnParent: "category_ids",
      schema: {
        name: "danh-muc-ap-dung",
        kind: "belongs_to_many",
        title: "Danh mục sản phẩm được áp dụng",
        icon: "layers",
        resource: { slug: "danh-muc", label: "Danh mục", singular_label: "danh mục" },
        can: { create: false, attach: true, detach: true },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã danh mục", mono: true },
            { type: "text", name: "name", label: "Tên danh mục", searchable: true },
            { type: "number", name: "product_count", label: "Số sản phẩm", suffix: "mẫu" },
          ],
        },
      },
    },
  ],
};
