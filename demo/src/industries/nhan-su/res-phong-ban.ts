// Resource declaration for `phong-ban` (Phòng ban) inside `nhan-su`.
import type { DemoResourceSpec } from "../types";
import {
  BRANCH_BADGES,
  BRANCH_CHOICES,
  CONTRACT_TYPE_BADGES,
  EMPLOYEE_STATUS_BADGES,
} from "./constants";

export const phongBanResource: DemoResourceSpec = {
  slug: "phong-ban",
  label: "Phòng ban",
  singularLabel: "phòng ban",
  icon: "layers",
  titleField: "name",
  subtitleField: "code",
  table: {
    reorderable: true,
    per_page: 25,
    csv_export: { filename: "co-cau-phong-ban.csv", max_rows: 500 },
    csv_import: {
      max_rows: 100,
      max_kb: 256,
      columns: [
        { name: "code", label: "Mã phòng ban", required: true },
        { name: "name", label: "Tên phòng ban", required: true },
        { name: "branch", label: "Văn phòng", required: true },
        { name: "head_name", label: "Trưởng bộ phận", required: true },
        { name: "monthly_budget", label: "Ngân sách tháng (VND)", required: true },
      ],
    },
    columns: [
      { type: "text", name: "code", label: "Mã phòng ban", mono: true, sortable: true, searchable: true },
      { type: "text", name: "name", label: "Tên phòng ban", sortable: true, searchable: true },
      { type: "badge", name: "branch", label: "Văn phòng", sortable: true, options: BRANCH_BADGES },
      { type: "text", name: "head_name", label: "Trưởng bộ phận", searchable: true, hide_below: "md" },
      { type: "number", name: "headcount", label: "Quân số", suffix: "người", sortable: true, summaries: ["sum", "avg"] },
      {
        type: "money",
        name: "monthly_budget",
        label: "Ngân sách tháng",
        currency: "VND",
        sortable: true,
        summaries: ["sum", "avg"],
        editable: { kind: "money", min: 20_000_000, max: 2_000_000_000 },
      },
      { type: "toggle", name: "active", label: "Đang hoạt động", sortable: true },
    ],
    filters: [
      { type: "select", name: "branch", label: "Văn phòng", options: BRANCH_CHOICES },
      { type: "ternary", name: "active", label: "Trạng thái hoạt động" },
    ],
    actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin phòng ban",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã phòng ban", required: true, mono: true, default: "PB-11" },
          { type: "text", name: "name", label: "Tên phòng ban", required: true, max_length: 100 },
          { type: "select", name: "branch", label: "Văn phòng", required: true, default: "vp-hcm", options: BRANCH_CHOICES },
          { type: "text", name: "head_name", label: "Trưởng bộ phận", required: true, max_length: 100 },
          { type: "text", name: "head_email", label: "Thư điện tử trưởng bộ phận", input: "email", placeholder: "truong.phong@example.com" },
          { type: "money", name: "monthly_budget", label: "Ngân sách quỹ lương tháng", required: true, currency: "VND", min: 10_000_000, default: 200_000_000, in_words: true },
          { type: "number", name: "headcount", label: "Quân số hiện tại", min: 0, default: 0, suffix: "người" },
          { type: "toggle", name: "active", label: "Đang hoạt động", default: true },
          { type: "textarea", name: "description", label: "Chức năng nhiệm vụ", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết phòng ban",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã phòng ban", mono: true, copyable: true },
          { type: "text", name: "name", label: "Tên phòng ban" },
          { type: "badge", name: "branch", label: "Văn phòng", options: BRANCH_BADGES },
          { type: "text", name: "head_name", label: "Trưởng bộ phận" },
          { type: "text", name: "head_email", label: "Thư điện tử", copyable: true },
          { type: "number", name: "headcount", label: "Quân số đang làm việc", suffix: "người" },
          { type: "money", name: "monthly_budget", label: "Ngân sách quỹ lương tháng", currency: "VND", in_words: true },
          { type: "boolean", name: "active", label: "Trạng thái hoạt động" },
          { type: "text", name: "description", label: "Chức năng nhiệm vụ", span: "full" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "department_id",
      schema: {
        name: "nhan-su-trong-phong",
        kind: "has_many",
        title: "Nhân sự thuộc phòng ban",
        icon: "users",
        resource: { slug: "nhan-vien", label: "Nhân viên", singular_label: "nhân viên" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã nhân viên", mono: true },
            { type: "text", name: "full_name", label: "Họ và tên", searchable: true },
            { type: "text", name: "job_title", label: "Chức danh" },
            { type: "badge", name: "contract_type", label: "Hợp đồng", options: CONTRACT_TYPE_BADGES },
            { type: "badge", name: "status", label: "Trạng thái", options: EMPLOYEE_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
