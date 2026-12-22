// Resource declaration for `tho-sua` (Thợ) inside `gara`.
import type { DemoResourceSpec } from "../types";
import {
  MECHANIC_LEVEL_BADGES,
  MECHANIC_LEVEL_CHOICES,
  REPAIR_STATUS_BADGES,
  SERVICE_GROUP_BADGES,
  SERVICE_GROUP_CHOICES,
} from "./constants";

export const thoSuaResource: DemoResourceSpec = {
  slug: "tho-sua",
  label: "Thợ",
  singularLabel: "thợ sửa chữa",
  icon: "user",
  titleField: "full_name",
  subtitleField: "code",
  rowMedia: (record) => ({
    avatar:
      typeof record.avatar === "string" && record.avatar.startsWith("/")
        ? record.avatar
        : "/demo/media/avatar-1.svg",
  }),
  table: {
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    columns: [
      { type: "image", name: "avatar", label: "Ảnh", rounded: "full" },
      { type: "text", name: "code", label: "Mã thợ", mono: true, sortable: true, searchable: true },
      { type: "text", name: "full_name", label: "Họ và tên", sortable: true, searchable: true },
      { type: "badge", name: "specialty", label: "Chuyên môn", sortable: true, options: SERVICE_GROUP_BADGES },
      { type: "badge", name: "level", label: "Tay nghề", sortable: true, options: MECHANIC_LEVEL_BADGES, hide_below: "md" },
      { type: "text", name: "phone", label: "Điện thoại nội bộ", copyable: true, hide_below: "lg" },
      { type: "number", name: "experience_years", label: "Kinh nghiệm", suffix: "năm", sortable: true, hide_below: "lg" },
      { type: "number", name: "active_jobs", label: "Xe đang phụ trách", suffix: "xe", sortable: true, summaries: ["sum"] },
      { type: "toggle", name: "available", label: "Sẵn sàng nhận xe", sortable: true },
    ],
    filters: [
      { type: "select", name: "specialty", label: "Chuyên môn", options: SERVICE_GROUP_CHOICES },
      { type: "select", name: "level", label: "Tay nghề", options: MECHANIC_LEVEL_CHOICES },
      { type: "ternary", name: "available", label: "Trạng thái nhận việc", true_label: "Đang trực xưởng", false_label: "Nghỉ ca" },
    ],
    actions: [{ type: "view" }, { type: "edit" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ thợ kỹ thuật",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã thợ", required: true, mono: true, default: "THO-15" },
          { type: "text", name: "full_name", label: "Họ và tên", required: true, max_length: 120 },
          { type: "select", name: "specialty", label: "Chuyên môn chính", required: true, default: "bao_duong", options: SERVICE_GROUP_CHOICES },
          { type: "select", name: "level", label: "Cấp bậc tay nghề", required: true, default: "tho_chinh", options: MECHANIC_LEVEL_CHOICES },
          { type: "number", name: "experience_years", label: "Số năm kinh nghiệm", required: true, min: 1, max: 40, default: 5, suffix: "năm" },
          { type: "toggle", name: "available", label: "Đang trực xưởng nhận xe", default: true },
          { type: "text", name: "phone", label: "Điện thoại liên hệ", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 123" },
          { type: "text", name: "email", label: "Thư điện tử", required: true, input: "email", placeholder: "tho.ky.thuat@example.com" },
          { type: "textarea", name: "notes", label: "Ghi chú chuyên môn", span: "full", rows: 2 },
          { type: "json", name: "shift_json", label: "Lịch trực cầu nâng (JSON)", span: "full", rows: 5 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin thợ sửa chữa",
        columns: 2,
        entries: [
          { type: "image", name: "avatar", label: "Ảnh hồ sơ" },
          { type: "text", name: "code", label: "Mã thợ", mono: true, copyable: true },
          { type: "text", name: "full_name", label: "Họ và tên" },
          { type: "badge", name: "specialty", label: "Chuyên môn", options: SERVICE_GROUP_BADGES },
          { type: "badge", name: "level", label: "Tay nghề", options: MECHANIC_LEVEL_BADGES },
          { type: "number", name: "experience_years", label: "Thâm niên", suffix: "năm" },
          { type: "number", name: "active_jobs", label: "Xe đang phụ trách", suffix: "xe" },
          { type: "text", name: "phone", label: "Điện thoại", copyable: true },
          { type: "text", name: "email", label: "Thư điện tử", copyable: true },
          { type: "boolean", name: "available", label: "Đang trực xưởng" },
          { type: "text", name: "notes", label: "Ghi chú", span: "full" },
          { type: "json", name: "shift_json", label: "Lịch trực cầu nâng (JSON)", span: "full" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "mechanic_id",
      schema: {
        name: "phieu-sua-phu-trach",
        kind: "has_many",
        title: "Phiếu sửa chữa đang và đã phụ trách",
        icon: "clipboard",
        resource: { slug: "phieu-sua-chua", label: "Phiếu sửa chữa", singular_label: "phiếu sửa chữa" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã phiếu", mono: true },
            { type: "text", name: "bay_name", label: "Cầu nâng" },
            { type: "date", name: "received_at", label: "Tiếp nhận", format: "datetime" },
            { type: "money", name: "total_amount", label: "Tổng chi phí", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: REPAIR_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
