// Resource declaration for `cham-cong` (Chấm công) inside `nhan-su`.
import { toHoChiMinhDate } from "../../data";
import type { DemoResourceSpec } from "../types";
import { ATTENDANCE_STATUS_BADGES, ATTENDANCE_STATUS_CHOICES } from "./constants";

export const chamCongResource: DemoResourceSpec = {
  slug: "cham-cong",
  label: "Chấm công",
  singularLabel: "bản ghi chấm công",
  icon: "clock",
  titleField: "code",
  subtitleField: "employee.name",
  belongsTo: {
    "employee.name": { resource: "nhan-vien", foreignKey: "employee_id", titleField: "full_name" },
    "department.name": { resource: "phong-ban", foreignKey: "department_id", titleField: "name" },
    employee_id: { resource: "nhan-vien", titleField: "full_name" },
    department_id: { resource: "phong-ban", titleField: "name" },
  },
  canRecord: (record) => ({
    update: true,
    delete: true,
    view: true,
    actions: {
      "xac-nhan-dung-gio": record.status === "di_muon",
    },
  }),
  tabFilter: {
    "hom-nay": (rec, db) => toHoChiMinhDate(rec.work_date) === db.anchorDate,
    "di-muon": (rec) => rec.status === "di_muon",
    "nghi-phep": (rec) => rec.status === "nghi_phep",
  },
  beforeSave: (data, { db }) => {
    const emp = db.find("nhan-vien", String(data.employee_id ?? ""));
    return {
      ...data,
      department_id: String(data.department_id ?? emp?.department_id ?? "1"),
      branch: String(emp?.branch ?? data.branch ?? "vp-hcm"),
    };
  },
  table: {
    per_page: 25,
    default_sort: { column: "work_date", direction: "desc" },
    csv_export: { filename: "bang-cham-cong.csv", max_rows: 5000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "hom-nay", label: "Hôm nay", icon: "calendar", badge: true, badge_color: "info" },
      { slug: "di-muon", label: "Đi muộn", icon: "warning", badge: true, badge_color: "warning" },
      { slug: "nghi-phep", label: "Nghỉ có phép", icon: "clock", badge: true, badge_color: "neutral" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã chấm công", mono: true, searchable: true, sortable: true },
      { type: "text", name: "employee.name", label: "Nhân viên", searchable: true, sortable: true },
      { type: "text", name: "department.name", label: "Phòng ban", searchable: true, hide_below: "md" },
      { type: "date", name: "work_date", label: "Ngày làm việc", format: "date", lunar: true, sortable: true },
      { type: "text", name: "check_in_time", label: "Giờ vào", mono: true, hide_below: "md" },
      { type: "text", name: "check_out_time", label: "Giờ ra", mono: true, hide_below: "lg" },
      { type: "number", name: "work_hours", label: "Số giờ công", suffix: "giờ", sortable: true, summaries: ["sum", "avg"] },
      { type: "number", name: "late_minutes", label: "Đi muộn", suffix: "phút", sortable: true, summaries: ["sum"], hide_below: "md" },
      { type: "badge", name: "status", label: "Tình trạng", sortable: true, options: ATTENDANCE_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "status", label: "Tình trạng", display: "chips", options: ATTENDANCE_STATUS_CHOICES },
      { type: "select", name: "department_id", label: "Phòng ban", searchable: true },
      { type: "date_range", name: "work_date", label: "Ngày làm việc", presets: true },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "xac-nhan-dung-gio",
        label: "Miễn trừ đi muộn",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận miễn trừ đi muộn cho bản ghi chấm công này?",
          description: "Số phút đi muộn sẽ về 0 và tính đủ 8 giờ công tiêu chuẩn.",
          confirm_label: "Xác nhận",
        },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "xac-nhan-dung-gio": ({ record, updateRecord }) => {
      if (record) {
        updateRecord("cham-cong", record._key, {
          status: "dung_gio",
          late_minutes: 0,
          work_hours: 8,
          note: "Đã được trưởng bộ phận duyệt miễn trừ đi muộn.",
        });
      }
      return {
        notification: { status: "success", title: "Đã cập nhật đủ giờ công hợp lệ" },
      };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết ngày công",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã chấm công", required: true, mono: true, default: "CC-4200" },
          { type: "select", name: "employee_id", label: "Nhân viên", required: true, searchable: true },
          { type: "date", name: "work_date", label: "Ngày làm việc", required: true, lunar: true },
          { type: "select", name: "status", label: "Tình trạng", required: true, default: "dung_gio", options: ATTENDANCE_STATUS_CHOICES },
          { type: "text", name: "check_in_time", label: "Giờ vào", required: true, mono: true, default: "08:15", max_length: 10 },
          { type: "text", name: "check_out_time", label: "Giờ ra", required: true, mono: true, default: "17:35", max_length: 10 },
          { type: "number", name: "work_hours", label: "Số giờ công", required: true, min: 0, max: 16, step: 0.5, default: 8, suffix: "giờ" },
          { type: "number", name: "late_minutes", label: "Số phút đi muộn", required: true, min: 0, max: 240, default: 0, suffix: "phút" },
          { type: "textarea", name: "note", label: "Ghi chú giải trình", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin chấm công",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã chấm công", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Tình trạng", options: ATTENDANCE_STATUS_BADGES },
          { type: "text", name: "employee.name", label: "Nhân viên" },
          { type: "text", name: "department.name", label: "Phòng ban" },
          { type: "date", name: "work_date", label: "Ngày làm việc", format: "date", lunar: true },
          { type: "text", name: "check_in_time", label: "Giờ vào", mono: true },
          { type: "text", name: "check_out_time", label: "Giờ ra", mono: true },
          { type: "number", name: "work_hours", label: "Giờ công ghi nhận", suffix: "giờ" },
          { type: "number", name: "late_minutes", label: "Đi muộn", suffix: "phút" },
          { type: "text", name: "note", label: "Ghi chú", span: "full", placeholder: "Không có giải trình" },
        ],
      },
    ],
  },
};
