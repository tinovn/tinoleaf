// Driver (`tai-xe`), Vehicle (`xe`), and Route (`tuyen`) resources for `van-chuyen`.
import type { DemoResourceSpec } from "../../types";
import {
  DRIVER_STATUS_BADGES,
  HUB_CHOICES,
  LICENSE_CLASS_CHOICES,
  SHIPMENT_STATUS_BADGES,
  VEHICLE_STATUS_BADGES,
  VEHICLE_TYPE_CHOICES,
} from "./shared";

export const taiXeResource: DemoResourceSpec = {
  slug: "tai-xe",
  label: "Tài xế",
  singularLabel: "tài xế",
  icon: "user",
  titleField: "full_name",
  subtitleField: "code",
  belongsTo: {
    "route.name": { resource: "tuyen", foreignKey: "route_id", titleField: "name" },
    "vehicle.code": { resource: "xe", foreignKey: "vehicle_id", titleField: "code" },
    route_id: { resource: "tuyen", titleField: "name" },
    vehicle_id: { resource: "xe", titleField: "code" },
  },
  rowMedia: (record) => ({
    avatar:
      typeof record.avatar === "string" && record.avatar.startsWith("/")
        ? record.avatar
        : "/demo/media/avatar-1.svg",
  }),
  table: {
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    columns: [
      { type: "image", name: "avatar", label: "Ảnh", rounded: "full" },
      { type: "text", name: "code", label: "Mã tài xế", mono: true, searchable: true, sortable: true },
      { type: "text", name: "full_name", label: "Họ và tên", searchable: true, sortable: true },
      { type: "text", name: "phone", label: "Điện thoại", copyable: true, hide_below: "md" },
      { type: "text", name: "route.name", label: "Tuyến phụ trách", searchable: true, hide_below: "lg", limit: 28 },
      { type: "text", name: "vehicle.code", label: "Mã xe", mono: true, hide_below: "md" },
      { type: "number", name: "completed_deliveries", label: "Đơn đã giao", suffix: "đơn", sortable: true, summaries: ["sum", "avg"] },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: DRIVER_STATUS_BADGES },
    ],
    filters: [
      {
        type: "select",
        name: "status",
        label: "Trạng thái",
        display: "chips",
        options: DRIVER_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
      },
      { type: "select", name: "route_id", label: "Tuyến phụ trách", searchable: true },
    ],
    actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ tài xế",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã tài xế", required: true, mono: true, default: "TX-025" },
          { type: "text", name: "full_name", label: "Họ và tên", required: true, max_length: 120 },
          { type: "text", name: "phone", label: "Số điện thoại", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 815" },
          { type: "text", name: "email", label: "Thư điện tử", required: true, input: "email", placeholder: "tai.xe@example.com" },
          {
            type: "radio",
            name: "license_class",
            label: "Hạng giấy phép lái xe",
            required: true,
            default: "hang_b2",
            buttons: true,
            span: "full",
            options: LICENSE_CLASS_CHOICES,
          },
          { type: "select", name: "hub", label: "Trung tâm trực thuộc", required: true, default: "tram-hcm", options: HUB_CHOICES },
          { type: "select", name: "route_id", label: "Tuyến phụ trách chính", required: true, searchable: true },
          { type: "select", name: "vehicle_id", label: "Phương tiện giao nhận", required: true, searchable: true },
          {
            type: "select",
            name: "status",
            label: "Trạng thái làm việc",
            required: true,
            default: "san_sang",
            options: DRIVER_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
          },
          { type: "textarea", name: "notes", label: "Ghi chú tuyến chạy", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin tài xế",
        columns: 2,
        entries: [
          { type: "image", name: "avatar", label: "Ảnh chân dung" },
          { type: "text", name: "code", label: "Mã tài xế", mono: true },
          { type: "text", name: "full_name", label: "Họ và tên" },
          { type: "badge", name: "status", label: "Trạng thái", options: DRIVER_STATUS_BADGES },
          { type: "text", name: "phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "email", label: "Thư điện tử", copyable: true },
          { type: "text", name: "route.name", label: "Tuyến phụ trách" },
          { type: "text", name: "vehicle.code", label: "Mã phương tiện", mono: true },
          { type: "number", name: "completed_deliveries", label: "Tổng vận đơn giao thành công", suffix: "đơn" },
          { type: "text", name: "notes", label: "Ghi chú", span: "full" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "driver_id",
      schema: {
        name: "van-don-phu-trach",
        kind: "has_many",
        title: "Vận đơn do tài xế đảm nhận",
        icon: "send",
        resource: { slug: "van-don", label: "Vận đơn", singular_label: "vận đơn" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã vận đơn", mono: true },
            { type: "text", name: "recipient_name", label: "Người nhận" },
            { type: "money", name: "cod_amount", label: "Tiền thu hộ", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: SHIPMENT_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};

export const xeResource: DemoResourceSpec = {
  slug: "xe",
  label: "Xe",
  singularLabel: "phương tiện",
  icon: "cube",
  titleField: "code",
  subtitleField: "fleet_tag",
  validate: (input) => {
    const last = typeof input.last_maintenance_date === "string" ? input.last_maintenance_date : "";
    const next = typeof input.next_maintenance_date === "string" ? input.next_maintenance_date : "";
    if (last && next && next <= last) {
      return { next_maintenance_date: ["Ngày bảo trì kế tiếp phải sau ngày bảo trì gần nhất."] };
    }
    return undefined;
  },
  canRecord: (record) => ({
    update: true,
    delete: record.status !== "hoat_dong",
    view: true,
    actions: {
      "dua-vao-bao-tri": record.status !== "bao_tri",
      "hoan-tat-bao-tri": record.status === "bao_tri",
    },
  }),
  table: {
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    columns: [
      { type: "text", name: "code", label: "Mã xe đội", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "fleet_tag", label: "Ký hiệu quản lý", mono: true, searchable: true, hide_below: "md" },
      {
        type: "badge",
        name: "vehicle_type",
        label: "Loại xe",
        sortable: true,
        options: [
          { value: "xe_van_noi_thanh", label: "Xe tải van nội thành", color: "info" },
          { value: "xe_tai_nhe", label: "Xe tải nhẹ 1,5 tấn", color: "success" },
          { value: "xe_tai_trung", label: "Xe tải trung 3,5 tấn", color: "warning" },
          { value: "xe_tai_thung", label: "Xe tải thùng 8 tấn", color: "neutral" },
        ],
      },
      { type: "number", name: "payload_kg", label: "Tải trọng", suffix: "kg", sortable: true, summaries: ["sum"] },
      { type: "number", name: "odometer_km", label: "Số kilômét", suffix: "km", sortable: true, hide_below: "lg" },
      { type: "date", name: "next_maintenance_date", label: "Hạn bảo trì", format: "date", sortable: true, hide_below: "md" },
      { type: "badge", name: "status", label: "Tình trạng", sortable: true, options: VEHICLE_STATUS_BADGES },
    ],
    filters: [
      {
        type: "select",
        name: "status",
        label: "Tình trạng",
        display: "chips",
        options: VEHICLE_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
      },
      { type: "select", name: "vehicle_type", label: "Loại xe", options: VEHICLE_TYPE_CHOICES },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "dua-vao-bao-tri",
        label: "Đưa vào bảo trì",
        icon: "gear",
        color: "warning",
        confirm: { kind: "reason", title: "Chuyển phương tiện sang trạng thái bảo trì?", min_reason: 6, confirm_label: "Xác nhận" },
      },
      {
        type: "custom",
        name: "hoan-tat-bao-tri",
        label: "Hoàn tất bảo trì",
        icon: "check",
        color: "success",
        confirm: { kind: "confirm", title: "Đưa phương tiện trở lại hoạt động khai thác?", confirm_label: "Hoạt động lại" },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "dua-vao-bao-tri": ({ record, reason, updateRecord }) => {
      if (record) updateRecord("xe", record._key, { status: "bao_tri", notes: reason ?? "Bảo trì định kỳ." });
      return { notification: { status: "warning", title: "Đã chuyển phương tiện vào xưởng bảo trì" } };
    },
    "hoan-tat-bao-tri": ({ record, updateRecord }) => {
      if (record) updateRecord("xe", record._key, { status: "hoat_dong", notes: "Đã hoàn tất bảo trì và kiểm tra an toàn." });
      return { notification: { status: "success", title: "Phương tiện đã sẵn sàng khai thác tuyến" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ phương tiện vận tải",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã xe đội", required: true, mono: true, default: "XE-020" },
          { type: "text", name: "fleet_tag", label: "Ký hiệu quản lý", required: true, mono: true, default: "DOI-XE-120" },
          { type: "select", name: "vehicle_type", label: "Loại phương tiện", required: true, default: "xe_tai_nhe", options: VEHICLE_TYPE_CHOICES },
          { type: "number", name: "payload_kg", label: "Tải trọng cho phép", required: true, min: 100, max: 30_000, default: 1500, suffix: "kg" },
          { type: "select", name: "hub", label: "Trung tâm quản lý", required: true, default: "tram-hcm", options: HUB_CHOICES },
          { type: "number", name: "odometer_km", label: "Số kilômét hiện tại", required: true, min: 0, default: 10_000, suffix: "km" },
          { type: "date", name: "last_maintenance_date", label: "Ngày bảo trì gần nhất", required: true },
          { type: "date", name: "next_maintenance_date", label: "Ngày bảo trì kế tiếp", required: true },
          {
            type: "select",
            name: "status",
            label: "Tình trạng",
            required: true,
            default: "hoat_dong",
            options: VEHICLE_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
          },
          { type: "textarea", name: "notes", label: "Nhật ký kỹ thuật", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông số phương tiện",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã xe đội", mono: true },
          { type: "badge", name: "status", label: "Tình trạng", options: VEHICLE_STATUS_BADGES },
          { type: "text", name: "fleet_tag", label: "Ký hiệu quản lý", mono: true },
          { type: "number", name: "payload_kg", label: "Tải trọng", suffix: "kg" },
          { type: "number", name: "odometer_km", label: "Số kilômét đã chạy", suffix: "km" },
          { type: "date", name: "last_maintenance_date", label: "Bảo trì gần nhất", format: "date" },
          { type: "date", name: "next_maintenance_date", label: "Hạn bảo trì kế tiếp", format: "date" },
          { type: "text", name: "notes", label: "Ghi chú kỹ thuật", span: "full" },
        ],
      },
    ],
  },
};

export const tuyenResource: DemoResourceSpec = {
  slug: "tuyen",
  label: "Tuyến",
  singularLabel: "tuyến vận chuyển",
  icon: "flow",
  titleField: "name",
  subtitleField: "code",
  table: {
    reorderable: true,
    per_page: 25,
    columns: [
      { type: "text", name: "code", label: "Mã tuyến", mono: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên tuyến vận chuyển", searchable: true, sortable: true },
      { type: "text", name: "origin_area", label: "Điểm xuất phát", hide_below: "lg" },
      { type: "number", name: "distance_km", label: "Cự ly", suffix: "km", sortable: true },
      { type: "number", name: "estimated_hours", label: "Thời gian dự kiến", suffix: "giờ", sortable: true, hide_below: "md" },
      {
        type: "money",
        name: "base_fee",
        label: "Cước cơ bản",
        currency: "VND",
        sortable: true,
        summaries: ["avg"],
        editable: { kind: "money", min: 0, max: 5_000_000 },
      },
      { type: "toggle", name: "active", label: "Đang khai thác", sortable: true },
    ],
    filters: [{ type: "ternary", name: "active", label: "Trạng thái khai thác" }],
    actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Cấu hình tuyến vận chuyển",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã tuyến", required: true, mono: true, default: "TUY-11" },
          { type: "text", name: "name", label: "Tên tuyến", required: true, max_length: 140 },
          { type: "select", name: "hub", label: "Trung tâm điều phối", required: true, default: "tram-hcm", options: HUB_CHOICES },
          { type: "text", name: "origin_area", label: "Điểm xuất phát", required: true, max_length: 100 },
          { type: "text", name: "destination_area", label: "Điểm đến chính", required: true, max_length: 100 },
          { type: "number", name: "distance_km", label: "Cự ly trung bình", required: true, min: 1, max: 2000, default: 25, suffix: "km" },
          { type: "number", name: "estimated_hours", label: "Thời gian toàn trình", required: true, min: 1, max: 72, default: 4, suffix: "giờ" },
          { type: "money", name: "base_fee", label: "Cước phí cơ bản", required: true, currency: "VND", min: 0, default: 35_000 },
          { type: "toggle", name: "active", label: "Đang khai thác", default: true },
          { type: "textarea", name: "notes", label: "Lịch xuất bến và lưu ý", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin tuyến vận chuyển",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã tuyến", mono: true },
          { type: "boolean", name: "active", label: "Đang khai thác" },
          { type: "text", name: "name", label: "Tên tuyến", span: "full" },
          { type: "text", name: "origin_area", label: "Điểm xuất phát" },
          { type: "text", name: "destination_area", label: "Điểm đến chính" },
          { type: "number", name: "distance_km", label: "Cự ly", suffix: "km" },
          { type: "number", name: "estimated_hours", label: "Thời gian dự kiến", suffix: "giờ" },
          { type: "money", name: "base_fee", label: "Cước phí cơ bản", currency: "VND" },
          { type: "text", name: "notes", label: "Ghi chú xuất bến", span: "full" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "route_id",
      schema: {
        name: "van-don-tren-tuyen",
        kind: "has_many",
        title: "Vận đơn thuộc tuyến này",
        icon: "send",
        resource: { slug: "van-don", label: "Vận đơn", singular_label: "vận đơn" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã vận đơn", mono: true },
            { type: "text", name: "recipient_name", label: "Người nhận" },
            { type: "money", name: "shipping_fee", label: "Cước phí", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: SHIPMENT_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
