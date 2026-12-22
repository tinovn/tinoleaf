// Resource `goi-tap` (Gói tập) for `phong-tap`.
import type { DemoResourceSpec } from "../types";
import { MEMBER_STATUS_BADGES, PLAN_CATEGORY_BADGES, PLAN_CATEGORY_CHOICES } from "./shared";

export const goiTapResource: DemoResourceSpec = {
  slug: "goi-tap",
  label: "Gói tập",
  singularLabel: "gói tập",
  icon: "layers",
  titleField: "name",
  subtitleField: "code",
  table: {
    reorderable: true,
    per_page: 25,
    csv_export: { filename: "danh-muc-goi-tap.csv", max_rows: 500 },
    csv_import: {
      max_rows: 200,
      max_kb: 512,
      columns: [
        { name: "code", label: "Mã gói", required: true },
        { name: "name", label: "Tên gói tập", required: true },
        { name: "category", label: "Nhóm gói", required: true },
        { name: "duration_days", label: "Thời hạn (ngày)", required: true },
        { name: "price", label: "Giá niêm yết (VND)", required: true },
      ],
    },
    columns: [
      { type: "text", name: "code", label: "Mã gói", mono: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên gói tập", searchable: true, sortable: true },
      { type: "badge", name: "category", label: "Nhóm gói", sortable: true, options: PLAN_CATEGORY_BADGES },
      { type: "number", name: "duration_days", label: "Thời hạn", suffix: "ngày", sortable: true },
      { type: "number", name: "pt_sessions", label: "Buổi kèm riêng", suffix: "buổi", sortable: true, hide_below: "md" },
      {
        type: "money",
        name: "price",
        label: "Giá niêm yết",
        currency: "VND",
        sortable: true,
        summaries: ["avg", "min", "max"],
        editable: { kind: "money", min: 100_000, max: 100_000_000 },
      },
      { type: "toggle", name: "includes_sauna", label: "Xông hơi và tủ đồ", sortable: true, hide_below: "lg" },
      { type: "toggle", name: "active", label: "Đang mở bán", sortable: true },
    ],
    filters: [
      { type: "select", name: "category", label: "Nhóm gói", display: "chips", options: PLAN_CATEGORY_CHOICES },
      { type: "ternary", name: "active", label: "Trạng thái mở bán", true_label: "Đang mở bán", false_label: "Ngưng mở bán" },
    ],
    actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Cấu hình gói tập hội viên",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã gói tập", required: true, mono: true, default: "GT-20" },
          { type: "text", name: "name", label: "Tên gói tập", required: true, max_length: 120 },
          { type: "select", name: "category", label: "Nhóm gói tập", required: true, default: "tu_tap", options: PLAN_CATEGORY_CHOICES },
          { type: "number", name: "duration_days", label: "Thời hạn hiệu lực", required: true, min: 7, max: 730, default: 90, suffix: "ngày" },
          { type: "number", name: "pt_sessions", label: "Số buổi hướng dẫn riêng đi kèm", required: true, min: 0, max: 100, default: 0, suffix: "buổi" },
          { type: "money", name: "price", label: "Giá niêm yết", required: true, currency: "VND", min: 100_000, default: 1_850_000, in_words: true },
          { type: "toggle", name: "includes_sauna", label: "Bao gồm phòng xông hơi và tủ đồ cá nhân", default: true },
          { type: "toggle", name: "active", label: "Đang mở bán cho hội viên mới", default: true },
          { type: "textarea", name: "description", label: "Quyền lợi chi tiết của gói", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết gói tập",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã gói", mono: true },
          { type: "badge", name: "category", label: "Nhóm gói", options: PLAN_CATEGORY_BADGES },
          { type: "text", name: "name", label: "Tên gói tập", span: "full" },
          { type: "number", name: "duration_days", label: "Thời hạn sử dụng", suffix: "ngày" },
          { type: "number", name: "pt_sessions", label: "Số buổi kèm riêng", suffix: "buổi" },
          { type: "money", name: "price", label: "Giá niêm yết", currency: "VND", in_words: true },
          { type: "boolean", name: "includes_sauna", label: "Xông hơi và tủ đồ" },
          { type: "boolean", name: "active", label: "Đang mở bán" },
          { type: "text", name: "description", label: "Quyền lợi gói", span: "full" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "plan_id",
      schema: {
        name: "hoi-vien-theo-goi",
        kind: "has_many",
        title: "Hội viên đang sử dụng gói này",
        icon: "users",
        resource: { slug: "hoi-vien", label: "Hội viên", singular_label: "hội viên" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã hội viên", mono: true },
            { type: "text", name: "full_name", label: "Họ và tên" },
            { type: "date", name: "end_date", label: "Ngày hết hạn", format: "date" },
            { type: "badge", name: "status", label: "Trạng thái", options: MEMBER_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
