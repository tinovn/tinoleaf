// COD reconciliation (`doi-soat-thu-ho`) resource for `van-chuyen`.
// Enforces exact arithmetic: net_payable = total_cod - total_fee across repeater line items.
import type { RepeaterItem } from "@renderer/schema";
import type { DemoResourceSpec } from "../../types";
import { COD_BATCH_STATUS_BADGES, HUB_CHOICES } from "./shared";

export const doiSoatThuHoResource: DemoResourceSpec = {
  slug: "doi-soat-thu-ho",
  label: "Đối soát tiền thu hộ",
  singularLabel: "bảng đối soát tiền thu hộ",
  icon: "coins",
  titleField: "code",
  subtitleField: "driver.name",
  belongsTo: {
    "driver.name": { resource: "tai-xe", foreignKey: "driver_id", titleField: "full_name" },
    driver_id: { resource: "tai-xe", titleField: "full_name" },
  },
  beforeSave: (data) => {
    const items = Array.isArray(data.items) ? (data.items as RepeaterItem[]) : [];
    const totalCod = items.reduce((s, it) => s + Math.max(0, Number(it.cod_amount ?? 0)), 0);
    const totalFee = items.reduce((s, it) => s + Math.max(0, Number(it.shipping_fee ?? 0)), 0);
    return {
      ...data,
      shipment_count: items.length,
      total_cod: totalCod,
      total_fee: totalFee,
      net_payable: totalCod - totalFee,
    };
  },
  canRecord: (record) => {
    const status = String(record.status ?? "");
    return {
      update: status !== "da_chuyen_khoan",
      delete: status === "cho_doi_soat",
      view: true,
      actions: {
        "xac-nhan-so-lieu": status === "cho_doi_soat" || status === "lech_so_lieu",
        "xac-nhan-chuyen-tra": status === "da_xac_nhan",
        "bao-lech-so-lieu": status === "cho_doi_soat",
      },
    };
  },
  tabFilter: {
    "cho-doi-soat": (rec) => rec.status === "cho_doi_soat",
    "da-xac-nhan": (rec) => rec.status === "da_xac_nhan",
    "da-chuyen-khoan": (rec) => rec.status === "da_chuyen_khoan",
  },
  table: {
    per_page: 25,
    default_sort: { column: "settlement_date", direction: "desc" },
    csv_export: { filename: "doi-soat-tien-thu-ho.csv", max_rows: 2000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "cho-doi-soat", label: "Chờ đối soát", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "da-xac-nhan", label: "Chờ chuyển trả", icon: "check", badge: true, badge_color: "info" },
      { slug: "da-chuyen-khoan", label: "Đã chuyển trả", icon: "coins", badge: true, badge_color: "success" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã đối soát", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "driver.name", label: "Tài xế nộp tiền", searchable: true, sortable: true },
      { type: "date", name: "settlement_date", label: "Ngày đối soát", format: "date", sortable: true },
      { type: "number", name: "shipment_count", label: "Số vận đơn", suffix: "đơn", sortable: true, hide_below: "lg" },
      { type: "money", name: "total_cod", label: "Tổng thu hộ", currency: "VND", sortable: true, summaries: ["sum"] },
      { type: "money", name: "total_fee", label: "Khấu trừ cước", currency: "VND", sortable: true, summaries: ["sum"], hide_below: "md" },
      { type: "money", name: "net_payable", label: "Thực trả khách", currency: "VND", sortable: true, summaries: ["sum"] },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: COD_BATCH_STATUS_BADGES },
    ],
    filters: [
      {
        type: "select",
        name: "status",
        label: "Trạng thái",
        display: "chips",
        options: COD_BATCH_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
      },
      { type: "select", name: "driver_id", label: "Tài xế", searchable: true },
      { type: "date_range", name: "settlement_date", label: "Ngày đối soát", presets: true },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "xac-nhan-so-lieu",
        label: "Xác nhận khớp số liệu",
        icon: "check",
        color: "info",
        confirm: { kind: "confirm", title: "Xác nhận tài xế đã nộp đủ tiền thu hộ và khớp khấu trừ cước?", confirm_label: "Xác nhận khớp" },
      },
      {
        type: "custom",
        name: "xac-nhan-chuyen-tra",
        label: "Đánh dấu đã chuyển trả",
        icon: "coins",
        color: "success",
        confirm: { kind: "confirm", title: "Xác nhận đã chuyển trả số tiền thực nhận cho đơn vị gửi hàng?", confirm_label: "Đã chuyển trả" },
      },
      {
        type: "custom",
        name: "bao-lech-so-lieu",
        label: "Đánh dấu lệch số liệu",
        icon: "warning",
        color: "danger",
        confirm: { kind: "reason", title: "Ghi rõ khoản chênh lệch cần rà soát", min_reason: 8, confirm_label: "Lưu cảnh báo" },
      },
      { type: "delete" },
    ],
  },
  headerActions: [
    {
      type: "custom",
      name: "xac-nhan-so-lieu",
      label: "Xác nhận số liệu",
      icon: "check",
      color: "info",
      confirm: { kind: "confirm", title: "Xác nhận bảng đối soát khớp số liệu?", confirm_label: "Xác nhận" },
    },
    {
      type: "custom",
      name: "xac-nhan-chuyen-tra",
      label: "Đã chuyển trả",
      icon: "coins",
      color: "success",
      confirm: { kind: "confirm", title: "Xác nhận đã hoàn tất chuyển trả tiền thu hộ?", confirm_label: "Hoàn tất" },
    },
  ],
  actions: {
    "xac-nhan-so-lieu": ({ record, updateRecord }) => {
      if (record) updateRecord("doi-soat-thu-ho", record._key, { status: "da_xac_nhan" });
      return { notification: { status: "info", title: "Đã xác nhận số liệu đối soát tiền thu hộ" } };
    },
    "xac-nhan-chuyen-tra": ({ record, updateRecord }) => {
      if (record) updateRecord("doi-soat-thu-ho", record._key, { status: "da_chuyen_khoan" });
      return { notification: { status: "success", title: "Đã ghi nhận chuyển trả tiền thu hộ cho khách" } };
    },
    "bao-lech-so-lieu": ({ record, reason, updateRecord }) => {
      if (record) updateRecord("doi-soat-thu-ho", record._key, { status: "lech_so_lieu", notes: reason ?? "Phát hiện chênh lệch cần kiểm tra lại." });
      return { notification: { status: "warning", title: "Đã đánh dấu bảng đối soát có chênh lệch" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin bảng đối soát tiền thu hộ",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã đối soát", required: true, mono: true, default: "DS-7099" },
          { type: "select", name: "driver_id", label: "Tài xế nộp tiền", required: true, searchable: true },
          { type: "select", name: "hub", label: "Trung tâm xử lý", required: true, default: "tram-hcm", options: HUB_CHOICES },
          { type: "date", name: "settlement_date", label: "Ngày đối soát", required: true },
          {
            type: "select",
            name: "status",
            label: "Trạng thái",
            required: true,
            default: "cho_doi_soat",
            options: COD_BATCH_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
          },
          {
            type: "repeater",
            name: "items",
            label: "Danh sách vận đơn trong kỳ đối soát",
            span: "full",
            required: true,
            min_items: 1,
            max_items: 30,
            columns: 3,
            item_key: "item_id",
            item_label: "shipment_code",
            add_label: "Thêm vận đơn đối soát",
            fields: [
              { type: "text", name: "shipment_code", label: "Mã vận đơn", required: true, mono: true },
              { type: "money", name: "cod_amount", label: "Tiền thu hộ", required: true, currency: "VND", min: 0, default: 500_000 },
              { type: "money", name: "shipping_fee", label: "Cước khấu trừ", required: true, currency: "VND", min: 0, default: 40_000 },
            ],
          },
          { type: "textarea", name: "notes", label: "Ghi chú kế toán đối soát", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin kỳ đối soát",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã đối soát", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: COD_BATCH_STATUS_BADGES },
          { type: "text", name: "driver.name", label: "Tài xế nộp tiền" },
          { type: "date", name: "settlement_date", label: "Ngày đối soát", format: "date" },
          { type: "number", name: "shipment_count", label: "Số vận đơn trong bảng", suffix: "đơn" },
          { type: "text", name: "notes", label: "Ghi chú đối soát", span: "full" },
        ],
      },
      {
        title: "Tổng hợp tiền thu hộ và thực trả",
        aside: true,
        entries: [
          { type: "money", name: "total_cod", label: "Tổng tiền thu hộ", currency: "VND" },
          { type: "money", name: "total_fee", label: "Tổng cước phí khấu trừ", currency: "VND" },
          { type: "money", name: "net_payable", label: "Số tiền thực trả khách", currency: "VND", in_words: true },
        ],
      },
    ],
  },
};
