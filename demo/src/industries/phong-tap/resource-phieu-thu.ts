// Resource `phieu-thu` (Phiếu thu) for `phong-tap` with repeater items and exact totals.
import type { RepeaterItem } from "@renderer/schema";
import type { DemoResourceSpec } from "../types";
import {
  PAYMENT_METHOD_CHOICES,
  RECEIPT_STATUS_BADGES,
  RECEIPT_STATUS_CHOICES,
  RECEIPT_TYPE_BADGES,
  RECEIPT_TYPE_CHOICES,
} from "./shared";

export const phieuThuResource: DemoResourceSpec = {
  slug: "phieu-thu",
  label: "Phiếu thu",
  singularLabel: "phiếu thu",
  icon: "coins",
  titleField: "code",
  subtitleField: "member.name",
  belongsTo: {
    "member.name": { resource: "hoi-vien", foreignKey: "member_id", titleField: "full_name" },
    "plan.name": { resource: "goi-tap", foreignKey: "plan_id", titleField: "name" },
    member_id: { resource: "hoi-vien", titleField: "full_name" },
    plan_id: { resource: "goi-tap", titleField: "name" },
  },
  rowUrls: (record, basePath) => ({
    code: `${basePath}/phieu-thu/${encodeURIComponent(record._key)}`,
    receipt_copy: "/demo/media/tai-lieu-mau.txt",
  }),
  canRecord: (record) => {
    const st = String(record.status ?? "");
    return {
      update: st !== "da_hoan",
      delete: st !== "da_thu",
      view: true,
      actions: {
        "xac-nhan-da-thu": st === "cho_xac_nhan",
        "hoan-tien-phieu": st === "da_thu",
      },
    };
  },
  tabFilter: {
    "da-thu": (r) => r.status === "da_thu",
    "cho-xac-nhan": (r) => r.status === "cho_xac_nhan",
    "gia-han": (r) => r.receipt_type === "gia_han",
  },
  beforeSave: (data) => {
    const items = Array.isArray(data.items) ? (data.items as RepeaterItem[]) : [];
    const subtotal = items.reduce((s, it) => s + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0), 0);
    const discount = Math.max(0, Number(data.discount_amount ?? 0));
    const total = Math.max(0, subtotal - discount);
    return {
      ...data,
      subtotal,
      discount_amount: discount,
      total_amount: total,
    };
  },
  table: {
    per_page: 25,
    default_sort: { column: "issued_at", direction: "desc" },
    csv_export: { filename: "phieu-thu-phong-tap.csv", max_rows: 5000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "da-thu", label: "Đã thu tiền", icon: "check", badge: true, badge_color: "success" },
      { slug: "cho-xac-nhan", label: "Chờ xác nhận", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "gia-han", label: "Phiếu gia hạn", icon: "bolt", badge: true, badge_color: "info" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã phiếu", mono: true, link: "page", searchable: true, sortable: true },
      { type: "text", name: "member.name", label: "Hội viên", searchable: true, sortable: true },
      { type: "text", name: "plan.name", label: "Gói tập", searchable: true, hide_below: "md" },
      { type: "badge", name: "receipt_type", label: "Loại giao dịch", sortable: true, options: RECEIPT_TYPE_BADGES, hide_below: "lg" },
      { type: "date", name: "issued_at", label: "Ngày lập phiếu", format: "datetime", sortable: true },
      { type: "money", name: "total_amount", label: "Thực thu", currency: "VND", sortable: true, summaries: ["sum", "avg"] },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: RECEIPT_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: RECEIPT_STATUS_CHOICES },
      { type: "select", name: "receipt_type", label: "Loại giao dịch", options: RECEIPT_TYPE_CHOICES },
      { type: "select", name: "payment_method", label: "Hình thức thu", options: PAYMENT_METHOD_CHOICES },
      { type: "date_range", name: "issued_at", label: "Ngày lập phiếu", presets: true },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "xac-nhan-da-thu",
        label: "Xác nhận đã nhận tiền",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận giao dịch đã vào tài khoản và hoàn tất phiếu thu?",
          confirm_label: "Xác nhận đã thu",
        },
      },
      {
        type: "custom",
        name: "hoan-tien-phieu",
        label: "Hoàn tiền phiếu thu",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Xác nhận hoàn tiền cho phiếu thu này?",
          confirm_label: "Lưu hoàn tiền",
          min_reason: 8,
        },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "xac-nhan-da-thu": ({ record, updateRecord }) => {
      if (record) updateRecord("phieu-thu", record._key, { status: "da_thu" });
      return { notification: { status: "success", title: "Đã xác nhận thu tiền thành công" } };
    },
    "hoan-tien-phieu": ({ record, reason, updateRecord }) => {
      if (record) updateRecord("phieu-thu", record._key, { status: "da_hoan", notes: reason ?? "Hoàn tiền theo chính sách câu lạc bộ." });
      return { notification: { status: "warning", title: "Đã ghi nhận hoàn tiền cho phiếu thu" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin phiếu thu hội viên",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã phiếu thu", required: true, mono: true, default: "PT-7299" },
          { type: "select", name: "member_id", label: "Hội viên", required: true, searchable: true },
          { type: "select", name: "plan_id", label: "Gói tập áp dụng", required: true, searchable: true },
          { type: "select", name: "receipt_type", label: "Loại giao dịch", required: true, default: "gia_han", options: RECEIPT_TYPE_CHOICES },
          { type: "datetime", name: "issued_at", label: "Thời điểm lập phiếu", required: true },
          { type: "select", name: "payment_method", label: "Phương thức thanh toán", required: true, default: "chuyen_khoan", options: PAYMENT_METHOD_CHOICES },
          {
            type: "repeater",
            name: "items",
            label: "Chi tiết khoản thu",
            span: "full",
            required: true,
            min_items: 1,
            max_items: 10,
            columns: 4,
            reorderable: true,
            cloneable: true,
            item_key: "item_id",
            item_label: "item_name",
            add_label: "Thêm khoản thu",
            fields: [
              { type: "text", name: "item_name", label: "Nội dung khoản thu", required: true, span: 2 },
              { type: "number", name: "quantity", label: "Số lượng", required: true, min: 1, max: 20, default: 1 },
              { type: "money", name: "unit_price", label: "Đơn giá", required: true, currency: "VND", min: 0, default: 1_850_000 },
            ],
          },
          { type: "money", name: "discount_amount", label: "Ưu đãi giảm trừ", currency: "VND", min: 0, default: 0 },
          { type: "select", name: "status", label: "Trạng thái phiếu thu", required: true, default: "da_thu", options: RECEIPT_STATUS_CHOICES },
          { type: "textarea", name: "notes", label: "Ghi chú thu ngân", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết phiếu thu",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã phiếu thu", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: RECEIPT_STATUS_BADGES },
          { type: "text", name: "member.name", label: "Hội viên" },
          { type: "text", name: "plan.name", label: "Gói tập" },
          { type: "badge", name: "receipt_type", label: "Loại giao dịch", options: RECEIPT_TYPE_BADGES },
          { type: "date", name: "issued_at", label: "Thời điểm lập", format: "datetime" },
          { type: "text", name: "notes", label: "Ghi chú", span: "full" },
        ],
      },
      {
        title: "Giá trị thanh toán",
        aside: true,
        entries: [
          { type: "money", name: "subtotal", label: "Tạm tính các khoản", currency: "VND" },
          { type: "money", name: "discount_amount", label: "Ưu đãi giảm trừ", currency: "VND" },
          { type: "money", name: "total_amount", label: "Tổng thực thu", currency: "VND", in_words: true },
          { type: "text", name: "receipt_copy", label: "Biên lai xác nhận mẫu", link: "download", placeholder: "Tải biên lai mẫu" },
        ],
      },
    ],
  },
};
