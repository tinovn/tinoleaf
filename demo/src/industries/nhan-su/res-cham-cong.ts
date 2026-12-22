// Resource declaration for `cham-cong` (Chấm công) inside `nhan-su`.
// Stores daily department attendance summaries (`total_staff = on_time_count + late_count + leave_count`)
// so daily check-in charts reflect the full ~75 active workforce (~67–71 on-time per day).
import { toHoChiMinhDate } from "../../data";
import type { DemoResourceSpec } from "../types";
import { ATTENDANCE_STATUS_BADGES, ATTENDANCE_STATUS_CHOICES } from "./constants";

export const chamCongResource: DemoResourceSpec = {
  slug: "cham-cong",
  label: "Chấm công",
  singularLabel: "bảng chấm công ngày",
  icon: "clock",
  titleField: "display_title",
  subtitleField: "work_date",
  belongsTo: {
    "department.name": { resource: "phong-ban", foreignKey: "department_id", titleField: "name" },
    department_id: { resource: "phong-ban", titleField: "name" },
  },
  canRecord: (record) => ({
    update: true,
    delete: true,
    view: true,
    actions: {
      "xac-nhan-du-cong": record.status !== "du_cong",
    },
  }),
  tabFilter: {
    "hom-nay": (rec, db) => toHoChiMinhDate(rec.work_date) === db.anchorDate,
    "co-di-muon": (rec) => Number(rec.late_count ?? 0) > 0,
    "co-nghi-phep": (rec) => Number(rec.leave_count ?? 0) > 0,
  },
  beforeSave: (data, { db }) => {
    const dept = db.find("phong-ban", String(data.department_id ?? ""));
    const onTime = Math.max(0, Math.round(Number(data.on_time_count ?? 0)));
    const late = Math.max(0, Math.round(Number(data.late_count ?? 0)));
    const leave = Math.max(0, Math.round(Number(data.leave_count ?? 0)));
    const total = Math.max(1, onTime + late + leave);
    const rate = Math.round((onTime / total) * 100);
    const status = late === 0 && leave === 0 ? "du_cong" : late >= leave ? "co_di_muon" : "co_nghi_phep";
    return {
      ...data,
      display_title: `${String(data.code ?? "CC")} · ${String(dept?.name ?? "Phòng ban")}`.trim(),
      branch: String(dept?.branch ?? data.branch ?? "vp-hcm"),
      total_staff: total,
      on_time_count: onTime,
      late_count: late,
      leave_count: leave,
      on_time_rate: rate,
      status,
    };
  },
  table: {
    per_page: 25,
    default_sort: { column: "work_date", direction: "desc" },
    csv_export: { filename: "cham-cong-theo-phong-ban.csv", max_rows: 5000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "hom-nay", label: "Hôm nay", icon: "calendar", badge: true, badge_color: "info" },
      { slug: "co-di-muon", label: "Có đi muộn", icon: "warning", badge: true, badge_color: "warning" },
      { slug: "co-nghi-phep", label: "Có nghỉ phép", icon: "clock", badge: true, badge_color: "neutral" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã bảng công", mono: true, searchable: true, sortable: true },
      { type: "date", name: "work_date", label: "Ngày làm việc", format: "date", lunar: true, sortable: true },
      { type: "text", name: "department.name", label: "Phòng ban", searchable: true, sortable: true },
      { type: "number", name: "on_time_count", label: "Đúng giờ", suffix: "người", sortable: true, summaries: ["sum"] },
      { type: "number", name: "late_count", label: "Đi muộn", suffix: "người", sortable: true, summaries: ["sum"], hide_below: "md" },
      { type: "number", name: "leave_count", label: "Nghỉ phép", suffix: "người", sortable: true, summaries: ["sum"], hide_below: "lg" },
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
        name: "xac-nhan-du-cong",
        label: "Xác nhận đủ công ngày",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận miễn trừ đi muộn và ghi nhận đủ công cho phòng ban trong ngày này?",
          confirm_label: "Xác nhận đủ công",
        },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "xac-nhan-du-cong": ({ record, updateRecord }) => {
      if (record) {
        const total = Number(record.total_staff ?? 0);
        const leave = Number(record.leave_count ?? 0);
        const onTime = Math.max(0, total - leave);
        updateRecord("cham-cong", record._key, {
          on_time_count: onTime,
          late_count: 0,
          on_time_rate: total > 0 ? Math.round((onTime / total) * 100) : 100,
          status: leave > 0 ? "co_nghi_phep" : "du_cong",
          note: "Đã duyệt điều chỉnh đủ công theo xác nhận của trưởng bộ phận.",
        });
      }
      return {
        notification: { status: "success", title: "Đã cập nhật đủ công cho bảng chấm công ngày" },
      };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Tổng hợp chấm công ngày theo phòng ban",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã bảng công", required: true, mono: true, default: "CC-4999" },
          { type: "select", name: "department_id", label: "Phòng ban", required: true, searchable: true },
          { type: "date", name: "work_date", label: "Ngày làm việc", required: true, lunar: true },
          { type: "number", name: "on_time_count", label: "Số người đúng giờ", required: true, min: 0, max: 100, default: 10, suffix: "người" },
          { type: "number", name: "late_count", label: "Số người đi muộn", required: true, min: 0, max: 50, default: 0, suffix: "người" },
          { type: "number", name: "leave_count", label: "Số người nghỉ phép", required: true, min: 0, max: 50, default: 0, suffix: "người" },
          { type: "textarea", name: "note", label: "Ghi chú tình hình chấm công", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Tổng hợp chấm công phòng ban",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã bảng công", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Tình trạng", options: ATTENDANCE_STATUS_BADGES },
          { type: "text", name: "department.name", label: "Phòng ban" },
          { type: "date", name: "work_date", label: "Ngày làm việc", format: "date", lunar: true },
          { type: "number", name: "total_staff", label: "Quân số phòng", suffix: "người" },
          { type: "number", name: "on_time_count", label: "Đúng giờ", suffix: "người" },
          { type: "number", name: "late_count", label: "Đi muộn", suffix: "người" },
          { type: "number", name: "leave_count", label: "Nghỉ có phép", suffix: "người" },
          { type: "number", name: "on_time_rate", label: "Tỉ lệ đúng giờ", suffix: "%" },
          { type: "text", name: "note", label: "Ghi chú", span: "full" },
        ],
      },
    ],
  },
};
