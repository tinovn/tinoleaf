// Resource declaration for `can-ho` (Căn hộ) inside `cho-thue-nha`.
import type { DemoResourceSpec } from "../types";
import {
  UNIT_STATUS_BADGES,
  UNIT_STATUS_CHOICES,
  UNIT_TYPE_BADGES,
  UNIT_TYPE_CHOICES,
} from "./constants";

export const canHoResource: DemoResourceSpec = {
  slug: "can-ho",
  label: "Căn hộ",
  singularLabel: "căn hộ",
  icon: "key",
  titleField: "name",
  subtitleField: "code",
  belongsTo: {
    "building.name": { resource: "toa-nha", foreignKey: "building_id", titleField: "name" },
    building_id: { resource: "toa-nha", titleField: "name" },
  },
  canRecord: (record) => {
    const status = String(record.status ?? "");
    return {
      update: true,
      delete: status !== "dang_thue",
      view: true,
      actions: {
        "chuyen-bao-tri": status === "con_trong",
        "mo-cho-thue": status === "bao_tri",
      },
    };
  },
  tabFilter: {
    "con-trong": (rec) => rec.status === "con_trong",
    "dang-thue": (rec) => rec.status === "dang_thue",
    "bao-tri": (rec) => rec.status === "bao_tri",
  },
  beforeSave: (data, { db }) => {
    const bld = db.find("toa-nha", String(data.building_id ?? ""));
    return {
      ...data,
      zone: String(bld?.zone ?? data.zone ?? "khu-trung-tam"),
    };
  },
  table: {
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    csv_export: { filename: "danh-muc-can-ho.csv", max_rows: 2000 },
    csv_import: {
      max_rows: 200,
      max_kb: 256,
      columns: [
        { name: "code", label: "Mã căn hộ", required: true },
        { name: "name", label: "Tên căn hộ", required: true },
        { name: "building_id", label: "Mã toà nhà", required: true },
        { name: "floor", label: "Tầng", required: true },
        { name: "area_sqm", label: "Diện tích (m2)", required: true },
        { name: "monthly_rent", label: "Giá thuê tháng (VND)", required: true },
      ],
    },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "con-trong", label: "Còn trống", icon: "key", badge: true, badge_color: "info" },
      { slug: "dang-thue", label: "Đang cho thuê", icon: "check", badge: true, badge_color: "success" },
      { slug: "bao-tri", label: "Đang bảo trì", icon: "sliders", badge: true, badge_color: "warning" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã căn", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Căn hộ", searchable: true, sortable: true },
      { type: "text", name: "building.name", label: "Toà nhà", searchable: true, sortable: true },
      { type: "number", name: "floor", label: "Tầng", sortable: true, hide_below: "md" },
      { type: "badge", name: "unit_type", label: "Loại căn", sortable: true, options: UNIT_TYPE_BADGES, hide_below: "lg" },
      { type: "number", name: "area_sqm", label: "Diện tích", suffix: "m2", sortable: true, summaries: ["avg"], hide_below: "md" },
      {
        type: "money",
        name: "monthly_rent",
        label: "Giá thuê niêm yết",
        currency: "VND",
        sortable: true,
        summaries: ["sum", "avg"],
        editable: { kind: "money", min: 2_000_000, max: 100_000_000 },
      },
      { type: "toggle", name: "furnished", label: "Đủ nội thất", sortable: true, hide_below: "lg" },
      { type: "badge", name: "status", label: "Tình trạng", sortable: true, options: UNIT_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "status", label: "Tình trạng", display: "chips", options: UNIT_STATUS_CHOICES },
      { type: "select", name: "building_id", label: "Toà nhà", searchable: true },
      { type: "select", name: "unit_type", label: "Loại căn hộ", options: UNIT_TYPE_CHOICES },
      { type: "ternary", name: "furnished", label: "Nội thất", true_label: "Đủ nội thất", false_label: "Cơ bản" },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "chuyen-bao-tri",
        label: "Chuyển sang bảo trì",
        icon: "sliders",
        color: "warning",
        confirm: {
          kind: "reason",
          title: "Chuyển căn hộ sang trạng thái đang bảo trì?",
          min_reason: 8,
          confirm_label: "Xác nhận bảo trì",
        },
      },
      {
        type: "custom",
        name: "mo-cho-thue",
        label: "Hoàn tất bảo trì",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Đánh dấu căn hộ đã hoàn tất bảo trì và sẵn sàng cho thuê?",
          confirm_label: "Mở cho thuê",
        },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "chuyen-bao-tri": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("can-ho", record._key, {
          status: "bao_tri",
          notes: `Đang bảo trì: ${reason ?? "Kiểm tra hệ thống điện nước."}`,
        });
      }
      return { notification: { status: "warning", title: "Đã chuyển căn hộ sang trạng thái bảo trì" } };
    },
    "mo-cho-thue": ({ record, updateRecord }) => {
      if (record) {
        updateRecord("can-ho", record._key, {
          status: "con_trong",
          notes: "Đã nghiệm thu bảo trì, sẵn sàng bàn giao cho khách thuê mới.",
        });
      }
      return { notification: { status: "success", title: "Căn hộ đã sẵn sàng cho thuê" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông số căn hộ",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã căn hộ", required: true, mono: true, default: "LS-801" },
          { type: "text", name: "name", label: "Tên hiển thị căn hộ", required: true, max_length: 100 },
          { type: "select", name: "building_id", label: "Thuộc toà nhà", required: true, searchable: true },
          { type: "number", name: "floor", label: "Tầng", required: true, min: 1, max: 50, default: 3 },
          { type: "select", name: "unit_type", label: "Loại căn hộ", required: true, default: "mot_phong_ngu", options: UNIT_TYPE_CHOICES },
          { type: "number", name: "area_sqm", label: "Diện tích sử dụng", required: true, min: 15, max: 250, default: 42, suffix: "m2" },
          { type: "money", name: "monthly_rent", label: "Giá thuê niêm yết tháng", required: true, currency: "VND", min: 2_000_000, default: 8_500_000, in_words: true },
          { type: "select", name: "status", label: "Tình trạng căn hộ", required: true, default: "con_trong", options: UNIT_STATUS_CHOICES },
          { type: "toggle", name: "furnished", label: "Trang bị đầy đủ nội thất", default: true },
          { type: "textarea", name: "notes", label: "Mô tả hiện trạng và thiết bị", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết căn hộ",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã căn hộ", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Tình trạng", options: UNIT_STATUS_BADGES },
          { type: "text", name: "name", label: "Tên căn hộ" },
          { type: "text", name: "building.name", label: "Toà nhà" },
          { type: "number", name: "floor", label: "Vị trí tầng" },
          { type: "badge", name: "unit_type", label: "Loại căn", options: UNIT_TYPE_BADGES },
          { type: "number", name: "area_sqm", label: "Diện tích", suffix: "m2" },
          { type: "money", name: "monthly_rent", label: "Giá thuê niêm yết", currency: "VND", in_words: true },
          { type: "boolean", name: "furnished", label: "Đủ nội thất", true_label: "Đủ nội thất", false_label: "Nội thất cơ bản" },
          { type: "text", name: "notes", label: "Ghi chú hiện trạng", span: "full" },
        ],
      },
    ],
  },
};
