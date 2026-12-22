// Resource declaration for `toa-nha` (Toà nhà) inside `cho-thue-nha`.
import type { DemoResourceSpec } from "../types";
import { UNIT_STATUS_BADGES, UNIT_TYPE_BADGES, ZONE_BADGES, ZONE_CHOICES } from "./constants";

export const toaNhaResource: DemoResourceSpec = {
  slug: "toa-nha",
  label: "Toà nhà",
  singularLabel: "toà nhà",
  icon: "blocks",
  titleField: "name",
  subtitleField: "code",
  rowMedia: (record) => ({
    thumbnail:
      typeof record.thumbnail === "string" && record.thumbnail.startsWith("/")
        ? record.thumbnail
        : "/demo/media/service-1.svg",
  }),
  table: {
    reorderable: true,
    per_page: 25,
    csv_export: { filename: "danh-sach-toa-nha.csv", max_rows: 500 },
    columns: [
      { type: "image", name: "thumbnail", label: "Hình", rounded: "md" },
      { type: "text", name: "code", label: "Mã toà nhà", mono: true, sortable: true, searchable: true },
      { type: "text", name: "name", label: "Tên toà nhà", description: "address", sortable: true, searchable: true },
      { type: "badge", name: "zone", label: "Khu vực", sortable: true, options: ZONE_BADGES },
      { type: "number", name: "total_units", label: "Tổng căn", suffix: "căn", sortable: true, summaries: ["sum"] },
      { type: "number", name: "occupied_units", label: "Đang thuê", suffix: "căn", sortable: true, summaries: ["sum"] },
      { type: "number", name: "occupancy_rate", label: "Lấp đầy", suffix: "%", sortable: true, summaries: ["avg"] },
      { type: "money", name: "service_fee", label: "Phí quản lý chuẩn", currency: "VND", sortable: true, hide_below: "lg" },
      { type: "toggle", name: "active", label: "Đang vận hành", sortable: true, hide_below: "md" },
    ],
    filters: [
      { type: "select", name: "zone", label: "Khu vực", options: ZONE_CHOICES },
      { type: "ternary", name: "active", label: "Trạng thái vận hành" },
    ],
    actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin toà nhà",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã toà nhà", required: true, mono: true, default: "TN-09" },
          { type: "text", name: "name", label: "Tên toà nhà", required: true, max_length: 120 },
          { type: "select", name: "zone", label: "Khu vực vận hành", required: true, default: "khu-trung-tam", options: ZONE_CHOICES },
          { type: "number", name: "floors", label: "Số tầng", required: true, min: 1, max: 50, default: 7, suffix: "tầng" },
          { type: "money", name: "service_fee", label: "Phí quản lý hằng tháng", required: true, currency: "VND", min: 0, default: 300_000 },
          { type: "text", name: "manager_name", label: "Quản lý toà nhà", required: true, max_length: 100 },
          { type: "text", name: "manager_phone", label: "Điện thoại quản lý", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 123" },
          { type: "toggle", name: "active", label: "Đang vận hành", default: true },
          { type: "text", name: "address", label: "Địa chỉ toà nhà", required: true, span: "full", max_length: 200 },
          { type: "textarea", name: "notes", label: "Tiện ích và quy định chung", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ toà nhà",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã toà nhà", mono: true, copyable: true },
          { type: "text", name: "name", label: "Tên toà nhà" },
          { type: "badge", name: "zone", label: "Khu vực", options: ZONE_BADGES },
          { type: "number", name: "floors", label: "Quy mô tầng", suffix: "tầng" },
          { type: "number", name: "total_units", label: "Tổng số căn hộ", suffix: "căn" },
          { type: "number", name: "occupied_units", label: "Căn đang cho thuê", suffix: "căn" },
          { type: "number", name: "occupancy_rate", label: "Tỉ lệ lấp đầy", suffix: "%" },
          { type: "money", name: "service_fee", label: "Phí quản lý chuẩn", currency: "VND" },
          { type: "text", name: "manager_name", label: "Quản lý vận hành" },
          { type: "text", name: "manager_phone", label: "Điện thoại trực", copyable: true },
          { type: "text", name: "address", label: "Địa chỉ", span: "full" },
          { type: "text", name: "notes", label: "Ghi chú tiện ích", span: "full" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "building_id",
      schema: {
        name: "can-ho-trong-toa-nha",
        kind: "has_many",
        title: "Danh sách căn hộ thuộc toà nhà",
        icon: "key",
        resource: { slug: "can-ho", label: "Căn hộ", singular_label: "căn hộ" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã căn", mono: true },
            { type: "text", name: "name", label: "Căn hộ", searchable: true },
            { type: "badge", name: "unit_type", label: "Loại căn", options: UNIT_TYPE_BADGES },
            { type: "number", name: "area_sqm", label: "Diện tích", suffix: "m2" },
            { type: "money", name: "monthly_rent", label: "Giá thuê", currency: "VND" },
            { type: "badge", name: "status", label: "Tình trạng", options: UNIT_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
