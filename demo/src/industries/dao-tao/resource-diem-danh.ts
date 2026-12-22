// Resource `diem-danh` (Điểm danh) for `dao-tao`.
import { toHoChiMinhDate } from "../../data";
import type { DemoResourceSpec } from "../types";
import { ATTENDANCE_STATUS_BADGES, ATTENDANCE_STATUS_CHOICES, SESSION_SLOT_CHOICES } from "./shared";

export const diemDanhResource: DemoResourceSpec = {
  slug: "diem-danh",
  label: "Điểm danh",
  singularLabel: "lượt điểm danh",
  icon: "check",
  titleField: "code",
  subtitleField: "student.name",
  belongsTo: {
    "class.name": { resource: "lop-hoc", foreignKey: "class_id", titleField: "name" },
    "student.name": { resource: "hoc-vien", foreignKey: "student_id", titleField: "full_name" },
    "teacher.name": { resource: "giao-vien", foreignKey: "teacher_id", titleField: "full_name" },
    class_id: { resource: "lop-hoc", titleField: "name" },
    student_id: { resource: "hoc-vien", titleField: "full_name" },
    teacher_id: { resource: "giao-vien", titleField: "full_name" },
  },
  tabFilter: {
    "hom-nay": (r, db) => toHoChiMinhDate(r.session_date) === db.anchorDate,
    "vang-mat": (r) => r.status === "vang_co_phep" || r.status === "vang_khong_phep",
    "di-muon": (r) => r.status === "di_muon",
  },
  table: {
    per_page: 25,
    default_sort: { column: "session_date", direction: "desc" },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "hom-nay", label: "Hôm nay", icon: "calendar", badge: true, badge_color: "info" },
      { slug: "vang-mat", label: "Vắng mặt", icon: "warning", badge: true, badge_color: "danger" },
      { slug: "di-muon", label: "Đi muộn", icon: "clock", badge: true, badge_color: "warning" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã phiếu", mono: true, searchable: true, sortable: true },
      { type: "date", name: "session_date", label: "Ngày học", format: "date", sortable: true },
      { type: "text", name: "class.name", label: "Lớp học", searchable: true, sortable: true, limit: 30 },
      { type: "text", name: "student.name", label: "Học viên", searchable: true, sortable: true },
      { type: "text", name: "teacher.name", label: "Giáo viên", searchable: true, hide_below: "lg" },
      { type: "toggle", name: "homework_done", label: "Đủ bài tập", sortable: true, hide_below: "md" },
      {
        type: "badge",
        name: "status",
        label: "Chuyên cần",
        sortable: true,
        options: ATTENDANCE_STATUS_BADGES,
        editable: {
          kind: "select",
          required: true,
          options: [ATTENDANCE_STATUS_CHOICES[0]!, ...ATTENDANCE_STATUS_CHOICES.slice(1)],
        },
      },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: ATTENDANCE_STATUS_CHOICES },
      { type: "select", name: "session_slot", label: "Ca học", options: SESSION_SLOT_CHOICES },
      { type: "select", name: "class_id", label: "Lớp học", searchable: true },
      { type: "date_range", name: "session_date", label: "Ngày học", presets: true },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "danh-dau-co-mat",
        label: "Ghi nhận có mặt",
        icon: "check",
        color: "success",
      },
      {
        type: "custom",
        name: "danh-dau-vang-co-phep",
        label: "Chuyển vắng có phép",
        icon: "clock",
        color: "info",
        confirm: {
          kind: "reason",
          title: "Cập nhật sang vắng có phép?",
          confirm_label: "Lưu lý do nghỉ",
          min_reason: 6,
        },
      },
      { type: "delete" },
    ],
    bulk_actions: [
      {
        type: "custom",
        name: "diem-danh-co-mat-hang-loat",
        label: "Đánh dấu có mặt hàng loạt",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Đánh dấu Có mặt cho tất cả các dòng đang chọn?",
          confirm_label: "Cập nhật ngay",
        },
      },
      { type: "bulk_delete" },
    ],
  },
  actions: {
    "danh-dau-co-mat": ({ record, updateRecord }) => {
      if (record) updateRecord("diem-danh", record._key, { status: "co_mat" });
      return { notification: { status: "success", title: "Đã ghi nhận học viên có mặt" } };
    },
    "danh-dau-vang-co-phep": ({ record, reason, updateRecord }) => {
      if (record) updateRecord("diem-danh", record._key, { status: "vang_co_phep", remark: reason ?? "Đã xin phép trước giờ học." });
      return { notification: { status: "info", title: "Đã chuyển sang vắng có phép" } };
    },
    "diem-danh-co-mat-hang-loat": ({ records, updateRecord }) => {
      for (const rec of records ?? []) {
        updateRecord("diem-danh", rec._key, { status: "co_mat" });
      }
      return { notification: { status: "success", title: `Đã điểm danh có mặt cho ${(records ?? []).length} học viên` } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Ghi nhận điểm danh buổi học",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã phiếu điểm danh", required: true, mono: true, default: "DD-4200" },
          { type: "date", name: "session_date", label: "Ngày học", required: true },
          { type: "select", name: "session_slot", label: "Ca học", required: true, default: "toi", options: SESSION_SLOT_CHOICES },
          { type: "select", name: "class_id", label: "Lớp học", required: true, searchable: true },
          { type: "select", name: "student_id", label: "Học viên", required: true, searchable: true },
          { type: "select", name: "teacher_id", label: "Giáo viên đứng lớp", required: true, searchable: true },
          { type: "select", name: "status", label: "Trạng thái chuyên cần", required: true, default: "co_mat", options: ATTENDANCE_STATUS_CHOICES },
          { type: "toggle", name: "homework_done", label: "Hoàn thành bài tập về nhà", default: true },
          { type: "textarea", name: "remark", label: "Nhận xét của giáo viên", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết điểm danh",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã phiếu", mono: true },
          { type: "badge", name: "status", label: "Trạng thái chuyên cần", options: ATTENDANCE_STATUS_BADGES },
          { type: "date", name: "session_date", label: "Ngày học", format: "date" },
          { type: "text", name: "class.name", label: "Lớp học" },
          { type: "text", name: "student.name", label: "Học viên" },
          { type: "text", name: "teacher.name", label: "Giáo viên đứng lớp" },
          { type: "boolean", name: "homework_done", label: "Bài tập về nhà", true_label: "Hoàn thành đầy đủ", false_label: "Chưa nộp đủ" },
          { type: "text", name: "remark", label: "Nhận xét giáo viên", span: "full" },
        ],
      },
    ],
  },
};
