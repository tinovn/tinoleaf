// Resource declaration for `khach-thue` (Khách thuê) inside `cho-thue-nha`.
import { maskDemoPhone } from "../../data";
import type { DemoResourceSpec } from "../types";
import {
  INVOICE_STATUS_BADGES,
  LEASE_STATUS_BADGES,
  TENANT_STATUS_BADGES,
  TENANT_STATUS_CHOICES,
  ZONE_CHOICES,
} from "./constants";

export const khachThueResource: DemoResourceSpec = {
  slug: "khach-thue",
  label: "Khách thuê",
  singularLabel: "khách thuê",
  icon: "users",
  titleField: "full_name",
  subtitleField: "code",
  maskColumn: {
    phone: maskDemoPhone,
  },
  rowMedia: (record) => ({
    avatar:
      typeof record.avatar === "string" && record.avatar.startsWith("/")
        ? record.avatar
        : "/demo/media/avatar-1.svg",
  }),
  table: {
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    csv_export: { filename: "danh-sach-khach-thue.csv", max_rows: 5000, can_export_unmasked: true },
    columns: [
      { type: "image", name: "avatar", label: "Ảnh", rounded: "full" },
      { type: "text", name: "code", label: "Mã khách", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "full_name", label: "Họ và tên", description: "email", searchable: true, sortable: true },
      { type: "text", name: "phone", label: "Điện thoại", masked: true, copyable: true, searchable: true },
      { type: "date", name: "move_in_date", label: "Ngày dọn vào", format: "date", sortable: true, hide_below: "md" },
      { type: "number", name: "occupants", label: "Số người ở", suffix: "người", sortable: true, summaries: ["sum"], hide_below: "lg" },
      { type: "toggle", name: "has_parking", label: "Gửi xe", sortable: true, hide_below: "md" },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: TENANT_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: TENANT_STATUS_CHOICES },
      { type: "ternary", name: "has_parking", label: "Đăng ký gửi xe", true_label: "Có gửi xe", false_label: "Không gửi xe" },
    ],
    actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
    bulk_actions: [{ type: "bulk_delete" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin khách thuê",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã khách thuê", required: true, mono: true, default: "KT-1199" },
          { type: "text", name: "full_name", label: "Họ và tên", required: true, max_length: 120 },
          { type: "text", name: "phone", label: "Số điện thoại", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 123" },
          { type: "text", name: "email", label: "Thư điện tử", required: true, input: "email", placeholder: "khach.thue@example.com" },
          { type: "text", name: "emergency_contact", label: "Số điện thoại liên hệ khẩn cấp", input: "tel", vn_format: "phone", placeholder: "0900 000 456" },
          { type: "select", name: "zone", label: "Khu vực lưu trú", required: true, default: "khu-trung-tam", options: ZONE_CHOICES },
          { type: "date", name: "move_in_date", label: "Ngày dự kiến dọn vào", required: true, lunar: true },
          { type: "number", name: "occupants", label: "Số người lưu trú", required: true, min: 1, max: 6, default: 1, suffix: "người" },
          { type: "select", name: "status", label: "Trạng thái lưu trú", required: true, default: "dang_luu_tru", options: TENANT_STATUS_CHOICES },
          { type: "toggle", name: "has_parking", label: "Đăng ký thẻ gửi xe hầm", default: true },
          { type: "textarea", name: "notes", label: "Ghi chú yêu cầu riêng", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ khách thuê",
        columns: 2,
        entries: [
          { type: "image", name: "avatar", label: "Ảnh đại diện" },
          { type: "text", name: "code", label: "Mã khách thuê", mono: true, copyable: true },
          { type: "text", name: "full_name", label: "Họ và tên" },
          { type: "badge", name: "status", label: "Trạng thái", options: TENANT_STATUS_BADGES },
          { type: "text", name: "phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "email", label: "Thư điện tử", copyable: true },
          { type: "text", name: "emergency_contact", label: "Liên hệ khẩn cấp", copyable: true },
          { type: "date", name: "move_in_date", label: "Ngày dọn vào", format: "date", lunar: true },
          { type: "number", name: "occupants", label: "Số người lưu trú", suffix: "người" },
          { type: "boolean", name: "has_parking", label: "Thẻ gửi xe" },
          { type: "text", name: "notes", label: "Ghi chú", span: "full", placeholder: "Không có ghi chú" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "tenant_id",
      schema: {
        name: "hop-dong-cua-khach",
        kind: "has_many",
        title: "Hợp đồng thuê của khách",
        icon: "doc",
        resource: { slug: "hop-dong-thue", label: "Hợp đồng thuê", singular_label: "hợp đồng thuê" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã hợp đồng", mono: true },
            { type: "date", name: "start_date", label: "Ngày bắt đầu", format: "date" },
            { type: "date", name: "end_date", label: "Ngày hết hạn", format: "date" },
            { type: "money", name: "monthly_rent", label: "Tiền thuê tháng", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: LEASE_STATUS_BADGES },
          ],
        },
      },
    },
    {
      foreignKey: "tenant_id",
      hiddenOnEdit: true,
      schema: {
        name: "hoa-don-cua-khach",
        kind: "has_many",
        title: "Lịch sử hoá đơn hằng tháng",
        icon: "coins",
        resource: { slug: "hoa-don-thang", label: "Hoá đơn hằng tháng", singular_label: "hoá đơn" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã hoá đơn", mono: true },
            { type: "text", name: "billing_month", label: "Kỳ thu", mono: true },
            { type: "money", name: "total_amount", label: "Tổng cộng", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: INVOICE_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
