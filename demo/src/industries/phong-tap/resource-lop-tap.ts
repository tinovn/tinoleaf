// Resource `lop-tap` (Lớp tập) for `phong-tap`.
import type { DemoResourceSpec, DemoValidationErrors } from "../types";
import {
  CLASS_BOOKING_STATUS_BADGES,
  CLASS_BOOKING_STATUS_CHOICES,
  DISCIPLINE_BADGES,
  DISCIPLINE_CHOICES,
} from "./shared";

export const lopTapResource: DemoResourceSpec = {
  slug: "lop-tap",
  label: "Lớp tập",
  singularLabel: "lớp tập nhóm",
  icon: "calendar",
  titleField: "name",
  subtitleField: "code",
  belongsTo: {
    "trainer.name": { resource: "huan-luyen-vien", foreignKey: "trainer_id", titleField: "full_name" },
    trainer_id: { resource: "huan-luyen-vien", titleField: "full_name" },
  },
  dependentOptions: {
    trainer_id: (req, db) => {
      const discipline = typeof req.form.discipline === "string" ? req.form.discipline : "";
      return db
        .records("huan-luyen-vien")
        .filter((t) => Boolean(t.active) && (!discipline || t.specialty === discipline))
        .map((t) => ({ value: t._key, label: String(t.full_name ?? t._key) }));
    },
  },
  validate: (input) => {
    const errors: DemoValidationErrors = {};
    const cap = Number(input.capacity ?? 20);
    const reg = Number(input.registered_count ?? 0);
    if (reg > cap) {
      errors.registered_count = ["Số hội viên đã đăng ký không được vượt quá sức chứa phòng tập."];
    }
    return Object.keys(errors).length > 0 ? errors : undefined;
  },
  canRecord: (record) => {
    const st = String(record.status ?? "");
    return {
      update: true,
      delete: true,
      view: true,
      actions: {
        "mo-dang-ky-lop": st !== "mo_dang_ky",
        "tam-hoan-lop": st !== "tam_hoan",
      },
    };
  },
  table: {
    per_page: 25,
    default_sort: { column: "next_session_at", direction: "asc" },
    columns: [
      { type: "text", name: "code", label: "Mã lớp", mono: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên lớp tập", description: "schedule_label", searchable: true, sortable: true },
      { type: "badge", name: "discipline", label: "Bộ môn", sortable: true, options: DISCIPLINE_BADGES },
      { type: "text", name: "trainer.name", label: "Huấn luyện viên", searchable: true, sortable: true, hide_below: "md" },
      { type: "text", name: "studio_room", label: "Phòng tập", hide_below: "lg" },
      { type: "number", name: "registered_count", label: "Đã đăng ký", suffix: "hội viên", sortable: true, summaries: ["sum", "avg"] },
      { type: "number", name: "capacity", label: "Sức chứa", suffix: "chỗ", sortable: true, hide_below: "md" },
      {
        type: "badge",
        name: "status",
        label: "Trạng thái",
        sortable: true,
        options: CLASS_BOOKING_STATUS_BADGES,
        editable: {
          kind: "select",
          required: true,
          options: [CLASS_BOOKING_STATUS_CHOICES[0]!, ...CLASS_BOOKING_STATUS_CHOICES.slice(1)],
        },
      },
    ],
    filters: [
      { type: "select", name: "discipline", label: "Bộ môn", display: "chips", options: DISCIPLINE_CHOICES },
      { type: "select", name: "status", label: "Trạng thái lớp", options: CLASS_BOOKING_STATUS_CHOICES },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "mo-dang-ky-lop",
        label: "Mở đăng ký lớp",
        icon: "check",
        color: "success",
      },
      {
        type: "custom",
        name: "tam-hoan-lop",
        label: "Tạm hoãn buổi tập",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Xác nhận tạm hoãn lớp tập này?",
          confirm_label: "Tạm hoãn",
          min_reason: 8,
        },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "mo-dang-ky-lop": ({ record, updateRecord }) => {
      if (record) updateRecord("lop-tap", record._key, { status: "mo_dang_ky" });
      return { notification: { status: "success", title: "Đã mở đăng ký trở lại cho lớp tập" } };
    },
    "tam-hoan-lop": ({ record, reason, updateRecord }) => {
      if (record) updateRecord("lop-tap", record._key, { status: "tam_hoan", notes: reason ?? "Tạm hoãn theo thông báo câu lạc bộ." });
      return { notification: { status: "warning", title: "Đã chuyển lớp tập sang trạng thái tạm hoãn" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin lớp tập nhóm",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã lớp tập", required: true, mono: true, default: "LT-099" },
          { type: "text", name: "name", label: "Tên lớp tập", required: true, max_length: 120 },
          { type: "select", name: "discipline", label: "Bộ môn", required: true, default: "yoga", options: DISCIPLINE_CHOICES },
          { type: "select", name: "trainer_id", label: "Huấn luyện viên đứng lớp", required: true, searchable: true, options_from_server: true, depends_on: ["discipline"] },
          { type: "text", name: "studio_room", label: "Phòng tập", required: true, default: "Phòng Tĩnh tâm 01", max_length: 80 },
          { type: "text", name: "schedule_label", label: "Lịch cố định hằng tuần", required: true, default: "Thứ Hai, Thứ Tư, Thứ Sáu (18:00)", max_length: 120 },
          { type: "datetime", name: "next_session_at", label: "Buổi tập kế tiếp", required: true },
          { type: "select", name: "status", label: "Trạng thái lớp", required: true, default: "mo_dang_ky", options: CLASS_BOOKING_STATUS_CHOICES },
          { type: "number", name: "capacity", label: "Sức chứa tối đa", required: true, min: 4, max: 50, default: 20, suffix: "chỗ" },
          { type: "number", name: "registered_count", label: "Hội viên đã đăng ký", required: true, min: 0, max: 50, default: 8, suffix: "hội viên" },
          { type: "textarea", name: "notes", label: "Lưu ý dụng cụ và chuẩn bị", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết lớp tập nhóm",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã lớp", mono: true },
          { type: "badge", name: "status", label: "Trạng thái", options: CLASS_BOOKING_STATUS_BADGES },
          { type: "text", name: "name", label: "Tên lớp tập", span: "full" },
          { type: "badge", name: "discipline", label: "Bộ môn", options: DISCIPLINE_BADGES },
          { type: "text", name: "trainer.name", label: "Huấn luyện viên" },
          { type: "text", name: "studio_room", label: "Phòng tập" },
          { type: "text", name: "schedule_label", label: "Lịch hằng tuần" },
          { type: "date", name: "next_session_at", label: "Buổi kế tiếp", format: "datetime" },
          { type: "number", name: "registered_count", label: "Đã đăng ký", suffix: "hội viên" },
          { type: "number", name: "capacity", label: "Sức chứa phòng", suffix: "chỗ" },
          { type: "text", name: "notes", label: "Lưu ý chuẩn bị", span: "full" },
        ],
      },
    ],
  },
};
