// Resource declaration for `bang-luong` (Bảng lương) inside `nhan-su`.
// Enforces exact accounting math on every save:
//   gross_salary = base_salary + allowance + overtime_pay + bonus
//   total_deduction = social_insurance + income_tax + penalty_deduction
//   net_salary = gross_salary - total_deduction
import type { DemoResourceSpec } from "../types";
import { PAYROLL_STATUS_BADGES, PAYROLL_STATUS_CHOICES } from "./constants";

export const bangLuongResource: DemoResourceSpec = {
  slug: "bang-luong",
  label: "Bảng lương",
  singularLabel: "bảng lương",
  icon: "coins",
  titleField: "display_title",
  subtitleField: "payroll_month",
  conflictCheck: true,
  belongsTo: {
    "employee.name": { resource: "nhan-vien", foreignKey: "employee_id", titleField: "full_name" },
    "department.name": { resource: "phong-ban", foreignKey: "department_id", titleField: "name" },
    employee_id: { resource: "nhan-vien", titleField: "full_name" },
    department_id: { resource: "phong-ban", titleField: "name" },
  },
  rowUrls: (record, basePath) => ({
    code: `${basePath}/bang-luong/${encodeURIComponent(record._key)}`,
    payslip_download: "/demo/media/tai-lieu-mau.txt",
  }),
  canRecord: (record) => {
    const status = String(record.status ?? "");
    return {
      update: status !== "da_chi_tra",
      delete: status === "ban_nhap",
      view: true,
      actions: {
        "trinh-duyet-chi": status === "ban_nhap",
        "duyet-chi-luong": status === "cho_duyet",
        "tra-ve-ban-nhap": status === "cho_duyet",
      },
    };
  },
  tabFilter: {
    "ban-nhap": (rec) => rec.status === "ban_nhap",
    "cho-duyet": (rec) => rec.status === "cho_duyet",
    "da-chi-tra": (rec) => rec.status === "da_chi_tra",
  },
  validate: (input) => {
    const gross =
      Number(input.base_salary ?? 0) +
      Number(input.allowance ?? 0) +
      Number(input.overtime_pay ?? 0) +
      Number(input.bonus ?? 0);
    const ded =
      Number(input.social_insurance ?? 0) +
      Number(input.income_tax ?? 0) +
      Number(input.penalty_deduction ?? 0);
    if (ded > gross) {
      return {
        penalty_deduction: ["Tổng các khoản khấu trừ không được vượt quá tổng thu nhập."],
      };
    }
    return undefined;
  },
  beforeSave: (data, { db }) => {
    const base = Number(data.base_salary ?? 0);
    const allowance = Number(data.allowance ?? 0);
    const overtime = Number(data.overtime_pay ?? 0);
    const bonus = Number(data.bonus ?? 0);
    const gross = base + allowance + overtime + bonus;

    const insurance = Number(data.social_insurance ?? 0);
    const tax = Number(data.income_tax ?? 0);
    const penalty = Number(data.penalty_deduction ?? 0);
    const totalDeduction = insurance + tax + penalty;
    const netSalary = gross - totalDeduction;

    const emp = db.find("nhan-vien", String(data.employee_id ?? ""));
    return {
      ...data,
      display_title: `${String(data.code ?? "BL")} · ${String(emp?.full_name ?? "")}`.trim(),
      department_id: String(data.department_id ?? emp?.department_id ?? "1"),
      branch: String(emp?.branch ?? data.branch ?? "vp-hcm"),
      gross_salary: gross,
      total_deduction: totalDeduction,
      net_salary: netSalary,
    };
  },
  table: {
    quick_view: true,
    per_page: 25,
    default_sort: { column: "payroll_month", direction: "desc" },
    csv_export: { filename: "bang-luong-nhan-su.csv", max_rows: 5000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "ban-nhap", label: "Bản nháp", icon: "doc", badge: true, badge_color: "neutral" },
      { slug: "cho-duyet", label: "Chờ duyệt chi", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "da-chi-tra", label: "Đã chi trả", icon: "check", badge: true, badge_color: "success" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã bảng lương", mono: true, link: "page", searchable: true, sortable: true },
      { type: "text", name: "payroll_month", label: "Kỳ lương", mono: true, sortable: true },
      { type: "text", name: "employee.name", label: "Nhân viên", searchable: true, sortable: true },
      { type: "text", name: "department.name", label: "Phòng ban", searchable: true, hide_below: "lg" },
      { type: "number", name: "work_days", label: "Ngày công", suffix: "công", sortable: true, hide_below: "md" },
      { type: "money", name: "gross_salary", label: "Tổng thu nhập", currency: "VND", sortable: true, summaries: ["sum", "avg"] },
      { type: "money", name: "total_deduction", label: "Tổng khấu trừ", currency: "VND", sortable: true, summaries: ["sum"], hide_below: "md" },
      { type: "money", name: "net_salary", label: "Thực lĩnh", currency: "VND", sortable: true, summaries: ["sum", "avg"] },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: PAYROLL_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: PAYROLL_STATUS_CHOICES },
      { type: "select", name: "department_id", label: "Phòng ban", searchable: true },
      { type: "date_range", name: "pay_date", label: "Ngày chi lương", presets: true },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "trinh-duyet-chi",
        label: "Trình duyệt chi",
        icon: "send",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Gửi bảng lương này sang bước chờ duyệt chi?",
          confirm_label: "Trình duyệt",
        },
      },
      {
        type: "custom",
        name: "duyet-chi-luong",
        label: "Phê duyệt và chi lương",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận phê duyệt và chi trả bảng lương này?",
          description: "Số tiền thực lĩnh bằng tổng thu nhập trừ tổng khấu trừ sẽ được hạch toán chi.",
          confirm_label: "Duyệt chi ngay",
        },
      },
      {
        type: "custom",
        name: "tra-ve-ban-nhap",
        label: "Trả về chỉnh sửa",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Trả bảng lương về bản nháp để rà soát lại?",
          min_reason: 8,
          confirm_label: "Trả về",
        },
      },
      { type: "delete" },
    ],
    bulk_actions: [
      {
        type: "custom",
        name: "duyet-chi-hang-loat",
        label: "Duyệt chi các bảng lương chờ",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Phê duyệt chi trả cho toàn bộ bảng lương chờ duyệt đang chọn?",
          confirm_label: "Duyệt chi hàng loạt",
        },
      },
    ],
  },
  headerActions: [
    {
      type: "custom",
      name: "duyet-chi-luong",
      label: "Phê duyệt và chi lương",
      icon: "check",
      color: "success",
      confirm: {
        kind: "confirm",
        title: "Xác nhận duyệt chi bảng lương này?",
        confirm_label: "Duyệt chi",
      },
    },
    {
      type: "custom",
      name: "tra-ve-ban-nhap",
      label: "Trả về bản nháp",
      icon: "warning",
      color: "danger",
      confirm: {
        kind: "reason",
        title: "Ghi rõ khoản cần kiểm tra lại trước khi trả về bản nháp?",
        min_reason: 8,
        confirm_label: "Trả về",
      },
    },
  ],
  actions: {
    "trinh-duyet-chi": ({ record, updateRecord }) => {
      if (record) updateRecord("bang-luong", record._key, { status: "cho_duyet" });
      return { notification: { status: "info", title: "Đã chuyển bảng lương sang chờ duyệt chi" } };
    },
    "duyet-chi-luong": ({ record, updateRecord }) => {
      if (record) {
        updateRecord("bang-luong", record._key, {
          status: "da_chi_tra",
          payment_note: "Đã phê duyệt và hoàn tất chi trả lương cho nhân viên.",
        });
      }
      return { notification: { status: "success", title: "Đã phê duyệt và chi trả bảng lương" } };
    },
    "tra-ve-ban-nhap": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("bang-luong", record._key, {
          status: "ban_nhap",
          payment_note: `Trả về rà soát: ${reason ?? "Cần kiểm tra lại số liệu phụ cấp và khấu trừ."}`,
        });
      }
      return { notification: { status: "warning", title: "Đã trả bảng lương về bản nháp" } };
    },
    "duyet-chi-hang-loat": ({ records, updateRecord }) => {
      let count = 0;
      for (const rec of records ?? []) {
        if (rec.status === "cho_duyet") {
          updateRecord("bang-luong", rec._key, { status: "da_chi_tra" });
          count += 1;
        }
      }
      return { notification: { status: "success", title: `Đã duyệt chi ${count} bảng lương` } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Kỳ lương và nhân sự",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã bảng lương", required: true, mono: true, default: "BL-5099" },
          { type: "select", name: "employee_id", label: "Nhân viên", required: true, searchable: true },
          { type: "text", name: "payroll_month", label: "Kỳ lương (năm-tháng)", required: true, mono: true, default: "2026-12" },
          { type: "date", name: "pay_date", label: "Ngày chi lương", required: true },
          { type: "number", name: "work_days", label: "Số ngày công thực tế", required: true, min: 0, max: 31, default: 22, suffix: "công" },
          { type: "select", name: "status", label: "Trạng thái", required: true, default: "ban_nhap", options: PAYROLL_STATUS_CHOICES },
        ],
      },
      {
        title: "Các khoản thu nhập và khấu trừ (Thực lĩnh tự tính bằng Tổng thu nhập trừ Tổng khấu trừ)",
        columns: 2,
        fields: [
          { type: "money", name: "base_salary", label: "Lương cơ bản", required: true, currency: "VND", min: 0, default: 18_000_000 },
          { type: "money", name: "allowance", label: "Phụ cấp ăn trưa và đi lại", required: true, currency: "VND", min: 0, default: 1_500_000 },
          { type: "money", name: "overtime_pay", label: "Tiền làm thêm giờ", required: true, currency: "VND", min: 0, default: 0 },
          { type: "money", name: "bonus", label: "Thưởng hiệu suất", required: true, currency: "VND", min: 0, default: 0 },
          { type: "money", name: "social_insurance", label: "Khấu trừ bảo hiểm bắt buộc", required: true, currency: "VND", min: 0, default: 1_890_000 },
          { type: "money", name: "income_tax", label: "Thuế thu nhập cá nhân", required: true, currency: "VND", min: 0, default: 450_000 },
          { type: "money", name: "penalty_deduction", label: "Khấu trừ khác", required: true, currency: "VND", min: 0, default: 0 },
          { type: "textarea", name: "payment_note", label: "Ghi chú chi trả", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết thu nhập và khấu trừ",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã bảng lương", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: PAYROLL_STATUS_BADGES },
          { type: "text", name: "employee.name", label: "Nhân viên" },
          { type: "text", name: "department.name", label: "Phòng ban" },
          { type: "text", name: "payroll_month", label: "Kỳ lương", mono: true },
          { type: "number", name: "work_days", label: "Ngày công thực tế", suffix: "công" },
          { type: "money", name: "base_salary", label: "Lương cơ bản", currency: "VND" },
          { type: "money", name: "allowance", label: "Phụ cấp", currency: "VND" },
          { type: "money", name: "overtime_pay", label: "Làm thêm giờ", currency: "VND" },
          { type: "money", name: "bonus", label: "Thưởng hiệu suất", currency: "VND" },
          { type: "money", name: "social_insurance", label: "Bảo hiểm bắt buộc", currency: "VND" },
          { type: "money", name: "income_tax", label: "Thuế thu nhập cá nhân", currency: "VND" },
          { type: "money", name: "penalty_deduction", label: "Khấu trừ khác", currency: "VND" },
          { type: "text", name: "payment_note", label: "Ghi chú chi trả", span: "full" },
        ],
      },
      {
        title: "Tổng hợp thực lĩnh",
        aside: true,
        entries: [
          { type: "money", name: "gross_salary", label: "Tổng thu nhập", currency: "VND" },
          { type: "money", name: "total_deduction", label: "Tổng khấu trừ", currency: "VND" },
          { type: "money", name: "net_salary", label: "Thực lĩnh chuyển khoản", currency: "VND", in_words: true },
          { type: "date", name: "pay_date", label: "Ngày chi lương", format: "date" },
          {
            type: "text",
            name: "payslip_download",
            label: "Phiếu lương mẫu",
            link: "download",
            placeholder: "Tải bản in phiếu lương mẫu",
          },
        ],
      },
    ],
  },
};
