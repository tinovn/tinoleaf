// Resource `don-phong` (Dọn phòng) for `khach-san`.
import { toHoChiMinhDate } from "../../data";
import type { DemoResourceSpec } from "../types";
import {
  CLEANING_TASK_STATUS_BADGES,
  CLEANING_TASK_STATUS_CHOICES,
  CLEANING_TYPE_CHOICES,
} from "./shared";

const PRIORITY_BADGES = [
  { value: "thuong", label: "Bình thường", color: "neutral" as const },
  { value: "gap", label: "Ưu tiên gấp", color: "danger" as const },
] as [
  { value: string; label: string; color: "neutral" },
  { value: string; label: string; color: "danger" },
];

export const donPhongResource: DemoResourceSpec = {
  slug: "don-phong",
  label: "Dọn phòng",
  singularLabel: "phiếu dọn phòng",
  icon: "check",
  titleField: "code",
  subtitleField: "room.name",
  belongsTo: {
    "room.name": { resource: "phong", foreignKey: "room_id", titleField: "name" },
    room_id: { resource: "phong", titleField: "name" },
  },
  canRecord: (record) => {
    const st = String(record.status ?? "");
    return {
      update: true,
      delete: st !== "dang_don",
      view: true,
      actions: {
        "bat-dau-don": st === "cho_don",
        "duyet-phong-sach": st === "dang_don" || st === "cho_kiem_tra",
      },
    };
  },
  tabFilter: {
    "hom-nay": (r, db) => toHoChiMinhDate(r.scheduled_at) === db.anchorDate,
    "cho-xu-ly": (r) => r.status !== "hoan_tat",
    "uu-tien-gap": (r) => r.priority === "gap" && r.status !== "hoan_tat",
  },
  table: {
    per_page: 25,
    default_sort: { column: "scheduled_at", direction: "desc" },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "hom-nay", label: "Hôm nay", icon: "calendar", badge: true, badge_color: "info" },
      { slug: "cho-xu-ly", label: "Chưa hoàn tất", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "uu-tien-gap", label: "Ưu tiên gấp", icon: "warning", badge: true, badge_color: "danger" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã phiếu", mono: true, searchable: true, sortable: true },
      { type: "text", name: "room.name", label: "Phòng nghỉ", searchable: true, sortable: true },
      { type: "text", name: "staff_name", label: "Nhân viên buồng phòng", searchable: true, sortable: true },
      { type: "badge", name: "priority", label: "Mức ưu tiên", sortable: true, options: PRIORITY_BADGES },
      { type: "date", name: "scheduled_at", label: "Giờ giao việc", format: "datetime", sortable: true, hide_below: "md" },
      {
        type: "badge",
        name: "status",
        label: "Trạng thái",
        sortable: true,
        options: CLEANING_TASK_STATUS_BADGES,
        editable: {
          kind: "select",
          required: true,
          options: [CLEANING_TASK_STATUS_CHOICES[0]!, ...CLEANING_TASK_STATUS_CHOICES.slice(1)],
        },
      },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: CLEANING_TASK_STATUS_CHOICES },
      { type: "select", name: "task_type", label: "Loại vệ sinh", options: CLEANING_TYPE_CHOICES },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "bat-dau-don",
        label: "Bắt đầu dọn phòng",
        icon: "clock",
        color: "info",
      },
      {
        type: "custom",
        name: "duyet-phong-sach",
        label: "Duyệt phòng đạt chuẩn",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận phòng đã dọn sạch và đạt tiêu chuẩn đón khách mới?",
          confirm_label: "Duyệt đạt chuẩn",
        },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "bat-dau-don": ({ record, updateRecord }) => {
      if (record) {
        updateRecord("don-phong", record._key, { status: "dang_don" });
        if (record.room_id) updateRecord("phong", String(record.room_id), { housekeeping_status: "dang_don" });
      }
      return { notification: { status: "info", title: "Nhân viên buồng phòng đã bắt đầu dọn phòng" } };
    },
    "duyet-phong-sach": ({ record, updateRecord }) => {
      if (record) {
        updateRecord("don-phong", record._key, {
          status: "hoan_tat",
          checklist: ["ga_goi", "phong_tam", "nuoc_tra", "dieu_hoa"],
        });
        if (record.room_id) updateRecord("phong", String(record.room_id), { housekeeping_status: "sach_se" });
      }
      return { notification: { status: "success", title: "Đã duyệt phòng sạch và báo sẵn sàng cho lễ tân" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Phiếu điều phối buồng phòng",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã phiếu dọn phòng", required: true, mono: true, default: "HK-9200" },
          { type: "select", name: "room_id", label: "Phòng cần dọn", required: true, searchable: true },
          { type: "select", name: "task_type", label: "Loại công việc", required: true, default: "don_tra_phong", options: CLEANING_TYPE_CHOICES },
          { type: "text", name: "staff_name", label: "Nhân viên phụ trách", required: true, max_length: 80 },
          {
            type: "radio",
            name: "priority",
            label: "Mức độ ưu tiên",
            required: true,
            default: "thuong",
            buttons: true,
            options: [
              { value: "thuong", label: "Theo lượt thông thường", color: "neutral" },
              { value: "gap", label: "Ưu tiên đón khách sớm", color: "danger" },
            ],
          },
          { type: "datetime", name: "scheduled_at", label: "Thời điểm giao việc", required: true },
          { type: "select", name: "status", label: "Trạng thái", required: true, default: "cho_don", options: CLEANING_TASK_STATUS_CHOICES },
          {
            type: "checkbox_list",
            name: "checklist",
            label: "Hạng mục kiểm tra chuẩn phòng",
            span: "full",
            options: [
              { value: "ga_goi", label: "Thay mới toàn bộ ga giường, vỏ gối và khăn tắm" },
              { value: "phong_tam", label: "Khử khuẩn phòng tắm và bổ sung đồ dùng cá nhân" },
              { value: "nuoc_tra", label: "Bổ sung nước suối, trà và cà phê theo định mức" },
              { value: "dieu_hoa", label: "Kiểm tra điều hoà, đèn chiếu sáng và khoá cửa từ" },
            ],
          },
          { type: "textarea", name: "notes", label: "Ghi chú cho bộ phận buồng phòng", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết phiếu dọn phòng",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã phiếu", mono: true },
          { type: "badge", name: "status", label: "Trạng thái", options: CLEANING_TASK_STATUS_BADGES },
          { type: "text", name: "room.name", label: "Phòng nghỉ" },
          { type: "text", name: "staff_name", label: "Nhân viên phụ trách" },
          { type: "badge", name: "priority", label: "Mức ưu tiên", options: PRIORITY_BADGES },
          { type: "date", name: "scheduled_at", label: "Giờ giao việc", format: "datetime" },
          { type: "text", name: "notes", label: "Ghi chú", span: "full" },
        ],
      },
    ],
  },
};
