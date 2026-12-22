// Resource `phong` (Phòng) for `khach-san`.
import type { DemoResourceSpec } from "../types";
import {
  BOOKING_STATUS_BADGES,
  BUILDING_CHOICES,
  CLEANING_TASK_STATUS_BADGES,
  HOUSEKEEPING_STATUS_BADGES,
  HOUSEKEEPING_STATUS_CHOICES,
  OCCUPANCY_STATUS_BADGES,
  OCCUPANCY_STATUS_CHOICES,
  ROOM_TYPE_BADGES,
  ROOM_TYPE_CHOICES,
} from "./shared";

export const phongResource: DemoResourceSpec = {
  slug: "phong",
  label: "Phòng",
  singularLabel: "phòng nghỉ",
  icon: "key",
  titleField: "name",
  subtitleField: "code",
  table: {
    reorderable: true,
    per_page: 25,
    columns: [
      { type: "text", name: "code", label: "Số phòng", mono: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên phòng", searchable: true, sortable: true },
      { type: "badge", name: "room_type", label: "Hạng phòng", sortable: true, options: ROOM_TYPE_BADGES },
      { type: "number", name: "floor", label: "Tầng", sortable: true, hide_below: "lg" },
      {
        type: "money",
        name: "nightly_rate",
        label: "Giá mỗi đêm",
        currency: "VND",
        sortable: true,
        summaries: ["avg", "min", "max"],
        editable: { kind: "money", min: 300_000, max: 30_000_000 },
      },
      { type: "badge", name: "occupancy_status", label: "Lưu trú", sortable: true, options: OCCUPANCY_STATUS_BADGES },
      {
        type: "badge",
        name: "housekeeping_status",
        label: "Buồng phòng",
        sortable: true,
        options: HOUSEKEEPING_STATUS_BADGES,
        editable: {
          kind: "select",
          required: true,
          options: [HOUSEKEEPING_STATUS_CHOICES[0]!, ...HOUSEKEEPING_STATUS_CHOICES.slice(1)],
        },
      },
    ],
    filters: [
      { type: "select", name: "room_type", label: "Hạng phòng", options: ROOM_TYPE_CHOICES },
      { type: "select", name: "occupancy_status", label: "Tình trạng lưu trú", display: "chips", options: OCCUPANCY_STATUS_CHOICES },
      { type: "select", name: "housekeeping_status", label: "Tình trạng buồng phòng", options: HOUSEKEEPING_STATUS_CHOICES },
    ],
    actions: [{ type: "view" }, { type: "edit" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông số phòng nghỉ",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Số phòng", required: true, mono: true, default: "P.701" },
          { type: "text", name: "name", label: "Tên hiển thị phòng", required: true, max_length: 120 },
          { type: "select", name: "building", label: "Toà lưu trú", required: true, default: "toa-bien", options: BUILDING_CHOICES },
          { type: "number", name: "floor", label: "Tầng", required: true, min: 1, max: 30, default: 3 },
          { type: "select", name: "room_type", label: "Hạng phòng", required: true, default: "cao_cap", options: ROOM_TYPE_CHOICES },
          { type: "number", name: "max_guests", label: "Sức chứa tối đa", required: true, min: 1, max: 8, default: 2, suffix: "khách" },
          { type: "money", name: "nightly_rate", label: "Giá niêm yết mỗi đêm", required: true, currency: "VND", min: 300_000, default: 1_850_000, in_words: true },
          { type: "select", name: "occupancy_status", label: "Tình trạng lưu trú", required: true, default: "trong", options: OCCUPANCY_STATUS_CHOICES },
          { type: "select", name: "housekeeping_status", label: "Tình trạng buồng phòng", required: true, default: "sach_se", options: HOUSEKEEPING_STATUS_CHOICES },
          {
            type: "checkbox_list",
            name: "amenities",
            label: "Tiện nghi có sẵn trong phòng",
            span: "full",
            options: [
              { value: "ban_cong", label: "Ban công riêng hướng thoáng" },
              { value: "bon_tam", label: "Bồn tắm nằm thư giãn" },
              { value: "ban_lam_viec", label: "Bàn làm việc ánh sáng chuẩn" },
              { value: "may_pha_ca_phe", label: "Máy pha cà phê viên nén" },
              { value: "giuong_phu", label: "Hỗ trợ kê thêm giường phụ" },
            ],
          },
          { type: "textarea", name: "notes", label: "Mô tả vị trí và ghi chú kỹ thuật", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ phòng nghỉ",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Số phòng", mono: true },
          { type: "badge", name: "room_type", label: "Hạng phòng", options: ROOM_TYPE_BADGES },
          { type: "text", name: "name", label: "Tên phòng", span: "full" },
          { type: "number", name: "floor", label: "Tầng" },
          { type: "number", name: "max_guests", label: "Sức chứa tối đa", suffix: "khách" },
          { type: "money", name: "nightly_rate", label: "Giá niêm yết mỗi đêm", currency: "VND", in_words: true },
          { type: "badge", name: "occupancy_status", label: "Tình trạng lưu trú", options: OCCUPANCY_STATUS_BADGES },
          { type: "badge", name: "housekeeping_status", label: "Trạng thái buồng phòng", options: HOUSEKEEPING_STATUS_BADGES },
          { type: "text", name: "notes", label: "Ghi chú", span: "full" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "room_id",
      schema: {
        name: "lich-su-dat-phong",
        kind: "has_many",
        title: "Các lượt đặt phòng gần đây",
        icon: "calendar",
        resource: { slug: "dat-phong", label: "Đặt phòng", singular_label: "phiếu đặt phòng" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã đặt phòng", mono: true },
            { type: "text", name: "guest.name", label: "Khách lưu trú" },
            { type: "date", name: "check_in_date", label: "Nhận phòng", format: "date" },
            { type: "date", name: "check_out_date", label: "Trả phòng", format: "date" },
            { type: "badge", name: "status", label: "Trạng thái", options: BOOKING_STATUS_BADGES },
          ],
        },
      },
    },
    {
      foreignKey: "room_id",
      schema: {
        name: "phieu-don-phong",
        kind: "has_many",
        title: "Lịch sử dọn phòng",
        icon: "check",
        resource: { slug: "don-phong", label: "Dọn phòng", singular_label: "phiếu dọn phòng" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã phiếu", mono: true },
            { type: "text", name: "staff_name", label: "Nhân viên buồng phòng" },
            { type: "date", name: "scheduled_at", label: "Giờ thực hiện", format: "datetime" },
            { type: "badge", name: "status", label: "Trạng thái", options: CLEANING_TASK_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
