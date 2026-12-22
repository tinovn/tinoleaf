// Resource `hoc-vien` (Học viên) for `dao-tao`.
import { maskDemoPhone } from "../../data";
import type { DemoResourceSpec } from "../types";
import { ATTENDANCE_STATUS_BADGES, STUDENT_TUITION_BADGES, TUITION_INVOICE_BADGES } from "./shared";

export const hocVienResource: DemoResourceSpec = {
  slug: "hoc-vien",
  label: "Học viên",
  singularLabel: "học viên",
  icon: "users",
  titleField: "full_name",
  subtitleField: "code",
  belongsTo: {
    "class.name": { resource: "lop-hoc", foreignKey: "class_id", titleField: "name" },
    class_id: { resource: "lop-hoc", titleField: "name" },
  },
  maskColumn: {
    phone: maskDemoPhone,
  },
  canRecord: (record) => ({
    update: true,
    delete: true,
    view: true,
    actions: {
      "bao-luu-hoc-vien": record.tuition_status !== "bao_luu",
      "kich-hoat-lai": record.tuition_status === "bao_luu",
    },
  }),
  tabFilter: {
    "da-dong-du": (r) => r.tuition_status === "da_dong_du",
    "con-cong-no": (r) => r.tuition_status === "con_no",
    "bao-luu": (r) => r.tuition_status === "bao_luu",
  },
  table: {
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    csv_export: { filename: "danh-sach-hoc-vien.csv", max_rows: 5000, can_export_unmasked: true },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "da-dong-du", label: "Đã đóng đủ", icon: "check", badge: true, badge_color: "success" },
      { slug: "con-cong-no", label: "Còn công nợ", icon: "warning", badge: true, badge_color: "warning" },
      { slug: "bao-luu", label: "Đang bảo lưu", icon: "hourglass", badge: true, badge_color: "neutral" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã học viên", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "full_name", label: "Họ và tên", description: "email", searchable: true, sortable: true },
      { type: "text", name: "phone", label: "Số điện thoại", masked: true, copyable: true, searchable: true },
      { type: "text", name: "class.name", label: "Lớp đang theo học", searchable: true, sortable: true, limit: 34, hide_below: "md" },
      { type: "date", name: "enrolled_at", label: "Ngày ghi danh", format: "date", sortable: true, hide_below: "lg" },
      { type: "number", name: "attendance_rate", label: "Chuyên cần", suffix: "%", sortable: true, summaries: ["avg"] },
      { type: "badge", name: "tuition_status", label: "Trạng thái học phí", sortable: true, options: STUDENT_TUITION_BADGES },
    ],
    filters: [
      {
        type: "select",
        name: "tuition_status",
        label: "Học phí",
        display: "chips",
        options: STUDENT_TUITION_BADGES.map((b) => ({ value: b.value, label: b.label })),
      },
      { type: "select", name: "class_id", label: "Lớp học", searchable: true },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "bao-luu-hoc-vien",
        label: "Bảo lưu kết quả",
        icon: "hourglass",
        color: "warning",
        confirm: {
          kind: "reason",
          title: "Xác nhận bảo lưu cho học viên này?",
          description: "Ghi rõ lý do và thời gian dự kiến quay lại lớp.",
          confirm_label: "Lưu bảo lưu",
          min_reason: 8,
        },
      },
      {
        type: "custom",
        name: "kich-hoat-lai",
        label: "Quay lại học",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Kích hoạt lại trạng thái theo học cho học viên?",
          confirm_label: "Kích hoạt lại",
        },
      },
      { type: "delete" },
    ],
    bulk_actions: [{ type: "bulk_delete" }],
  },
  actions: {
    "bao-luu-hoc-vien": ({ record, reason, updateRecord }) => {
      if (record) updateRecord("hoc-vien", record._key, { tuition_status: "bao_luu", study_notes: reason ?? "Đang bảo lưu theo đề nghị." });
      return { notification: { status: "warning", title: "Đã chuyển học viên sang trạng thái bảo lưu" } };
    },
    "kich-hoat-lai": ({ record, updateRecord }) => {
      if (record) updateRecord("hoc-vien", record._key, { tuition_status: "da_dong_du" });
      return { notification: { status: "success", title: "Đã kích hoạt lại hồ sơ học viên" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ học viên",
        columns: 2,
        fields: [],
        items: [
          {
            type: "fieldset",
            title: "Thông tin cá nhân",
            columns: 2,
            fields: [
              { type: "text", name: "code", label: "Mã học viên", required: true, mono: true, default: "HV-1199" },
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
              { type: "date", name: "birth_date", label: "Ngày sinh", required: true, lunar: true },
            ],
          },
          {
            type: "fieldset",
            title: "Liên hệ và phụ huynh",
            columns: 2,
            fields: [
              { type: "text", name: "phone", label: "Số điện thoại", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 123" },
              { type: "text", name: "email", label: "Thư điện tử", required: true, input: "email", placeholder: "hoc.vien@example.com" },
              { type: "text", name: "guardian_name", label: "Họ tên phụ huynh (nếu có)", max_length: 120 },
              { type: "text", name: "guardian_phone", label: "Điện thoại phụ huynh", input: "tel", placeholder: "0900 000 456" },
              { type: "text", name: "address", label: "Địa chỉ liên hệ", span: "full", max_length: 200 },
            ],
          },
        ],
      },
      {
        title: "Xếp lớp và mục tiêu",
        aside: true,
        fields: [
          { type: "select", name: "class_id", label: "Lớp theo học", required: true, searchable: true },
          { type: "date", name: "enrolled_at", label: "Ngày ghi danh", required: true },
          {
            type: "select",
            name: "tuition_status",
            label: "Trạng thái học phí",
            required: true,
            default: "da_dong_du",
            options: STUDENT_TUITION_BADGES.map((b) => ({ value: b.value, label: b.label })),
          },
          {
            type: "checkbox_list",
            name: "goals",
            label: "Mục tiêu học tập",
            options: [
              { value: "giao_tiep", label: "Giao tiếp tự tin trong công việc" },
              { value: "thi_chung_chi", label: "Đạt chứng chỉ đầu ra theo chuẩn" },
              { value: "chuyen_nghe", label: "Chuyển đổi sang nghề nghiệp mới" },
              { value: "nang_cao_nghiep_vu", label: "Nâng cao kỹ năng chuyên môn hiện tại" },
            ],
          },
          {
            type: "tags",
            name: "tags",
            label: "Nhãn theo dõi",
            suggestions: ["Học bổng đầu vào", "Ưu tiên ca tối", "Cần kèm bài tập", "Học viên cũ"],
            max_items: 5,
          },
          { type: "textarea", name: "study_notes", label: "Ghi chú học tập", rows: 3, max_length: 300 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin học viên",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã học viên", mono: true, copyable: true },
          { type: "text", name: "full_name", label: "Họ và tên" },
          { type: "text", name: "phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "email", label: "Thư điện tử", copyable: true },
          { type: "date", name: "birth_date", label: "Ngày sinh", format: "date", lunar: true },
          { type: "text", name: "class.name", label: "Lớp đang theo học" },
          { type: "text", name: "guardian_name", label: "Phụ huynh liên hệ", placeholder: "Học viên tự liên hệ" },
          { type: "text", name: "guardian_phone", label: "Điện thoại phụ huynh", placeholder: "Không có" },
          { type: "text", name: "address", label: "Địa chỉ", span: "full" },
        ],
      },
      {
        title: "Tiến độ và học phí",
        aside: true,
        entries: [
          { type: "badge", name: "tuition_status", label: "Trạng thái học phí", options: STUDENT_TUITION_BADGES },
          { type: "number", name: "attendance_rate", label: "Tỉ lệ chuyên cần", suffix: "%" },
          { type: "date", name: "enrolled_at", label: "Ngày ghi danh", format: "date" },
          { type: "text", name: "study_notes", label: "Ghi chú học tập", placeholder: "Học tập ổn định" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "student_id",
      schema: {
        name: "phieu-hoc-phi",
        kind: "has_many",
        title: "Lịch sử phiếu thu học phí",
        icon: "coins",
        resource: { slug: "hoc-phi", label: "Học phí", singular_label: "phiếu học phí" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã phiếu", mono: true },
            { type: "date", name: "issued_at", label: "Ngày lập", format: "datetime" },
            { type: "money", name: "total_amount", label: "Phải thu", currency: "VND" },
            { type: "money", name: "remaining_amount", label: "Còn lại", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: TUITION_INVOICE_BADGES },
          ],
        },
      },
    },
    {
      foreignKey: "student_id",
      schema: {
        name: "nhat-ky-diem-danh",
        kind: "has_many",
        title: "Lịch sử điểm danh",
        icon: "check",
        resource: { slug: "diem-danh", label: "Điểm danh", singular_label: "lượt điểm danh" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "date", name: "session_date", label: "Ngày học", format: "date", sortable: true },
            { type: "badge", name: "status", label: "Trạng thái", options: ATTENDANCE_STATUS_BADGES },
            { type: "toggle", name: "homework_done", label: "Bài tập" },
            { type: "text", name: "remark", label: "Nhận xét", limit: 48 },
          ],
        },
      },
    },
  ],
};
