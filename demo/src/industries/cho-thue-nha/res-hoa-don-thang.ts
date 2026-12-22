// Resource declaration for `hoa-don-thang` (Hoá đơn hằng tháng) inside `cho-thue-nha`.
// Automatically computes electricity_fee, water_fee, and total_amount on save so totals always match line items.
import type { DemoResourceSpec } from "../types";
import {
  ELECTRICITY_UNIT_PRICE,
  INVOICE_STATUS_BADGES,
  INVOICE_STATUS_CHOICES,
  WATER_UNIT_PRICE,
} from "./constants";

export const hoaDonThangResource: DemoResourceSpec = {
  slug: "hoa-don-thang",
  label: "Hoá đơn hằng tháng",
  singularLabel: "hoá đơn hằng tháng",
  icon: "coins",
  titleField: "display_title",
  subtitleField: "tenant.name",
  belongsTo: {
    "lease.code": { resource: "hop-dong-thue", foreignKey: "lease_id", titleField: "code" },
    "building.name": { resource: "toa-nha", foreignKey: "building_id", titleField: "name" },
    "apartment.name": { resource: "can-ho", foreignKey: "apartment_id", titleField: "name" },
    "tenant.name": { resource: "khach-thue", foreignKey: "tenant_id", titleField: "full_name" },
    lease_id: { resource: "hop-dong-thue", titleField: "code" },
    building_id: { resource: "toa-nha", titleField: "name" },
    apartment_id: { resource: "can-ho", titleField: "name" },
    tenant_id: { resource: "khach-thue", titleField: "full_name" },
  },
  rowUrls: (record, basePath) => ({
    code: `${basePath}/hoa-don-thang/${encodeURIComponent(record._key)}`,
    receipt_download: "/demo/media/tai-lieu-mau.txt",
  }),
  canRecord: (record) => {
    const paid = record.status === "da_thanh_toan";
    return {
      update: !paid,
      delete: !paid,
      view: true,
      actions: {
        "xac-nhan-da-thu": !paid,
        "gui-nhac-thanh-toan": !paid,
      },
    };
  },
  tabFilter: {
    "chua-thanh-toan": (rec) => rec.status === "chua_thanh_toan",
    "qua-han": (rec) => rec.status === "qua_han",
    "da-thanh-toan": (rec) => rec.status === "da_thanh_toan",
  },
  beforeSave: (data, { db }) => {
    const lease = db.find("hop-dong-thue", String(data.lease_id ?? ""));
    const apt = db.find("can-ho", String(data.apartment_id ?? lease?.apartment_id ?? ""));
    const rent = Number(data.rent_amount ?? lease?.monthly_rent ?? 8_000_000);
    const elecKwh = Math.max(0, Number(data.electricity_kwh ?? 0));
    const waterM3 = Math.max(0, Number(data.water_m3 ?? 0));
    const elecFee = elecKwh * ELECTRICITY_UNIT_PRICE;
    const waterFee = waterM3 * WATER_UNIT_PRICE;
    const serviceFee = Math.max(0, Number(data.service_fee ?? 300_000));
    const totalAmount = rent + elecFee + waterFee + serviceFee;

    return {
      ...data,
      display_title: `${String(data.code ?? "HD")} · ${String(apt?.name ?? "Căn hộ")}`.trim(),
      building_id: String(data.building_id ?? lease?.building_id ?? "1"),
      apartment_id: String(data.apartment_id ?? lease?.apartment_id ?? "1"),
      tenant_id: String(data.tenant_id ?? lease?.tenant_id ?? "1"),
      zone: String(lease?.zone ?? data.zone ?? "khu-trung-tam"),
      rent_amount: rent,
      electricity_kwh: elecKwh,
      electricity_fee: elecFee,
      water_m3: waterM3,
      water_fee: waterFee,
      service_fee: serviceFee,
      total_amount: totalAmount,
    };
  },
  table: {
    quick_view: true,
    per_page: 25,
    default_sort: { column: "due_date", direction: "desc" },
    csv_export: { filename: "hoa-don-hang-thang.csv", max_rows: 5000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "chua-thanh-toan", label: "Chưa thanh toán", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "qua-han", label: "Quá hạn", icon: "warning", badge: true, badge_color: "danger" },
      { slug: "da-thanh-toan", label: "Đã thanh toán", icon: "check", badge: true, badge_color: "success" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã hoá đơn", mono: true, link: "page", copyable: true, searchable: true, sortable: true },
      { type: "text", name: "billing_month", label: "Kỳ thu", mono: true, sortable: true },
      { type: "text", name: "apartment.name", label: "Căn hộ", searchable: true, sortable: true },
      { type: "text", name: "tenant.name", label: "Khách thuê", searchable: true, sortable: true },
      { type: "date", name: "due_date", label: "Hạn đóng", format: "date", sortable: true, hide_below: "md" },
      { type: "money", name: "rent_amount", label: "Tiền phòng", currency: "VND", sortable: true, hide_below: "lg" },
      {
        type: "money",
        name: "total_amount",
        label: "Tổng phải thu",
        currency: "VND",
        sortable: true,
        summaries: ["sum", "avg"],
      },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: INVOICE_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: INVOICE_STATUS_CHOICES },
      { type: "select", name: "building_id", label: "Toà nhà", searchable: true },
      { type: "date_range", name: "due_date", label: "Hạn thanh toán", presets: true },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "xac-nhan-da-thu",
        label: "Ghi nhận đã thanh toán",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận đã nhận đủ tiền thanh toán cho hoá đơn này?",
          confirm_label: "Xác nhận đã thu",
        },
      },
      {
        type: "custom",
        name: "gui-nhac-thanh-toan",
        label: "Gửi nhắc thanh toán",
        icon: "bell",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Gửi thông báo nhắc đóng tiền phòng và điện nước tới khách thuê?",
          confirm_label: "Gửi nhắc ngay",
        },
      },
      { type: "delete" },
    ],
    bulk_actions: [
      {
        type: "custom",
        name: "thu-tien-hang-loat",
        label: "Xác nhận đã thu các hoá đơn chọn",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Đánh dấu đã thanh toán cho toàn bộ hoá đơn chưa thu đang chọn?",
          confirm_label: "Xác nhận hàng loạt",
        },
      },
    ],
  },
  headerActions: [
    {
      type: "custom",
      name: "xac-nhan-da-thu",
      label: "Ghi nhận đã thanh toán",
      icon: "check",
      color: "success",
      confirm: {
        kind: "confirm",
        title: "Xác nhận đã thu đủ số tiền của hoá đơn này?",
        confirm_label: "Xác nhận đã thu",
      },
    },
  ],
  actions: {
    "xac-nhan-da-thu": ({ record, db, updateRecord }) => {
      if (record) {
        updateRecord("hoa-don-thang", record._key, {
          status: "da_thanh_toan",
          paid_date: db.anchorDate,
          note: `Đã xác nhận thanh toán đủ vào ngày ${db.anchorDate}.`,
        });
      }
      return { notification: { status: "success", title: "Đã ghi nhận thanh toán hoá đơn" } };
    },
    "gui-nhac-thanh-toan": ({ record, updateRecord }) => {
      if (record) {
        updateRecord("hoa-don-thang", record._key, {
          note: "Đã gửi thông báo nhắc hạn thanh toán qua thư điện tử.",
        });
      }
      return { notification: { status: "info", title: "Đã gửi thông báo nhắc thanh toán tới khách thuê" } };
    },
    "thu-tien-hang-loat": ({ records, db, updateRecord }) => {
      let count = 0;
      for (const rec of records ?? []) {
        if (rec.status !== "da_thanh_toan") {
          updateRecord("hoa-don-thang", rec._key, { status: "da_thanh_toan", paid_date: db.anchorDate });
          count += 1;
        }
      }
      return { notification: { status: "success", title: `Đã xác nhận thu tiền cho ${count} hoá đơn` } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin kỳ thu và hợp đồng",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã hoá đơn", required: true, mono: true, default: "HD-3199" },
          { type: "select", name: "lease_id", label: "Hợp đồng thuê", required: true, searchable: true },
          { type: "text", name: "billing_month", label: "Kỳ hoá đơn (năm-tháng)", required: true, mono: true, default: "2026-12" },
          { type: "select", name: "status", label: "Trạng thái thanh toán", required: true, default: "chua_thanh_toan", options: INVOICE_STATUS_CHOICES },
          { type: "date", name: "issue_date", label: "Ngày phát hành", required: true },
          { type: "date", name: "due_date", label: "Hạn thanh toán", required: true },
        ],
      },
      {
        title: "Chi tiết tiền phòng, điện nước và phí quản lý (Tổng tự động cộng khớp dòng)",
        columns: 2,
        fields: [
          { type: "money", name: "rent_amount", label: "Tiền thuê phòng", required: true, currency: "VND", min: 0, default: 8_500_000 },
          { type: "money", name: "service_fee", label: "Phí quản lý và dịch vụ", required: true, currency: "VND", min: 0, default: 320_000 },
          { type: "number", name: "electricity_kwh", label: "Chỉ số điện tiêu thụ (3.500 đ/kWh)", required: true, min: 0, max: 3000, default: 165, suffix: "kWh" },
          { type: "number", name: "water_m3", label: "Chỉ số nước tiêu thụ (18.000 đ/m3)", required: true, min: 0, max: 200, default: 11, suffix: "m3" },
          { type: "textarea", name: "note", label: "Ghi chú thu chi", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết hoá đơn hằng tháng",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã hoá đơn", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: INVOICE_STATUS_BADGES },
          { type: "text", name: "lease.code", label: "Hợp đồng thuê", mono: true },
          { type: "text", name: "billing_month", label: "Kỳ thu", mono: true },
          { type: "text", name: "building.name", label: "Toà nhà" },
          { type: "text", name: "apartment.name", label: "Căn hộ" },
          { type: "text", name: "tenant.name", label: "Khách thuê" },
          { type: "date", name: "due_date", label: "Hạn thanh toán", format: "date", lunar: true },
          { type: "money", name: "rent_amount", label: "Tiền thuê phòng", currency: "VND" },
          { type: "number", name: "electricity_kwh", label: "Điện tiêu thụ", suffix: "kWh" },
          { type: "money", name: "electricity_fee", label: "Thành tiền điện", currency: "VND" },
          { type: "number", name: "water_m3", label: "Nước tiêu thụ", suffix: "m3" },
          { type: "money", name: "water_fee", label: "Thành tiền nước", currency: "VND" },
          { type: "money", name: "service_fee", label: "Phí quản lý", currency: "VND" },
          { type: "text", name: "note", label: "Ghi chú", span: "full" },
        ],
      },
      {
        title: "Tổng thanh toán",
        aside: true,
        entries: [
          { type: "money", name: "total_amount", label: "Tổng cộng phải thu", currency: "VND", in_words: true },
          { type: "date", name: "issue_date", label: "Ngày phát hành", format: "date" },
          { type: "date", name: "paid_date", label: "Ngày đã thanh toán", format: "date" },
          {
            type: "text",
            name: "receipt_download",
            label: "Phiếu báo thu mẫu",
            link: "download",
            placeholder: "Tải phiếu báo thu mẫu",
          },
        ],
      },
    ],
  },
};
