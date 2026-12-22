// Resource declaration for `lich-hen-gara` (Lịch hẹn) inside `gara`.
import { maskDemoPhone, toHoChiMinhDate, workHoursIso } from "../../data";
import type { DemoResourceSpec } from "../types";
import {
  BOOKING_STATUS_BADGES,
  BOOKING_STATUS_CHOICES,
  SERVICE_GROUP_BADGES,
  SERVICE_GROUP_CHOICES,
} from "./constants";

export const lichHenGaraResource: DemoResourceSpec = {
  slug: "lich-hen-gara",
  label: "Lịch hẹn",
  singularLabel: "lịch hẹn xưởng",
  icon: "calendar",
  titleField: "code",
  subtitleField: "vehicle.plate",
  maskColumn: {
    owner_phone: maskDemoPhone,
  },
  belongsTo: {
    "vehicle.plate": { resource: "xe-khach", foreignKey: "vehicle_id", titleField: "plate_code" },
    vehicle_id: { resource: "xe-khach", titleField: "plate_code" },
  },
  canRecord: (record) => {
    const status = String(record.status ?? "");
    const open = status === "cho_tiep_nhan" || status === "da_xac_nhan";
    return {
      update: open,
      delete: status !== "da_lap_phieu",
      view: true,
      actions: {
        "xac-nhan-lich-gara": status === "cho_tiep_nhan",
        "tiep-nhan-lap-phieu": open,
        "huy-lich-gara": open,
      },
    };
  },
  tabFilter: {
    "hom-nay": (rec, db) => toHoChiMinhDate(rec.scheduled_at) === db.anchorDate,
    "cho-tiep-nhan": (rec) => rec.status === "cho_tiep_nhan",
    "da-xac-nhan": (rec) => rec.status === "da_xac_nhan",
  },
  beforeSave: (data, { db }) => {
    const vehicle = db.find("xe-khach", String(data.vehicle_id ?? ""));
    return {
      ...data,
      owner_name: String(data.owner_name ?? vehicle?.owner_name ?? ""),
      owner_phone: String(data.owner_phone ?? vehicle?.owner_phone ?? "0900 000 100"),
      workshop: String(vehicle?.workshop ?? data.workshop ?? "xuong-bac"),
    };
  },
  table: {
    per_page: 25,
    default_sort: { column: "scheduled_at", direction: "desc" },
    csv_export: { filename: "lich-hen-gara.csv", max_rows: 2000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "hom-nay", label: "Hôm nay", icon: "calendar", badge: true, badge_color: "info" },
      { slug: "cho-tiep-nhan", label: "Chờ tiếp nhận", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "da-xac-nhan", label: "Đã xác nhận", icon: "check", badge: true, badge_color: "success" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã lịch hẹn", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "vehicle.plate", label: "Biển số mẫu", description: "owner_name", mono: true, searchable: true, sortable: true },
      { type: "text", name: "owner_phone", label: "Điện thoại", masked: true, hide_below: "lg" },
      { type: "badge", name: "service_group", label: "Nhóm dịch vụ", sortable: true, options: SERVICE_GROUP_BADGES },
      { type: "date", name: "scheduled_at", label: "Giờ hẹn vào xưởng", format: "datetime", lunar: true, sortable: true },
      { type: "money", name: "estimated_cost", label: "Chi phí dự kiến", currency: "VND", sortable: true, summaries: ["sum", "avg"], hide_below: "md" },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: BOOKING_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: BOOKING_STATUS_CHOICES },
      { type: "select", name: "service_group", label: "Nhóm dịch vụ", options: SERVICE_GROUP_CHOICES },
      { type: "date_range", name: "scheduled_at", label: "Ngày hẹn", presets: true },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "xac-nhan-lich-gara",
        label: "Xác nhận lịch hẹn",
        icon: "check",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Xác nhận khung giờ tiếp nhận xe với khách hàng?",
          confirm_label: "Xác nhận lịch",
        },
      },
      {
        type: "custom",
        name: "tiep-nhan-lap-phieu",
        label: "Tiếp nhận lập phiếu sửa",
        icon: "clipboard",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xe đã tới xưởng — chuyển lịch hẹn thành phiếu sửa chữa mới?",
          confirm_label: "Lập phiếu sửa chữa",
        },
      },
      {
        type: "custom",
        name: "huy-lich-gara",
        label: "Huỷ lịch hẹn",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Huỷ lịch hẹn xưởng này?",
          min_reason: 8,
          confirm_label: "Xác nhận huỷ",
        },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "xac-nhan-lich-gara": ({ record, updateRecord }) => {
      if (record) updateRecord("lich-hen-gara", record._key, { status: "da_xac_nhan" });
      return { notification: { status: "info", title: "Đã xác nhận lịch hẹn tiếp nhận xe" } };
    },
    "tiep-nhan-lap-phieu": ({ record, db, createRecord, updateRecord }) => {
      if (!record) return { notification: { status: "warning", title: "Không tìm thấy lịch hẹn" } };
      const vehicle = db.find("xe-khach", String(record.vehicle_id ?? "1"));
      const mech =
        db.records("tho-sua").find((m) => m.specialty === record.service_group && m.available) ??
        db.records("tho-sua")[0];
      const nextSerial = 3200 + db.records("phieu-sua-chua").length + 1;
      const estimated = Math.max(350_000, Number(record.estimated_cost ?? 850_000));
      createRecord("phieu-sua-chua", {
        code: `PSC-${nextSerial}`,
        display_title: `PSC-${nextSerial} · ${String(vehicle?.plate_code ?? "51W-000.00")}`,
        vehicle_id: String(record.vehicle_id),
        part_ids: [],
        vehicle_owner: String(record.owner_name ?? vehicle?.owner_name ?? "Khách đặt lịch"),
        mechanic_id: String(mech?._key ?? "1"),
        workshop: String(record.workshop ?? "xuong-bac"),
        service_group: String(record.service_group ?? "bao_duong"),
        bay_name: "Cầu nâng 1",
        odometer_km: Number(vehicle?.odometer_km ?? 25_000),
        received_at: workHoursIso(db.anchorDate, 0, 9, 0),
        promised_at: workHoursIso(db.anchorDate, 0, 17, 0),
        customer_request: String(record.notes ?? "Tiếp nhận theo lịch hẹn trước."),
        items: [
          {
            item_id: `ro-new-${nextSerial}-1`,
            item_kind: "cong_sua",
            item_name: "Kiểm tra tổng quát và thực hiện hạng mục theo lịch hẹn",
            quantity: 1,
            unit_price: estimated,
          },
        ],
        item_count: 1,
        parts_total: 0,
        labor_total: estimated,
        total_amount: estimated,
        status: "tiep_nhan",
        cancel_reason: "",
        attachment: null,
      });
      updateRecord("lich-hen-gara", record._key, { status: "da_lap_phieu" });
      return {
        notification: { status: "success", title: `Đã tiếp nhận xe và lập phiếu PSC-${nextSerial}` },
      };
    },
    "huy-lich-gara": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("lich-hen-gara", record._key, {
          status: "da_huy",
          notes: `Đã huỷ: ${reason ?? "Khách báo bận."}`,
        });
      }
      return { notification: { status: "warning", title: "Đã huỷ lịch hẹn xưởng" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin lịch hẹn vào xưởng",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã lịch hẹn", required: true, mono: true, default: "LHG-5099" },
          { type: "select", name: "vehicle_id", label: "Xe của khách", required: true, searchable: true },
          { type: "select", name: "service_group", label: "Nhóm dịch vụ dự kiến", required: true, default: "bao_duong", options: SERVICE_GROUP_CHOICES },
          { type: "datetime", name: "scheduled_at", label: "Thời gian hẹn", required: true, lunar: true },
          { type: "money", name: "estimated_cost", label: "Chi phí ước tính", required: true, currency: "VND", min: 0, default: 1_200_000 },
          { type: "select", name: "status", label: "Trạng thái lịch hẹn", required: true, default: "cho_tiep_nhan", options: BOOKING_STATUS_CHOICES },
          { type: "textarea", name: "notes", label: "Yêu cầu kiểm tra của khách", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết lịch hẹn",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã lịch hẹn", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: BOOKING_STATUS_BADGES },
          { type: "text", name: "vehicle.plate", label: "Biển số mẫu", mono: true },
          { type: "text", name: "owner_name", label: "Chủ xe" },
          { type: "text", name: "owner_phone", label: "Điện thoại liên hệ", copyable: true },
          { type: "badge", name: "service_group", label: "Nhóm dịch vụ", options: SERVICE_GROUP_BADGES },
          { type: "date", name: "scheduled_at", label: "Thời gian hẹn", format: "datetime", lunar: true },
          { type: "money", name: "estimated_cost", label: "Chi phí dự kiến", currency: "VND", in_words: true },
          { type: "text", name: "notes", label: "Nội dung yêu cầu", span: "full" },
        ],
      },
    ],
  },
};
