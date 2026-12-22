// Resource declaration for `nghi-phep` (Nghỉ phép) inside `nhan-su`.
import { diffDays } from "../../data";
import type { DemoResourceSpec } from "../types";
import {
  LEAVE_STATUS_BADGES,
  LEAVE_STATUS_CHOICES,
  LEAVE_TYPE_BADGES,
  LEAVE_TYPE_CHOICES,
} from "./constants";

export const nghiPhepResource: DemoResourceSpec = {
  slug: "nghi-phep",
  label: "Nghỉ phép",
  singularLabel: "đơn nghỉ phép",
  icon: "calendar",
  titleField: "display_title",
  subtitleField: "leave_type",
  belongsTo: {
    "employee.name": { resource: "nhan-vien", foreignKey: "employee_id", titleField: "full_name" },
    "department.name": { resource: "phong-ban", foreignKey: "department_id", titleField: "name" },
    employee_id: { resource: "nhan-vien", titleField: "full_name" },
    department_id: { resource: "phong-ban", titleField: "name" },
  },
  canRecord: (record) => {
    const status = String(record.status ?? "");
    return {
      update: status === "cho_duyet",
      delete: status !== "da_duyet",
      view: true,
      actions: {
        "duyet-don-nghi": status === "cho_duyet",
        "tu-choi-don-nghi": status === "cho_duyet",
      },
    };
  },
  tabFilter: {
    "cho-duyet": (rec) => rec.status === "cho_duyet",
    "da-duyet": (rec) => rec.status === "da_duyet",
    "tu-choi": (rec) => rec.status === "tu_choi",
  },
  validate: (input) => {
    const start = String(input.start_date ?? "");
    const end = String(input.end_date ?? "");
    if (start && end && end < start) {
      return {
        end_date: ["Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu nghỉ."],
      };
    }
    return undefined;
  },
  beforeSave: (data, { db }) => {
    const start = String(data.start_date ?? "");
    const end = String(data.end_date ?? "");
    const daysCount = start && end && end >= start ? diffDays(start, end) + 1 : Math.max(1, Number(data.days_count ?? 1));
    const emp = db.find("nhan-vien", String(data.employee_id ?? ""));
    return {
      ...data,
      display_title: `${String(data.code ?? "NP")} · ${String(emp?.full_name ?? "")}`.trim(),
      days_count: daysCount,
      department_id: String(data.department_id ?? emp?.department_id ?? "1"),
      branch: String(emp?.branch ?? data.branch ?? "vp-hcm"),
    };
  },
  table: {
    quick_view: true,
    per_page: 25,
    default_sort: { column: "start_date", direction: "desc" },
    csv_export: { filename: "don-nghi-phep.csv", max_rows: 5000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "cho-duyet", label: "Chờ duyệt", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "da-duyet", label: "Đã duyệt", icon: "check", badge: true, badge_color: "success" },
      { slug: "tu-choi", label: "Từ chối", icon: "warning", badge: true, badge_color: "danger" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã đơn nghỉ", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "employee.name", label: "Nhân viên", searchable: true, sortable: true },
      { type: "text", name: "department.name", label: "Phòng ban", searchable: true, hide_below: "md" },
      { type: "badge", name: "leave_type", label: "Loại nghỉ", sortable: true, options: LEAVE_TYPE_BADGES },
      { type: "date", name: "start_date", label: "Từ ngày", format: "date", sortable: true },
      { type: "date", name: "end_date", label: "Đến ngày", format: "date", sortable: true, hide_below: "md" },
      { type: "number", name: "days_count", label: "Số ngày", suffix: "ngày", sortable: true, summaries: ["sum", "avg"] },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: LEAVE_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: LEAVE_STATUS_CHOICES },
      { type: "select", name: "leave_type", label: "Loại nghỉ", options: LEAVE_TYPE_CHOICES },
      { type: "select", name: "department_id", label: "Phòng ban", searchable: true },
      { type: "date_range", name: "start_date", label: "Ngày bắt đầu", presets: true },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "duyet-don-nghi",
        label: "Phê duyệt đơn",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Phê duyệt đơn nghỉ phép này?",
          description: "Số ngày nghỉ sẽ được ghi nhận vào lịch chấm công của nhân viên.",
          confirm_label: "Phê duyệt",
        },
      },
      {
        type: "custom",
        name: "tu-choi-don-nghi",
        label: "Từ chối đơn",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Từ chối đơn nghỉ phép này?",
          description: "Ghi rõ lý do để nhân viên nắm kế hoạch công việc.",
          confirm_label: "Xác nhận từ chối",
          min_reason: 8,
        },
      },
      { type: "delete" },
    ],
    bulk_actions: [
      {
        type: "custom",
        name: "duyet-nghi-hang-loat",
        label: "Phê duyệt đơn đã chọn",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Phê duyệt toàn bộ đơn nghỉ đang chờ đã chọn?",
          confirm_label: "Phê duyệt hàng loạt",
        },
      },
    ],
  },
  headerActions: [
    {
      type: "custom",
      name: "duyet-don-nghi",
      label: "Phê duyệt đơn",
      icon: "check",
      color: "success",
      confirm: {
        kind: "confirm",
        title: "Phê duyệt đơn nghỉ phép này?",
        confirm_label: "Phê duyệt",
      },
    },
    {
      type: "custom",
      name: "tu-choi-don-nghi",
      label: "Từ chối đơn",
      icon: "warning",
      color: "danger",
      confirm: {
        kind: "reason",
        title: "Từ chối đơn nghỉ phép này?",
        min_reason: 8,
        confirm_label: "Từ chối",
      },
    },
  ],
  actions: {
    "duyet-don-nghi": ({ record, updateRecord }) => {
      if (record) {
        updateRecord("nghi-phep", record._key, {
          status: "da_duyet",
          approver_note: "Đã phê duyệt và cập nhật lên lịch làm việc chung.",
        });
      }
      return {
        notification: { status: "success", title: "Đã phê duyệt đơn nghỉ phép" },
      };
    },
    "tu-choi-don-nghi": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("nghi-phep", record._key, {
          status: "tu_choi",
          approver_note: reason ?? "Chưa thể sắp xếp nhân sự thay thế trong khoảng ngày đề nghị.",
        });
      }
      return {
        notification: { status: "warning", title: "Đã từ chối đơn nghỉ phép" },
      };
    },
    "duyet-nghi-hang-loat": ({ records, updateRecord }) => {
      let count = 0;
      for (const rec of records ?? []) {
        if (rec.status === "cho_duyet") {
          updateRecord("nghi-phep", rec._key, {
            status: "da_duyet",
            approver_note: "Đã phê duyệt hàng loạt trong phiên rà soát.",
          });
          count += 1;
        }
      }
      return {
        notification: { status: "success", title: `Đã phê duyệt ${count} đơn nghỉ phép` },
      };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin đơn nghỉ phép",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã đơn nghỉ", required: true, mono: true, default: "NP-2099" },
          { type: "select", name: "employee_id", label: "Nhân viên", required: true, searchable: true },
          { type: "select", name: "leave_type", label: "Loại nghỉ phép", required: true, default: "phep_nam", options: LEAVE_TYPE_CHOICES },
          { type: "select", name: "status", label: "Trạng thái", required: true, default: "cho_duyet", options: LEAVE_STATUS_CHOICES },
          { type: "date", name: "start_date", label: "Nghỉ từ ngày", required: true, lunar: true },
          { type: "date", name: "end_date", label: "Nghỉ đến ngày", required: true, lunar: true },
          { type: "textarea", name: "reason", label: "Lý do và kế hoạch bàn giao", required: true, span: "full", rows: 3 },
          { type: "textarea", name: "approver_note", label: "Ý kiến người phê duyệt", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết đơn nghỉ phép",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã đơn nghỉ", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: LEAVE_STATUS_BADGES },
          { type: "text", name: "employee.name", label: "Nhân viên" },
          { type: "text", name: "department.name", label: "Phòng ban" },
          { type: "badge", name: "leave_type", label: "Loại nghỉ phép", options: LEAVE_TYPE_BADGES },
          { type: "number", name: "days_count", label: "Tổng số ngày nghỉ", suffix: "ngày" },
          { type: "date", name: "start_date", label: "Từ ngày", format: "date", lunar: true },
          { type: "date", name: "end_date", label: "Đến ngày", format: "date", lunar: true },
          { type: "text", name: "reason", label: "Lý do nghỉ", span: "full" },
          { type: "text", name: "approver_note", label: "Ghi chú phê duyệt", span: "full", placeholder: "Đang chờ quản lý xem xét" },
        ],
      },
    ],
  },
};
