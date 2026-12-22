// Resource declaration for `xe-khach` (Xe của khách) inside `gara`.
import { maskDemoPhone } from "../../data";
import type { DemoResourceSpec } from "../types";
import {
  BOOKING_STATUS_BADGES,
  FUEL_TYPE_BADGES,
  FUEL_TYPE_CHOICES,
  REPAIR_STATUS_BADGES,
  SERVICE_GROUP_BADGES,
} from "./constants";

export const xeKhachResource: DemoResourceSpec = {
  slug: "xe-khach",
  label: "Xe của khách",
  singularLabel: "xe của khách",
  icon: "cube",
  titleField: "plate_code",
  subtitleField: "model_name",
  maskColumn: {
    owner_phone: maskDemoPhone,
  },
  table: {
    per_page: 25,
    default_sort: { column: "plate_code", direction: "asc" },
    csv_export: { filename: "ho-so-xe-khach-hang.csv", max_rows: 5000, can_export_unmasked: true },
    columns: [
      { type: "text", name: "plate_code", label: "Biển số mẫu", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "model_name", label: "Dòng xe", description: "color_name", searchable: true, sortable: true },
      { type: "text", name: "owner_name", label: "Chủ xe", searchable: true, sortable: true },
      { type: "text", name: "owner_phone", label: "Điện thoại", masked: true, copyable: true, hide_below: "md" },
      { type: "number", name: "model_year", label: "Đời xe", sortable: true, hide_below: "lg" },
      { type: "badge", name: "fuel_type", label: "Nhiên liệu", sortable: true, options: FUEL_TYPE_BADGES, hide_below: "md" },
      { type: "number", name: "odometer_km", label: "Số km hiện tại", suffix: "km", sortable: true, summaries: ["avg"] },
      { type: "date", name: "last_service_date", label: "Bảo dưỡng gần nhất", format: "date", sortable: true, hide_below: "lg" },
    ],
    filters: [
      { type: "select", name: "fuel_type", label: "Loại nhiên liệu", display: "chips", options: FUEL_TYPE_CHOICES },
      { type: "date_range", name: "last_service_date", label: "Ngày bảo dưỡng gần nhất", presets: true },
    ],
    actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
    bulk_actions: [{ type: "bulk_delete" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ phương tiện và chủ xe",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã hồ sơ xe", required: true, mono: true, default: "XE-1099" },
          { type: "text", name: "plate_code", label: "Biển số mẫu", required: true, mono: true, default: "XE-MAU-099", max_length: 24 },
          { type: "text", name: "model_name", label: "Dòng xe", required: true, max_length: 100 },
          { type: "text", name: "color_name", label: "Màu sơn", required: true, default: "Trắng ngọc", max_length: 40 },
          { type: "number", name: "model_year", label: "Năm sản xuất", required: true, min: 2005, max: 2027, default: 2023 },
          { type: "select", name: "fuel_type", label: "Loại nhiên liệu", required: true, default: "xang", options: FUEL_TYPE_CHOICES },
          { type: "number", name: "odometer_km", label: "Số công tơ mét", required: true, min: 0, max: 999_999, default: 25_000, suffix: "km" },
          { type: "date", name: "last_service_date", label: "Ngày bảo dưỡng gần nhất", required: true },
          { type: "text", name: "owner_name", label: "Họ tên chủ xe", required: true, max_length: 120 },
          { type: "text", name: "owner_phone", label: "Điện thoại chủ xe", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 123" },
          { type: "text", name: "owner_email", label: "Thư điện tử chủ xe", input: "email", placeholder: "chu.xe@example.com" },
          { type: "textarea", name: "notes", label: "Lưu ý kỹ thuật của xe", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin phương tiện",
        columns: 2,
        entries: [
          { type: "text", name: "plate_code", label: "Biển số mẫu", mono: true, copyable: true },
          { type: "text", name: "code", label: "Mã hồ sơ xe", mono: true },
          { type: "text", name: "model_name", label: "Dòng xe" },
          { type: "text", name: "color_name", label: "Màu sơn" },
          { type: "number", name: "model_year", label: "Đời xe" },
          { type: "badge", name: "fuel_type", label: "Nhiên liệu", options: FUEL_TYPE_BADGES },
          { type: "number", name: "odometer_km", label: "Số km hiện tại", suffix: "km" },
          { type: "date", name: "last_service_date", label: "Bảo dưỡng gần nhất", format: "date", lunar: true },
          { type: "text", name: "owner_name", label: "Chủ xe" },
          { type: "text", name: "owner_phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "owner_email", label: "Thư điện tử", copyable: true },
          { type: "text", name: "notes", label: "Ghi chú kỹ thuật", span: "full", placeholder: "Không có lưu ý đặc biệt" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "vehicle_id",
      schema: {
        name: "lich-su-sua-chua",
        kind: "has_many",
        title: "Lịch sử phiếu sửa chữa của xe",
        icon: "clipboard",
        resource: { slug: "phieu-sua-chua", label: "Phiếu sửa chữa", singular_label: "phiếu sửa chữa" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã phiếu", mono: true },
            { type: "badge", name: "service_group", label: "Nhóm dịch vụ", options: SERVICE_GROUP_BADGES },
            { type: "date", name: "received_at", label: "Ngày tiếp nhận", format: "datetime" },
            { type: "money", name: "total_amount", label: "Tổng chi phí", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: REPAIR_STATUS_BADGES },
          ],
        },
      },
    },
    {
      foreignKey: "vehicle_id",
      hiddenOnEdit: true,
      schema: {
        name: "lich-hen-cua-xe",
        kind: "has_many",
        title: "Lịch hẹn bảo dưỡng của xe",
        icon: "calendar",
        resource: { slug: "lich-hen-gara", label: "Lịch hẹn", singular_label: "lịch hẹn" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã lịch hẹn", mono: true },
            { type: "date", name: "scheduled_at", label: "Thời gian hẹn", format: "datetime" },
            { type: "money", name: "estimated_cost", label: "Dự kiến chi phí", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: BOOKING_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
