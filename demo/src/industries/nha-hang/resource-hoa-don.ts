// Resource `hoa-don` (Hoá đơn) for `nha-hang` with repeater dishes and exact total recomputation.
import type { RepeaterItem } from "@renderer/schema";
import { roundVnd } from "../../data";
import type { DemoResourceSpec } from "../types";
import { BILL_STATUS_BADGES, BILL_STATUS_CHOICES, PAYMENT_METHOD_CHOICES, SHIFT_CHOICES } from "./shared";

export const hoaDonResource: DemoResourceSpec = {
  slug: "hoa-don",
  label: "Hoá đơn",
  singularLabel: "hoá đơn",
  icon: "clipboard",
  titleField: "code",
  subtitleField: "table.name",
  belongsTo: {
    "table.name": { resource: "ban", foreignKey: "table_id", titleField: "name" },
    "reservation.code": { resource: "dat-ban", foreignKey: "reservation_id", titleField: "code" },
    table_id: { resource: "ban", titleField: "name" },
    reservation_id: { resource: "dat-ban", titleField: "code" },
  },
  rowUrls: (record, basePath) => ({
    code: `${basePath}/hoa-don/${encodeURIComponent(record._key)}`,
    bill_copy: "/demo/media/tai-lieu-mau.txt",
  }),
  canRecord: (record) => {
    const st = String(record.status ?? "");
    return {
      update: st !== "da_huy",
      delete: st !== "da_thanh_toan",
      view: true,
      actions: {
        "chuyen-thanh-toan": st === "dang_mo",
        "thu-tien-hoa-don": st === "dang_mo" || st === "cho_thanh_toan",
        "huy-hoa-don": st !== "da_thanh_toan" && st !== "da_huy",
      },
    };
  },
  tabFilter: {
    "dang-mo": (r) => r.status === "dang_mo",
    "cho-thanh-toan": (r) => r.status === "cho_thanh_toan",
    "da-thanh-toan": (r) => r.status === "da_thanh_toan",
  },
  beforeSave: (data) => {
    const items = Array.isArray(data.items) ? (data.items as RepeaterItem[]) : [];
    const subtotal = items.reduce((s, it) => s + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0), 0);
    const serviceFee = roundVnd(subtotal * 0.05);
    const discount = Math.max(0, Number(data.discount_amount ?? 0));
    const total = Math.max(0, subtotal + serviceFee - discount);
    return {
      ...data,
      item_count: items.length,
      subtotal,
      service_fee: serviceFee,
      discount_amount: discount,
      total_amount: total,
    };
  },
  table: {
    per_page: 25,
    default_sort: { column: "opened_at", direction: "desc" },
    csv_export: { filename: "hoa-don-nha-hang.csv", max_rows: 5000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "dang-mo", label: "Đang mở bàn", icon: "clock", badge: true, badge_color: "info" },
      { slug: "cho-thanh-toan", label: "Chờ thanh toán", icon: "coins", badge: true, badge_color: "warning" },
      { slug: "da-thanh-toan", label: "Đã thanh toán", icon: "check", badge: true, badge_color: "success" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã hoá đơn", mono: true, link: "page", searchable: true, sortable: true },
      { type: "text", name: "table.name", label: "Bàn phục vụ", searchable: true, sortable: true },
      { type: "date", name: "opened_at", label: "Thời điểm mở", format: "datetime", sortable: true },
      { type: "number", name: "guest_count", label: "Khách", suffix: "khách", sortable: true, hide_below: "lg" },
      { type: "number", name: "item_count", label: "Số món", suffix: "món", sortable: true, hide_below: "md" },
      {
        type: "money",
        name: "total_amount",
        label: "Tổng thanh toán",
        currency: "VND",
        sortable: true,
        summaries: ["sum", "avg"],
      },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: BILL_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: BILL_STATUS_CHOICES },
      { type: "select", name: "shift", label: "Ca phục vụ", options: SHIFT_CHOICES },
      { type: "select", name: "payment_method", label: "Thanh toán", options: PAYMENT_METHOD_CHOICES },
      { type: "date_range", name: "opened_at", label: "Ngày lập hoá đơn", presets: true },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "chuyen-thanh-toan",
        label: "In phiếu tạm tính",
        icon: "clipboard",
        color: "warning",
      },
      {
        type: "custom",
        name: "thu-tien-hoa-don",
        label: "Xác nhận thanh toán",
        icon: "check",
        color: "success",
        fields: [
          { type: "select", name: "payment_method", label: "Phương thức thanh toán", required: true, default: "chuyen_khoan", options: PAYMENT_METHOD_CHOICES },
        ],
      },
      {
        type: "custom",
        name: "huy-hoa-don",
        label: "Huỷ hoá đơn",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Xác nhận huỷ hoá đơn này?",
          confirm_label: "Huỷ hoá đơn",
          min_reason: 8,
        },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "chuyen-thanh-toan": ({ record, updateRecord }) => {
      if (record) updateRecord("hoa-don", record._key, { status: "cho_thanh_toan" });
      return { notification: { status: "info", title: "Đã chuyển hoá đơn sang trạng thái chờ thanh toán" } };
    },
    "thu-tien-hoa-don": ({ record, data, updateRecord }) => {
      if (record) {
        updateRecord("hoa-don", record._key, {
          status: "da_thanh_toan",
          payment_method: typeof data.payment_method === "string" ? data.payment_method : String(record.payment_method ?? "chuyen_khoan"),
        });
        if (record.table_id) updateRecord("ban", String(record.table_id), { status: "can_don" });
      }
      return { notification: { status: "success", title: "Đã thu tiền hoá đơn và chuyển bàn sang cần dọn" } };
    },
    "huy-hoa-don": ({ record, reason, updateRecord }) => {
      if (record) updateRecord("hoa-don", record._key, { status: "da_huy", notes: reason ?? "Huỷ theo yêu cầu quản lý ca." });
      return { notification: { status: "warning", title: "Đã huỷ hoá đơn" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết hoá đơn phục vụ",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã hoá đơn", required: true, mono: true, default: "HD-8199" },
          { type: "select", name: "table_id", label: "Bàn phục vụ", required: true, searchable: true },
          { type: "select", name: "shift", label: "Ca phục vụ", required: true, default: "toi", options: SHIFT_CHOICES },
          { type: "datetime", name: "opened_at", label: "Thời điểm mở bàn", required: true },
          { type: "number", name: "guest_count", label: "Số khách phục vụ", required: true, min: 1, max: 30, default: 4, suffix: "khách" },
          { type: "select", name: "payment_method", label: "Hình thức thanh toán", required: true, default: "chuyen_khoan", options: PAYMENT_METHOD_CHOICES },
          {
            type: "repeater",
            name: "items",
            label: "Danh sách món đã gọi",
            span: "full",
            required: true,
            min_items: 1,
            max_items: 25,
            columns: 4,
            reorderable: true,
            cloneable: true,
            item_key: "item_id",
            item_label: "dish_name",
            add_label: "Thêm món vào hoá đơn",
            fields: [
              { type: "text", name: "dish_name", label: "Tên món", required: true, span: 2 },
              { type: "number", name: "quantity", label: "Số lượng", required: true, min: 1, max: 50, default: 1 },
              { type: "money", name: "unit_price", label: "Đơn giá", required: true, currency: "VND", min: 0, default: 150_000 },
            ],
          },
          { type: "money", name: "discount_amount", label: "Ưu đãi giảm trừ", currency: "VND", min: 0, default: 0 },
          { type: "select", name: "status", label: "Trạng thái hoá đơn", required: true, default: "dang_mo", options: BILL_STATUS_CHOICES },
          { type: "textarea", name: "notes", label: "Ghi chú thu ngân", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin hoá đơn",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã hoá đơn", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: BILL_STATUS_BADGES },
          { type: "text", name: "table.name", label: "Bàn phục vụ" },
          { type: "text", name: "reservation.code", label: "Mã đặt bàn liên kết", placeholder: "Khách vãng lai" },
          { type: "date", name: "opened_at", label: "Thời điểm mở bàn", format: "datetime" },
          { type: "number", name: "guest_count", label: "Số khách", suffix: "khách" },
          { type: "text", name: "notes", label: "Ghi chú", span: "full" },
        ],
      },
      {
        title: "Thanh toán",
        aside: true,
        entries: [
          { type: "money", name: "subtotal", label: "Tiền món ăn và đồ uống", currency: "VND" },
          { type: "money", name: "service_fee", label: "Phí phục vụ (5%)", currency: "VND" },
          { type: "money", name: "discount_amount", label: "Ưu đãi giảm trừ", currency: "VND" },
          { type: "money", name: "total_amount", label: "Tổng cộng thanh toán", currency: "VND", in_words: true },
          { type: "text", name: "bill_copy", label: "Bản sao phiếu tính tiền", link: "download", placeholder: "Tải bản sao mẫu" },
        ],
      },
    ],
  },
};
