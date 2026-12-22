// Resource declaration for `nhan-vien` (Nhân viên) inside `nhan-su`.
import { maskDemoPhone } from "../../data";
import type { DemoResourceSpec } from "../types";
import {
  BRANCH_CHOICES,
  CONTRACT_TYPE_BADGES,
  CONTRACT_TYPE_CHOICES,
  EMPLOYEE_STATUS_BADGES,
  EMPLOYEE_STATUS_CHOICES,
  LEAVE_STATUS_BADGES,
  LEAVE_TYPE_BADGES,
  PAYROLL_STATUS_BADGES,
} from "./constants";

export const nhanVienResource: DemoResourceSpec = {
  slug: "nhan-vien",
  label: "Nhân viên",
  singularLabel: "nhân viên",
  icon: "users",
  titleField: "display_title",
  subtitleField: "job_title",
  conflictCheck: true,
  createAnother: true,
  beforeSave: (data) => ({
    ...data,
    display_title: `${String(data.code ?? "NV")} · ${String(data.full_name ?? "")}`.trim(),
  }),
  maskColumn: {
    phone: maskDemoPhone,
  },
  belongsTo: {
    "department.name": { resource: "phong-ban", foreignKey: "department_id", titleField: "name" },
    department_id: { resource: "phong-ban", titleField: "name" },
  },
  rowMedia: (record) => ({
    avatar:
      typeof record.avatar === "string" && record.avatar.startsWith("/")
        ? record.avatar
        : "/demo/media/avatar-1.svg",
  }),
  canRecord: (record) => {
    const status = String(record.status ?? "");
    const contract = String(record.contract_type ?? "");
    return {
      update: true,
      delete: status !== "dang_lam",
      view: true,
      actions: {
        "chuyen-chinh-thuc": contract === "thu_viec" && status === "dang_lam",
        "dieu-chuyen-phong": status === "dang_lam",
        "xac-nhan-nghi-viec": status !== "nghi_viec",
      },
    };
  },
  tabFilter: {
    "dang-lam": (rec) => rec.status === "dang_lam",
    "thu-viec": (rec) => rec.contract_type === "thu_viec" && rec.status === "dang_lam",
    "nghi-viec": (rec) => rec.status === "nghi_viec",
  },
  listKpis: {
    spec: {
      items: [
        { id: "hr-kpi-active", label: "Nhân sự đang làm việc", format: "number", icon: "users", color: "info", filter_tab: "dang-lam" },
        { id: "hr-kpi-probation", label: "Đang trong kỳ thử việc", format: "number", icon: "clock", color: "warning", filter_tab: "thu-viec" },
        { id: "hr-kpi-payroll", label: "Quỹ lương cơ bản tháng", format: "money", currency: "VND", icon: "coins", color: "success" },
        { id: "hr-kpi-official", label: "Tỉ lệ hợp đồng chính thức", format: "percent", decimals: 1, icon: "check", color: "success" },
      ],
    },
    compute: (db) => {
      const all = db.records("nhan-vien");
      const active = all.filter((r) => r.status === "dang_lam");
      const probation = active.filter((r) => r.contract_type === "thu_viec");
      const official = active.filter((r) => r.contract_type === "chinh_thuc");
      const baseSum = active.reduce((s, r) => s + Number(r.base_salary ?? 0), 0);
      const rate = active.length > 0 ? (official.length / active.length) * 100 : 0;
      return [
        { id: "hr-kpi-active", value: active.length, note: "Nhân sự đang công tác" },
        { id: "hr-kpi-probation", value: probation.length, note: "Cần đánh giá cuối kỳ" },
        { id: "hr-kpi-payroll", value: baseSum, note: "Tổng lương cơ bản tháng" },
        { id: "hr-kpi-official", value: Number(rate.toFixed(1)), note: "Trên tổng nhân sự làm việc" },
      ];
    },
  },
  table: {
    quick_view: true,
    soft_deletes: true,
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    customizable: {
      locked_columns: ["code", "full_name"],
      default_density: "default",
    },
    csv_export: { filename: "danh-sach-nhan-vien.csv", max_rows: 5000, can_export_unmasked: true },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "dang-lam", label: "Đang làm việc", icon: "check", badge: true, badge_color: "success" },
      { slug: "thu-viec", label: "Thử việc", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "nghi-viec", label: "Đã nghỉ việc", icon: "warning", badge: true, badge_color: "neutral" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "image", name: "avatar", label: "Ảnh", rounded: "full" },
      { type: "text", name: "code", label: "Mã nhân viên", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "full_name", label: "Họ và tên", description: "job_title", searchable: true, sortable: true },
      { type: "text", name: "department.name", label: "Phòng ban", searchable: true, sortable: true, hide_below: "md" },
      {
        type: "money",
        name: "base_salary",
        label: "Lương cơ bản",
        currency: "VND",
        sortable: true,
        summaries: ["sum", "avg"],
        editable: { kind: "money", min: 5_000_000, max: 200_000_000 },
      },
      { type: "badge", name: "contract_type", label: "Loại hợp đồng", sortable: true, options: CONTRACT_TYPE_BADGES, hide_below: "md" },
      {
        type: "badge",
        name: "status",
        label: "Trạng thái",
        sortable: true,
        options: EMPLOYEE_STATUS_BADGES,
        editable: {
          kind: "select",
          required: true,
          options: [EMPLOYEE_STATUS_CHOICES[0]!, ...EMPLOYEE_STATUS_CHOICES.slice(1)],
        },
      },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: EMPLOYEE_STATUS_CHOICES },
      { type: "select", name: "department_id", label: "Phòng ban", searchable: true },
      { type: "select", name: "contract_type", label: "Loại hợp đồng", options: CONTRACT_TYPE_CHOICES },
      { type: "date_range", name: "join_date", label: "Ngày vào làm", presets: true },
    ],
    advanced_filters: [
      { name: "code", label: "Mã nhân viên", kind: "text" },
      { name: "full_name", label: "Họ và tên", kind: "text" },
      { name: "base_salary", label: "Lương cơ bản", kind: "money", currency: "VND" },
      { name: "contract_type", label: "Loại hợp đồng", kind: "select", options: [CONTRACT_TYPE_CHOICES[0]!, ...CONTRACT_TYPE_CHOICES.slice(1)] },
      { name: "status", label: "Trạng thái", kind: "select", options: [EMPLOYEE_STATUS_CHOICES[0]!, ...EMPLOYEE_STATUS_CHOICES.slice(1)] },
      { name: "join_date", label: "Ngày vào làm", kind: "date" },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "chuyen-chinh-thuc",
        label: "Chuyển hợp đồng chính thức",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận nhân sự đạt yêu cầu thử việc?",
          description: "Hợp đồng sẽ chuyển sang Chính thức và mở đủ quyền lợi phép năm.",
          confirm_label: "Chuyển chính thức",
        },
      },
      {
        type: "custom",
        name: "dieu-chuyen-phong",
        label: "Điều chuyển phòng ban",
        icon: "flow",
        color: "info",
        fields: [
          { type: "select", name: "department_id", label: "Phòng ban mới", required: true, options: [
            { value: "1", label: "Kỹ thuật phần mềm" },
            { value: "2", label: "Sản phẩm và thiết kế" },
            { value: "3", label: "Kinh doanh doanh nghiệp" },
            { value: "4", label: "Chăm sóc khách hàng" },
            { value: "5", label: "Tiếp thị và truyền thông" },
            { value: "6", label: "Tài chính kế toán" },
            { value: "7", label: "Hành chính nhân sự" },
            { value: "8", label: "Vận hành hạ tầng" },
          ] },
          { type: "text", name: "job_title", label: "Chức danh mới", required: true, max_length: 100 },
        ],
      },
      {
        type: "custom",
        name: "xac-nhan-nghi-viec",
        label: "Xác nhận nghỉ việc",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Cập nhật trạng thái đã nghỉ việc?",
          description: "Ghi rõ lý do để lưu hồ sơ bàn giao và tính quyết toán phép năm.",
          confirm_label: "Xác nhận nghỉ việc",
          min_reason: 8,
        },
      },
      { type: "delete" },
      { type: "restore" },
      { type: "force_delete" },
    ],
    bulk_actions: [
      {
        type: "custom",
        name: "chuyen-chinh-thuc-hang-loat",
        label: "Chuyển chính thức các hồ sơ thử việc",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Chuyển sang chính thức toàn bộ nhân sự thử việc đang chọn?",
          confirm_label: "Xác nhận",
        },
      },
      { type: "bulk_delete" },
      { type: "bulk_restore" },
      { type: "bulk_force_delete" },
    ],
  },
  headerActions: [
    {
      type: "custom",
      name: "chuyen-chinh-thuc",
      label: "Chuyển chính thức",
      icon: "check",
      color: "success",
      confirm: {
        kind: "confirm",
        title: "Chuyển nhân sự này sang hợp đồng chính thức?",
        confirm_label: "Xác nhận",
      },
    },
    {
      type: "custom",
      name: "xac-nhan-nghi-viec",
      label: "Xác nhận nghỉ việc",
      icon: "warning",
      color: "danger",
      confirm: {
        kind: "reason",
        title: "Cập nhật hồ sơ sang đã nghỉ việc?",
        min_reason: 8,
        confirm_label: "Xác nhận",
      },
    },
  ],
  actions: {
    "chuyen-chinh-thuc": ({ record, updateRecord }) => {
      if (record) {
        updateRecord("nhan-vien", record._key, {
          contract_type: "chinh_thuc",
          probation_end_date: null,
          annual_leave_balance: Math.max(12, Number(record.annual_leave_balance ?? 0)),
        });
      }
      return {
        notification: { status: "success", title: "Đã chuyển sang hợp đồng chính thức" },
      };
    },
    "dieu-chuyen-phong": ({ record, data, db, updateRecord }) => {
      if (record) {
        const nextDeptId = String(data.department_id ?? record.department_id ?? "1");
        const dept = db.find("phong-ban", nextDeptId);
        updateRecord("nhan-vien", record._key, {
          department_id: nextDeptId,
          branch: String(dept?.branch ?? record.branch ?? "vp-hcm"),
          job_title: String(data.job_title ?? record.job_title ?? ""),
        });
      }
      return {
        notification: { status: "info", title: "Đã cập nhật quyết định điều chuyển phòng ban" },
      };
    },
    "xac-nhan-nghi-viec": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("nhan-vien", record._key, {
          status: "nghi_viec",
          annual_leave_balance: 0,
          leave_reason: reason ?? "Chấm dứt hợp đồng theo thoả thuận.",
        });
      }
      return {
        notification: { status: "warning", title: "Đã cập nhật trạng thái nghỉ việc" },
      };
    },
    "chuyen-chinh-thuc-hang-loat": ({ records, updateRecord }) => {
      let count = 0;
      for (const rec of records ?? []) {
        if (rec.contract_type === "thu_viec" && rec.status === "dang_lam") {
          updateRecord("nhan-vien", rec._key, { contract_type: "chinh_thuc", probation_end_date: null });
          count += 1;
        }
      }
      return {
        notification: { status: "success", title: `Đã chuyển chính thức ${count} nhân sự` },
      };
    },
  },
  form: {
    columns: 2,
    sections: [],
    tabs: [
      {
        id: "ho-so-ca-nhan",
        label: "Hồ sơ cá nhân",
        icon: "user",
        sections: [
          {
            title: "Thông tin định danh và liên hệ",
            columns: 2,
            fields: [],
            items: [
              {
                type: "fieldset",
                title: "Thông tin cơ bản",
                columns: 2,
                fields: [
                  { type: "text", name: "code", label: "Mã nhân viên", required: true, mono: true, default: "NV-1120", max_length: 20 },
                  { type: "text", name: "full_name", label: "Họ và tên", required: true, max_length: 120 },
                  {
                    type: "radio",
                    name: "gender",
                    label: "Giới tính",
                    required: true,
                    default: "female",
                    options: [
                      { value: "female", label: "Nữ" },
                      { value: "male", label: "Nam" },
                    ],
                  },
                  { type: "date", name: "join_date", label: "Ngày vào làm", required: true, lunar: true },
                ],
              },
              {
                type: "fieldset",
                title: "Thông tin liên hệ",
                columns: 2,
                fields: [
                  { type: "text", name: "phone", label: "Số điện thoại", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 123" },
                  { type: "text", name: "email", label: "Thư điện tử công việc", required: true, input: "email", placeholder: "nhan.su@example.com" },
                  { type: "text", name: "address", label: "Địa chỉ liên hệ", span: "full", max_length: 200 },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "cong-viec-dai-ngo",
        label: "Công việc và đãi ngộ",
        icon: "coins",
        sections: [
          {
            title: "Vị trí công tác và thu nhập",
            columns: 2,
            fields: [
              { type: "select", name: "department_id", label: "Phòng ban", required: true, searchable: true, keep_on_create_another: true },
              { type: "select", name: "branch", label: "Văn phòng làm việc", required: true, default: "vp-hcm", options: BRANCH_CHOICES, keep_on_create_another: true },
              { type: "text", name: "job_title", label: "Chức danh", required: true, max_length: 100 },
              { type: "select", name: "contract_type", label: "Loại hợp đồng", required: true, default: "thu_viec", options: CONTRACT_TYPE_CHOICES },
              {
                type: "date",
                name: "probation_end_date",
                label: "Ngày hết hạn thử việc",
                visible_when: { field: "contract_type", op: "eq", value: "thu_viec" },
              },
              { type: "money", name: "base_salary", label: "Lương cơ bản tháng", required: true, currency: "VND", min: 5_000_000, default: 18_000_000, in_words: true },
              { type: "number", name: "annual_leave_balance", label: "Số ngày phép năm còn lại", required: true, min: 0, max: 30, default: 12, suffix: "ngày" },
              { type: "select", name: "status", label: "Trạng thái làm việc", required: true, default: "dang_lam", options: EMPLOYEE_STATUS_CHOICES },
              {
                type: "textarea",
                name: "leave_reason",
                label: "Lý do nghỉ việc",
                span: "full",
                rows: 2,
                visible_when: { field: "status", op: "eq", value: "nghi_viec" },
              },
              {
                type: "tags",
                name: "skills",
                label: "Kỹ năng chuyên môn",
                span: "full",
                suggestions: ["Quản lý dự án", "Phân tích dữ liệu", "Giao tiếp khách hàng", "Tiếng Anh thương mại"],
                max_items: 6,
              },
              { type: "textarea", name: "notes", label: "Ghi chú nhân sự", span: "full", rows: 2 },
            ],
          },
        ],
      },
    ],
  },
  infolistEntryVisible: (entryName, record) => {
    if (entryName === "notes") return typeof record.notes === "string" && record.notes.trim().length > 0;
    return true;
  },
  quickViewInfolist: {
    columns: 1,
    sections: [
      {
        title: "Tóm tắt hồ sơ nhân viên",
        columns: 1,
        entries: [
          { type: "text", name: "code", label: "Mã nhân viên", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: EMPLOYEE_STATUS_BADGES },
          { type: "text", name: "full_name", label: "Họ và tên" },
          { type: "text", name: "job_title", label: "Chức danh" },
          { type: "text", name: "department.name", label: "Phòng ban" },
          { type: "badge", name: "contract_type", label: "Loại hợp đồng", options: CONTRACT_TYPE_BADGES },
          { type: "money", name: "base_salary", label: "Lương cơ bản", currency: "VND" },
          { type: "number", name: "annual_leave_balance", label: "Phép năm còn lại", suffix: "ngày" },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ nhân sự",
        columns: 2,
        entries: [
          { type: "image", name: "avatar", label: "Ảnh hồ sơ" },
          { type: "text", name: "code", label: "Mã nhân viên", mono: true, copyable: true },
          { type: "text", name: "full_name", label: "Họ và tên" },
          { type: "text", name: "job_title", label: "Chức danh" },
          { type: "text", name: "department.name", label: "Phòng ban" },
          { type: "badge", name: "contract_type", label: "Loại hợp đồng", options: CONTRACT_TYPE_BADGES },
          { type: "text", name: "phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "email", label: "Thư điện tử", copyable: true },
          { type: "date", name: "join_date", label: "Ngày vào làm", format: "date", lunar: true },
          { type: "text", name: "address", label: "Địa chỉ", span: "full" },
        ],
      },
      {
        title: "Trạng thái và đãi ngộ",
        aside: true,
        entries: [
          { type: "badge", name: "status", label: "Trạng thái", options: EMPLOYEE_STATUS_BADGES },
          { type: "money", name: "base_salary", label: "Lương cơ bản", currency: "VND", in_words: true },
          { type: "number", name: "annual_leave_balance", label: "Phép năm còn lại", suffix: "ngày" },
          { type: "text", name: "notes", label: "Ghi chú" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "employee_id",
      schema: {
        name: "lich-su-nghi-phep",
        kind: "has_many",
        title: "Đơn nghỉ phép của nhân viên",
        icon: "calendar",
        resource: { slug: "nghi-phep", label: "Nghỉ phép", singular_label: "đơn nghỉ phép" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã đơn", mono: true },
            { type: "badge", name: "leave_type", label: "Loại nghỉ", options: LEAVE_TYPE_BADGES },
            { type: "date", name: "start_date", label: "Từ ngày", format: "date" },
            { type: "date", name: "end_date", label: "Đến ngày", format: "date" },
            { type: "number", name: "days_count", label: "Số ngày", suffix: "ngày" },
            { type: "badge", name: "status", label: "Trạng thái", options: LEAVE_STATUS_BADGES },
          ],
        },
      },
    },
    {
      foreignKey: "employee_id",
      hiddenOnEdit: true,
      schema: {
        name: "lich-su-bang-luong",
        kind: "has_many",
        title: "Bảng lương các kỳ gần nhất",
        icon: "coins",
        resource: { slug: "bang-luong", label: "Bảng lương", singular_label: "bảng lương" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã bảng lương", mono: true },
            { type: "text", name: "payroll_month", label: "Kỳ lương", mono: true },
            { type: "money", name: "gross_salary", label: "Tổng thu nhập", currency: "VND" },
            { type: "money", name: "total_deduction", label: "Tổng khấu trừ", currency: "VND" },
            { type: "money", name: "net_salary", label: "Thực lĩnh", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: PAYROLL_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
