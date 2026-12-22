// Resource `ban` (Bàn) for `nha-hang`.
import type { DemoResourceSpec } from "../types";
import { BILL_STATUS_BADGES, RESERVATION_STATUS_BADGES, TABLE_STATUS_BADGES, TABLE_STATUS_CHOICES, ZONE_CHOICES } from "./shared";

export const banResource: DemoResourceSpec = {
  slug: "ban",
  label: "Bàn",
  singularLabel: "bàn ăn",
  icon: "grid",
  titleField: "name",
  subtitleField: "code",
  canRecord: (record) => ({
    update: true,
    delete: record.status !== "dang_phuc_vu",
    view: true,
    actions: {
      "don-xong-ban": record.status === "can_don",
      "mo-ban-phuc-vu": record.status === "trong" || record.status === "da_dat",
    },
  }),
  table: {
    reorderable: true,
    per_page: 25,
    columns: [
      { type: "text", name: "code", label: "Mã bàn", mono: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên bàn", description: "notes", searchable: true, sortable: true },
      { type: "number", name: "seats", label: "Số ghế", suffix: "ghế", sortable: true, summaries: ["sum", "avg"] },
      { type: "money", name: "min_spend", label: "Chi tiêu tối thiểu", currency: "VND", sortable: true, hide_below: "md" },
      {
        type: "badge",
        name: "status",
        label: "Trạng thái bàn",
        sortable: true,
        options: TABLE_STATUS_BADGES,
        editable: {
          kind: "select",
          required: true,
          options: [TABLE_STATUS_CHOICES[0]!, ...TABLE_STATUS_CHOICES.slice(1)],
        },
      },
      { type: "toggle", name: "active", label: "Mở đón khách", sortable: true, hide_below: "lg" },
    ],
    filters: [
      { type: "select", name: "zone", label: "Khu vực", options: ZONE_CHOICES },
      { type: "select", name: "status", label: "Trạng thái bàn", display: "chips", options: TABLE_STATUS_CHOICES },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "don-xong-ban",
        label: "Đã dọn sạch bàn",
        icon: "check",
        color: "success",
      },
      {
        type: "custom",
        name: "mo-ban-phuc-vu",
        label: "Mở bàn phục vụ",
        icon: "crown",
        color: "info",
      },
    ],
  },
  actions: {
    "don-xong-ban": ({ record, updateRecord }) => {
      if (record) updateRecord("ban", record._key, { status: "trong" });
      return { notification: { status: "success", title: "Bàn đã sẵn sàng đón lượt khách mới" } };
    },
    "mo-ban-phuc-vu": ({ record, updateRecord }) => {
      if (record) updateRecord("ban", record._key, { status: "dang_phuc_vu" });
      return { notification: { status: "info", title: "Đã chuyển bàn sang trạng thái đang phục vụ" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Cấu hình bàn phục vụ",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã bàn", required: true, mono: true, default: "BN-30" },
          { type: "text", name: "name", label: "Tên bàn hoặc phòng", required: true, max_length: 80 },
          { type: "select", name: "zone", label: "Khu vực", required: true, default: "tang-tret", options: ZONE_CHOICES },
          { type: "number", name: "seats", label: "Số ghế tiêu chuẩn", required: true, min: 2, max: 30, default: 4, suffix: "ghế" },
          { type: "money", name: "min_spend", label: "Mức chi tiêu tối thiểu", currency: "VND", min: 0, default: 0 },
          { type: "select", name: "status", label: "Trạng thái hiện tại", required: true, default: "trong", options: TABLE_STATUS_CHOICES },
          { type: "toggle", name: "active", label: "Đang mở phục vụ", default: true },
          { type: "textarea", name: "notes", label: "Ghi chú vị trí bàn", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin bàn ăn",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã bàn", mono: true },
          { type: "badge", name: "status", label: "Trạng thái hiện tại", options: TABLE_STATUS_BADGES },
          { type: "text", name: "name", label: "Tên bàn" },
          { type: "number", name: "seats", label: "Sức chứa", suffix: "ghế" },
          { type: "money", name: "min_spend", label: "Chi tiêu tối thiểu", currency: "VND" },
          { type: "boolean", name: "active", label: "Đang mở đón khách" },
          { type: "text", name: "notes", label: "Ghi chú", span: "full" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "table_id",
      schema: {
        name: "lich-dat-ban",
        kind: "has_many",
        title: "Các lượt đặt bàn tại vị trí này",
        icon: "calendar",
        resource: { slug: "dat-ban", label: "Đặt bàn", singular_label: "lượt đặt bàn" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã đặt bàn", mono: true },
            { type: "text", name: "guest_name", label: "Khách đặt" },
            { type: "date", name: "reserved_at", label: "Giờ hẹn", format: "datetime" },
            { type: "number", name: "party_size", label: "Số khách", suffix: "khách" },
            { type: "badge", name: "status", label: "Trạng thái", options: RESERVATION_STATUS_BADGES },
          ],
        },
      },
    },
    {
      foreignKey: "table_id",
      schema: {
        name: "hoa-don-tai-ban",
        kind: "has_many",
        title: "Hoá đơn phục vụ gần đây",
        icon: "clipboard",
        resource: { slug: "hoa-don", label: "Hoá đơn", singular_label: "hoá đơn" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã hoá đơn", mono: true },
            { type: "date", name: "opened_at", label: "Thời điểm mở", format: "datetime" },
            { type: "money", name: "total_amount", label: "Tổng cộng", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: BILL_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
