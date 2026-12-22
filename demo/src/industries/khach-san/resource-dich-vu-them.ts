// Resource `dich-vu-them` (Dịch vụ thêm) for `khach-san`.
import type { DemoResourceSpec } from "../types";
import {
  EXTRA_SERVICE_CATEGORY_BADGES,
  EXTRA_SERVICE_CATEGORY_CHOICES,
  EXTRA_SERVICE_STATUS_BADGES,
  EXTRA_SERVICE_STATUS_CHOICES,
} from "./shared";

export const dichVuThemResource: DemoResourceSpec = {
  slug: "dich-vu-them",
  label: "Dịch vụ thêm",
  singularLabel: "phiếu dịch vụ thêm",
  icon: "layers",
  titleField: "service_name",
  subtitleField: "code",
  belongsTo: {
    "booking.code": { resource: "dat-phong", foreignKey: "booking_id", titleField: "code" },
    "room.name": { resource: "phong", foreignKey: "room_id", titleField: "name" },
    booking_id: { resource: "dat-phong", titleField: "code" },
    room_id: { resource: "phong", titleField: "name" },
  },
  beforeSave: (data) => {
    const qty = Math.max(1, Number(data.quantity ?? 1));
    const unitPrice = Math.max(0, Number(data.unit_price ?? 0));
    return {
      ...data,
      quantity: qty,
      unit_price: unitPrice,
      total_amount: qty * unitPrice,
    };
  },
  canRecord: (record) => {
    const st = String(record.status ?? "");
    return {
      update: st !== "da_tinh_vao_phong",
      delete: st !== "da_tinh_vao_phong",
      view: true,
      actions: {
        "xac-nhan-phuc-vu": st === "cho_phuc_vu",
        "cong-vao-hoa-don-phong": st === "da_phuc_vu",
      },
    };
  },
  table: {
    per_page: 25,
    default_sort: { column: "used_at", direction: "desc" },
    columns: [
      { type: "text", name: "code", label: "Mã phiếu", mono: true, searchable: true, sortable: true },
      { type: "text", name: "booking.code", label: "Mã đặt phòng", mono: true, searchable: true, sortable: true },
      { type: "text", name: "room.name", label: "Phòng", searchable: true, hide_below: "md" },
      { type: "badge", name: "service_category", label: "Nhóm dịch vụ", sortable: true, options: EXTRA_SERVICE_CATEGORY_BADGES, hide_below: "lg" },
      { type: "text", name: "service_name", label: "Tên dịch vụ", searchable: true, sortable: true },
      { type: "number", name: "quantity", label: "Số lượng", sortable: true },
      { type: "money", name: "total_amount", label: "Thành tiền", currency: "VND", sortable: true, summaries: ["sum", "avg"] },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: EXTRA_SERVICE_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "service_category", label: "Nhóm dịch vụ", options: EXTRA_SERVICE_CATEGORY_CHOICES },
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: EXTRA_SERVICE_STATUS_CHOICES },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "xac-nhan-phuc-vu",
        label: "Đã phục vụ khách",
        icon: "check",
        color: "info",
      },
      {
        type: "custom",
        name: "cong-vao-hoa-don-phong",
        label: "Cộng vào hoá đơn phòng",
        icon: "coins",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Cộng khoản dịch vụ này vào tổng hoá đơn của phiếu đặt phòng?",
          confirm_label: "Cộng vào phòng",
        },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "xac-nhan-phuc-vu": ({ record, updateRecord }) => {
      if (record) updateRecord("dich-vu-them", record._key, { status: "da_phuc_vu" });
      return { notification: { status: "info", title: "Đã xác nhận hoàn thành phục vụ dịch vụ thêm" } };
    },
    "cong-vao-hoa-don-phong": ({ record, db, updateRecord }) => {
      if (record) {
        updateRecord("dich-vu-them", record._key, { status: "da_tinh_vao_phong" });
        const booking = db.find("dat-phong", String(record.booking_id ?? ""));
        if (booking) {
          const allExtras = db
            .records("dich-vu-them")
            .filter(
              (s) =>
                String(s.booking_id) === booking._key &&
                (s._key === record._key || s.status === "da_tinh_vao_phong" || s.status === "da_phuc_vu"),
            );
          const extraSum = allExtras.reduce((sum, s) => sum + Number(s.total_amount ?? 0), 0);
          updateRecord("dat-phong", booking._key, {
            extra_service_total: extraSum,
            total_amount: Number(booking.nights ?? 1) * Number(booking.nightly_rate ?? 0) + extraSum,
          });
        }
      }
      return { notification: { status: "success", title: "Đã cộng khoản dịch vụ vào tổng hoá đơn phòng" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Ghi nhận dịch vụ phát sinh",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã phiếu dịch vụ", required: true, mono: true, default: "DV-7199" },
          { type: "select", name: "booking_id", label: "Phiếu đặt phòng", required: true, searchable: true },
          { type: "select", name: "room_id", label: "Phòng lưu trú", required: true, searchable: true },
          { type: "select", name: "service_category", label: "Nhóm dịch vụ", required: true, default: "am_thuc", options: EXTRA_SERVICE_CATEGORY_CHOICES },
          { type: "text", name: "service_name", label: "Tên dịch vụ", required: true, span: "full", max_length: 140 },
          { type: "number", name: "quantity", label: "Số lượng", required: true, min: 1, max: 20, default: 1 },
          { type: "money", name: "unit_price", label: "Đơn giá", required: true, currency: "VND", min: 10_000, default: 250_000 },
          { type: "datetime", name: "used_at", label: "Thời điểm phục vụ", required: true },
          { type: "select", name: "status", label: "Trạng thái", required: true, default: "cho_phuc_vu", options: EXTRA_SERVICE_STATUS_CHOICES },
          { type: "textarea", name: "notes", label: "Ghi chú phục vụ", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết dịch vụ thêm",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã phiếu", mono: true },
          { type: "badge", name: "status", label: "Trạng thái", options: EXTRA_SERVICE_STATUS_BADGES },
          { type: "text", name: "booking.code", label: "Mã đặt phòng", mono: true },
          { type: "text", name: "room.name", label: "Phòng lưu trú" },
          { type: "badge", name: "service_category", label: "Nhóm dịch vụ", options: EXTRA_SERVICE_CATEGORY_BADGES },
          { type: "text", name: "service_name", label: "Tên dịch vụ" },
          { type: "number", name: "quantity", label: "Số lượng" },
          { type: "money", name: "unit_price", label: "Đơn giá", currency: "VND" },
          { type: "money", name: "total_amount", label: "Tổng thành tiền", currency: "VND", in_words: true },
          { type: "date", name: "used_at", label: "Thời điểm sử dụng", format: "datetime" },
          { type: "text", name: "notes", label: "Ghi chú", span: "full" },
        ],
      },
    ],
  },
};
