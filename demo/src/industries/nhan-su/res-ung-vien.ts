// Resource declaration for `ung-vien` (Ứng viên) inside `nhan-su`.
import { maskDemoPhone } from "../../data";
import type { DemoResourceSpec } from "../types";
import {
  CANDIDATE_SOURCE_BADGES,
  CANDIDATE_SOURCE_CHOICES,
  CANDIDATE_STAGE_BADGES,
  CANDIDATE_STAGE_CHOICES,
} from "./constants";

export const ungVienResource: DemoResourceSpec = {
  slug: "ung-vien",
  label: "Ứng viên",
  singularLabel: "ứng viên",
  icon: "user",
  titleField: "full_name",
  subtitleField: "position",
  maskColumn: {
    phone: maskDemoPhone,
  },
  belongsTo: {
    "department.name": { resource: "phong-ban", foreignKey: "department_id", titleField: "name" },
    department_id: { resource: "phong-ban", titleField: "name" },
  },
  canRecord: (record) => {
    const stage = String(record.stage ?? "");
    const closed = stage === "da_nhan_viec" || stage === "tu_choi";
    return {
      update: !closed,
      delete: stage !== "da_nhan_viec",
      view: true,
      actions: {
        "moi-phong-van": stage === "ho_so_moi" || stage === "phong_van_vong_1",
        "gui-de-nghi": stage === "phong_van_chuyen_mon",
        "xac-nhan-nhan-viec": stage === "de_nghi_nhan_viec",
        "tu-choi-ung-vien": !closed,
      },
    };
  },
  tabFilter: {
    "moi-ung-tuyen": (rec) => rec.stage === "ho_so_moi",
    "dang-phong-van": (rec) => rec.stage === "phong_van_vong_1" || rec.stage === "phong_van_chuyen_mon",
    "de-nghi": (rec) => rec.stage === "de_nghi_nhan_viec",
  },
  beforeSave: (data, { db }) => {
    const dept = db.find("phong-ban", String(data.department_id ?? ""));
    return {
      ...data,
      branch: String(dept?.branch ?? data.branch ?? "vp-hcm"),
    };
  },
  table: {
    per_page: 25,
    default_sort: { column: "applied_date", direction: "desc" },
    csv_export: { filename: "danh-sach-ung-vien.csv", max_rows: 2000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "moi-ung-tuyen", label: "Hồ sơ mới", icon: "inbox", badge: true, badge_color: "neutral" },
      { slug: "dang-phong-van", label: "Đang phỏng vấn", icon: "chat", badge: true, badge_color: "info" },
      { slug: "de-nghi", label: "Đề nghị nhận việc", icon: "flag", badge: true, badge_color: "warning" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã ứng viên", mono: true, searchable: true, sortable: true },
      { type: "text", name: "full_name", label: "Ứng viên", description: "position", searchable: true, sortable: true },
      { type: "text", name: "department.name", label: "Phòng tuyển dụng", searchable: true, hide_below: "md" },
      { type: "text", name: "phone", label: "Điện thoại", masked: true, copyable: true, hide_below: "lg" },
      { type: "badge", name: "source", label: "Nguồn hồ sơ", sortable: true, options: CANDIDATE_SOURCE_BADGES, hide_below: "lg" },
      { type: "number", name: "experience_years", label: "Kinh nghiệm", suffix: "năm", sortable: true, hide_below: "md" },
      { type: "money", name: "expected_salary", label: "Mức lương mong muốn", currency: "VND", sortable: true, summaries: ["avg"] },
      { type: "badge", name: "stage", label: "Vòng tuyển dụng", sortable: true, options: CANDIDATE_STAGE_BADGES },
    ],
    filters: [
      { type: "select", name: "stage", label: "Vòng tuyển dụng", display: "chips", options: CANDIDATE_STAGE_CHOICES },
      { type: "select", name: "department_id", label: "Phòng tuyển dụng", searchable: true },
      { type: "select", name: "source", label: "Nguồn hồ sơ", options: CANDIDATE_SOURCE_CHOICES },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "moi-phong-van",
        label: "Chuyển vòng phỏng vấn kế",
        icon: "chat",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Chuyển ứng viên sang vòng phỏng vấn tiếp theo?",
          confirm_label: "Chuyển vòng",
        },
      },
      {
        type: "custom",
        name: "gui-de-nghi",
        label: "Gửi đề nghị nhận việc",
        icon: "send",
        color: "warning",
        fields: [
          {
            type: "money",
            name: "expected_salary",
            label: "Mức lương đề nghị",
            required: true,
            currency: "VND",
            min: 6_000_000,
            default: 20_000_000,
          },
        ],
      },
      {
        type: "custom",
        name: "xac-nhan-nhan-viec",
        label: "Xác nhận nhận việc",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Ứng viên đã đồng ý thư mời nhận việc?",
          confirm_label: "Đánh dấu đã nhận việc",
        },
      },
      {
        type: "custom",
        name: "tu-choi-ung-vien",
        label: "Đánh dấu không phù hợp",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Lưu lý do từ chối hồ sơ ứng viên?",
          min_reason: 8,
          confirm_label: "Xác nhận",
        },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "moi-phong-van": ({ record, updateRecord }) => {
      if (record) {
        const nextStage = record.stage === "ho_so_moi" ? "phong_van_vong_1" : "phong_van_chuyen_mon";
        updateRecord("ung-vien", record._key, { stage: nextStage });
      }
      return { notification: { status: "info", title: "Đã chuyển ứng viên sang vòng phỏng vấn tiếp theo" } };
    },
    "gui-de-nghi": ({ record, data, updateRecord }) => {
      if (record) {
        updateRecord("ung-vien", record._key, {
          stage: "de_nghi_nhan_viec",
          expected_salary: Number(data.expected_salary ?? record.expected_salary ?? 20_000_000),
        });
      }
      return { notification: { status: "success", title: "Đã gửi đề nghị nhận việc cho ứng viên" } };
    },
    "xac-nhan-nhan-viec": ({ record, updateRecord }) => {
      if (record) updateRecord("ung-vien", record._key, { stage: "da_nhan_viec" });
      return { notification: { status: "success", title: "Ứng viên đã xác nhận nhận việc" } };
    },
    "tu-choi-ung-vien": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("ung-vien", record._key, {
          stage: "tu_choi",
          notes: reason ?? "Chưa phù hợp với yêu cầu chuyên môn hiện tại.",
        });
      }
      return { notification: { status: "warning", title: "Đã cập nhật trạng thái hồ sơ ứng viên" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ ứng tuyển",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã ứng viên", required: true, mono: true, default: "UV-699" },
          { type: "text", name: "full_name", label: "Họ và tên", required: true, max_length: 120 },
          { type: "text", name: "position", label: "Vị trí ứng tuyển", required: true, max_length: 100 },
          { type: "select", name: "department_id", label: "Phòng ban tuyển dụng", required: true, searchable: true },
          { type: "text", name: "phone", label: "Số điện thoại", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 123" },
          { type: "text", name: "email", label: "Thư điện tử", required: true, input: "email", placeholder: "ung.vien@example.com" },
          { type: "select", name: "source", label: "Nguồn hồ sơ", required: true, default: "cong_viec_lam", options: CANDIDATE_SOURCE_CHOICES },
          { type: "number", name: "experience_years", label: "Số năm kinh nghiệm", required: true, min: 0, max: 40, default: 3, suffix: "năm" },
          { type: "money", name: "expected_salary", label: "Mức lương mong muốn", required: true, currency: "VND", min: 5_000_000, default: 18_000_000 },
          { type: "date", name: "applied_date", label: "Ngày nộp hồ sơ", required: true },
          { type: "select", name: "stage", label: "Vòng tuyển dụng", required: true, default: "ho_so_moi", options: CANDIDATE_STAGE_CHOICES },
          { type: "textarea", name: "notes", label: "Nhận xét phỏng vấn", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin ứng viên",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã ứng viên", mono: true, copyable: true },
          { type: "badge", name: "stage", label: "Vòng tuyển dụng", options: CANDIDATE_STAGE_BADGES },
          { type: "text", name: "full_name", label: "Họ và tên" },
          { type: "text", name: "position", label: "Vị trí ứng tuyển" },
          { type: "text", name: "department.name", label: "Phòng tuyển dụng" },
          { type: "badge", name: "source", label: "Nguồn hồ sơ", options: CANDIDATE_SOURCE_BADGES },
          { type: "text", name: "phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "email", label: "Thư điện tử", copyable: true },
          { type: "number", name: "experience_years", label: "Kinh nghiệm", suffix: "năm" },
          { type: "money", name: "expected_salary", label: "Mức lương mong muốn", currency: "VND", in_words: true },
          { type: "date", name: "applied_date", label: "Ngày nộp hồ sơ", format: "date" },
          { type: "text", name: "notes", label: "Nhận xét phỏng vấn", span: "full" },
        ],
      },
    ],
  },
};
