// Resource `khach-luu-tru` (Khách lưu trú) for `khach-san`.
import { maskDemoPhone } from "../../data";
import type { DemoResourceSpec } from "../types";
import { BOOKING_STATUS_BADGES, LOYALTY_TIER_BADGES, LOYALTY_TIER_CHOICES } from "./shared";

export const khachLuuTruResource: DemoResourceSpec = {
  slug: "khach-luu-tru",
  label: "Khách lưu trú",
  singularLabel: "khách lưu trú",
  icon: "users",
  titleField: "full_name",
  subtitleField: "code",
  maskColumn: {
    phone: maskDemoPhone,
  },
  table: {
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    csv_export: { filename: "ho-so-khach-luu-tru.csv", max_rows: 5000, can_export_unmasked: true },
    columns: [
      { type: "text", name: "code", label: "Mã khách", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "full_name", label: "Họ và tên", description: "email", searchable: true, sortable: true },
      { type: "text", name: "phone", label: "Điện thoại", masked: true, copyable: true, searchable: true },
      { type: "text", name: "nationality", label: "Quốc tịch", searchable: true, sortable: true, hide_below: "md" },
      { type: "badge", name: "loyalty_tier", label: "Hạng thành viên", sortable: true, options: LOYALTY_TIER_BADGES },
      { type: "number", name: "total_stays", label: "Số lần lưu trú", suffix: "lần", sortable: true, summaries: ["sum", "avg"] },
    ],
    filters: [
      { type: "select", name: "loyalty_tier", label: "Hạng thành viên", display: "chips", options: LOYALTY_TIER_CHOICES },
    ],
    actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
    bulk_actions: [{ type: "bulk_delete" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ khách lưu trú",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã khách hàng", required: true, mono: true, default: "KH-3199" },
          { type: "text", name: "full_name", label: "Họ và tên", required: true, max_length: 120 },
          { type: "text", name: "phone", label: "Số điện thoại", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 123" },
          { type: "text", name: "email", label: "Thư điện tử", required: true, input: "email", placeholder: "khach.hang@example.com" },
          { type: "text", name: "nationality", label: "Quốc tịch", required: true, default: "Việt Nam", max_length: 60 },
          { type: "select", name: "loyalty_tier", label: "Hạng thành viên", required: true, default: "moi", options: LOYALTY_TIER_CHOICES },
          { type: "text", name: "address", label: "Địa chỉ liên hệ", span: "full", max_length: 200 },
          {
            type: "tags",
            name: "preferences",
            label: "Sở thích lưu trú",
            span: "full",
            suggestions: ["Tầng cao yên tĩnh", "Gối mềm", "Không hút thuốc", "Nhận phòng sớm", "Trả phòng muộn"],
            max_items: 6,
          },
          { type: "textarea", name: "notes", label: "Ghi chú chăm sóc khách hàng", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin khách lưu trú",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã khách", mono: true, copyable: true },
          { type: "badge", name: "loyalty_tier", label: "Hạng thành viên", options: LOYALTY_TIER_BADGES },
          { type: "text", name: "full_name", label: "Họ và tên" },
          { type: "text", name: "nationality", label: "Quốc tịch" },
          { type: "text", name: "phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "email", label: "Thư điện tử", copyable: true },
          { type: "number", name: "total_stays", label: "Tổng số kỳ lưu trú", suffix: "lần" },
          { type: "text", name: "address", label: "Địa chỉ", span: "full" },
          { type: "text", name: "notes", label: "Ghi chú chăm sóc", span: "full", placeholder: "Chưa có ghi chú" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "guest_id",
      schema: {
        name: "lich-su-luu-tru",
        kind: "has_many",
        title: "Lịch sử đặt phòng của khách",
        icon: "calendar",
        resource: { slug: "dat-phong", label: "Đặt phòng", singular_label: "phiếu đặt phòng" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã đặt phòng", mono: true },
            { type: "text", name: "room.name", label: "Phòng nghỉ" },
            { type: "date", name: "check_in_date", label: "Nhận phòng", format: "date" },
            { type: "date", name: "check_out_date", label: "Trả phòng", format: "date" },
            { type: "money", name: "total_amount", label: "Tổng hoá đơn", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: BOOKING_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
