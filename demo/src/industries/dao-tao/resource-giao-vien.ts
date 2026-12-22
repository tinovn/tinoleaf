// Resource `giao-vien` (Giáo viên) for `dao-tao`.
import type { DemoResourceSpec } from "../types";
import { CLASS_STATUS_BADGES, PROGRAM_BADGES, PROGRAM_CHOICES } from "./shared";

export const giaoVienResource: DemoResourceSpec = {
  slug: "giao-vien",
  label: "Giáo viên",
  singularLabel: "giáo viên",
  icon: "user",
  titleField: "full_name",
  subtitleField: "code",
  rowMedia: (record) => ({
    avatar: typeof record.avatar === "string" && record.avatar.startsWith("/") ? record.avatar : "/demo/media/avatar-1.svg",
  }),
  table: {
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    columns: [
      { type: "image", name: "avatar", label: "Ảnh", rounded: "full" },
      { type: "text", name: "code", label: "Mã giáo viên", mono: true, sortable: true, searchable: true },
      { type: "text", name: "full_name", label: "Họ và tên", description: "degree", sortable: true, searchable: true },
      { type: "badge", name: "specialty", label: "Bộ môn chính", sortable: true, options: PROGRAM_BADGES },
      { type: "text", name: "phone", label: "Điện thoại", copyable: true, hide_below: "md" },
      { type: "number", name: "experience_years", label: "Kinh nghiệm", suffix: "năm", sortable: true, hide_below: "lg" },
      { type: "money", name: "hourly_rate", label: "Thù lao mỗi giờ", currency: "VND", sortable: true, summaries: ["avg"] },
      { type: "toggle", name: "active", label: "Đang đứng lớp", sortable: true },
    ],
    filters: [
      { type: "select", name: "specialty", label: "Bộ môn", options: PROGRAM_CHOICES },
      { type: "ternary", name: "active", label: "Trạng thái giảng dạy", true_label: "Đang đứng lớp", false_label: "Tạm nghỉ" },
    ],
    actions: [{ type: "view" }, { type: "edit" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ giáo viên",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã giáo viên", required: true, mono: true, default: "GV-099" },
          { type: "text", name: "full_name", label: "Họ và tên", required: true, max_length: 120 },
          { type: "select", name: "specialty", label: "Bộ môn phụ trách", required: true, options: PROGRAM_CHOICES },
          { type: "text", name: "degree", label: "Bằng cấp và chứng chỉ", required: true, max_length: 120 },
          { type: "number", name: "experience_years", label: "Số năm giảng dạy", required: true, min: 1, max: 40, suffix: "năm" },
          { type: "money", name: "hourly_rate", label: "Thù lao mỗi giờ dạy", required: true, currency: "VND", min: 100_000 },
          { type: "text", name: "phone", label: "Số điện thoại", required: true, input: "tel", vn_format: "phone" },
          { type: "text", name: "email", label: "Thư điện tử", required: true, input: "email" },
          { type: "toggle", name: "active", label: "Đang nhận phân công lớp mới", default: true },
          { type: "textarea", name: "bio", label: "Giới thiệu chuyên môn", span: "full", rows: 2 },
          { type: "json", name: "schedule_json", label: "Khung giờ đăng ký giảng dạy (JSON)", span: "full", rows: 5 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin giáo viên",
        columns: 2,
        entries: [
          { type: "image", name: "avatar", label: "Ảnh chân dung" },
          { type: "text", name: "code", label: "Mã giáo viên", mono: true },
          { type: "text", name: "full_name", label: "Họ và tên" },
          { type: "text", name: "degree", label: "Trình độ chuyên môn" },
          { type: "badge", name: "specialty", label: "Bộ môn chính", options: PROGRAM_BADGES },
          { type: "number", name: "experience_years", label: "Thâm niên giảng dạy", suffix: "năm" },
          { type: "money", name: "hourly_rate", label: "Thù lao mỗi giờ", currency: "VND" },
          { type: "text", name: "phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "email", label: "Thư điện tử", copyable: true },
          { type: "boolean", name: "active", label: "Nhận lớp mới" },
          { type: "text", name: "bio", label: "Giới thiệu", span: "full" },
          { type: "json", name: "schedule_json", label: "Khung giờ ưu tiên", span: "full" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "teacher_id",
      schema: {
        name: "lop-phu-trach",
        kind: "has_many",
        title: "Các lớp học đang phụ trách",
        icon: "blocks",
        resource: { slug: "lop-hoc", label: "Lớp học", singular_label: "lớp học" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã lớp", mono: true },
            { type: "text", name: "name", label: "Tên lớp học", searchable: true },
            { type: "text", name: "room", label: "Phòng học" },
            { type: "number", name: "enrolled_count", label: "Sĩ số", suffix: "học viên" },
            { type: "badge", name: "status", label: "Trạng thái", options: CLASS_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
