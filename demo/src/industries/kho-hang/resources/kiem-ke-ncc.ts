// Stocktake (`kiem-ke`) and Supplier (`nha-cung-cap`) resources for `kho-hang`.
import type { RepeaterItem } from "@renderer/schema";
import { maskDemoPhone } from "../../../data";
import type { DemoResourceSpec } from "../../types";
import {
  INBOUND_STATUS_BADGES,
  STOCK_STATUS_BADGES,
  STOCKTAKE_STATUS_BADGES,
  SUPPLIER_TIER_BADGES,
  WAREHOUSE_CHOICES,
} from "./shared";

export const kiemKeResource: DemoResourceSpec = {
  slug: "kiem-ke",
  label: "Kiểm kê",
  singularLabel: "phiếu kiểm kê",
  icon: "clipboard",
  titleField: "code",
  subtitleField: "zone",
  beforeSave: (data) => {
    const items = Array.isArray(data.items) ? (data.items as RepeaterItem[]) : [];
    const varianceQty = items.reduce(
      (s, it) => s + (Number(it.actual_qty ?? 0) - Number(it.system_qty ?? 0)),
      0,
    );
    const varianceValue = items.reduce(
      (s, it) => s + (Number(it.actual_qty ?? 0) - Number(it.system_qty ?? 0)) * Number(it.unit_cost ?? 0),
      0,
    );
    return {
      ...data,
      item_count: items.length,
      variance_qty: varianceQty,
      variance_value: varianceValue,
    };
  },
  canRecord: (record) => {
    const status = String(record.status ?? "");
    return {
      update: status !== "da_can_bang",
      delete: status === "dang_kiem_ke",
      view: true,
      actions: {
        "chuyen-duyet-kiem-ke": status === "dang_kiem_ke",
        "duyet-can-bang": status === "cho_duyet_chenh_lech",
      },
    };
  },
  table: {
    per_page: 25,
    default_sort: { column: "counted_at", direction: "desc" },
    columns: [
      { type: "text", name: "code", label: "Mã đợt kiểm kê", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "zone", label: "Khu vực kệ", searchable: true, sortable: true },
      { type: "text", name: "counter_name", label: "Người phụ trách", searchable: true, hide_below: "md" },
      { type: "date", name: "counted_at", label: "Thời điểm kiểm", format: "datetime", sortable: true },
      { type: "number", name: "item_count", label: "Số mặt hàng", suffix: "mã", sortable: true, hide_below: "lg" },
      { type: "number", name: "variance_qty", label: "Lệch số lượng", sortable: true, summaries: ["sum"] },
      { type: "money", name: "variance_value", label: "Giá trị chênh lệch", currency: "VND", sortable: true, summaries: ["sum"] },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: STOCKTAKE_STATUS_BADGES },
    ],
    filters: [
      {
        type: "select",
        name: "status",
        label: "Trạng thái",
        display: "chips",
        options: STOCKTAKE_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
      },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "chuyen-duyet-kiem-ke",
        label: "Gửi duyệt chênh lệch",
        icon: "send",
        color: "info",
        confirm: { kind: "confirm", title: "Hoàn tất đếm thực tế và gửi quản lý duyệt chênh lệch?", confirm_label: "Gửi duyệt" },
      },
      {
        type: "custom",
        name: "duyet-can-bang",
        label: "Duyệt cân bằng tồn",
        icon: "check",
        color: "success",
        confirm: {
          kind: "reason",
          title: "Xác nhận duyệt biên bản kiểm kê và cân bằng sổ tồn?",
          min_reason: 6,
          confirm_label: "Duyệt cân bằng",
        },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "chuyen-duyet-kiem-ke": ({ record, updateRecord }) => {
      if (record) updateRecord("kiem-ke", record._key, { status: "cho_duyet_chenh_lech" });
      return { notification: { status: "info", title: "Đã chuyển biên bản sang chờ duyệt chênh lệch" } };
    },
    "duyet-can-bang": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("kiem-ke", record._key, {
          status: "da_can_bang",
          notes: reason ?? "Đã duyệt cân bằng tồn kho theo biên bản kiểm kê.",
        });
      }
      return { notification: { status: "success", title: "Đã duyệt cân bằng tồn kho" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin đợt kiểm kê",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã đợt kiểm kê", required: true, mono: true, default: "KK-4099" },
          { type: "select", name: "warehouse", label: "Kho kiểm kê", required: true, default: "kho-bac", options: WAREHOUSE_CHOICES },
          { type: "text", name: "zone", label: "Khu vực kệ", required: true, default: "Khu A", max_length: 40 },
          { type: "text", name: "counter_name", label: "Người thực hiện", required: true, max_length: 80 },
          { type: "datetime", name: "counted_at", label: "Thời điểm kiểm kê", required: true },
          {
            type: "select",
            name: "status",
            label: "Trạng thái",
            required: true,
            default: "dang_kiem_ke",
            options: STOCKTAKE_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
          },
          {
            type: "repeater",
            name: "items",
            label: "Danh sách mặt hàng đối chiếu",
            span: "full",
            required: true,
            min_items: 1,
            max_items: 25,
            columns: 4,
            item_key: "item_id",
            item_label: "product_name",
            add_label: "Thêm dòng kiểm kê",
            fields: [
              { type: "text", name: "product_name", label: "Tên mặt hàng", required: true, span: "full" },
              { type: "number", name: "system_qty", label: "Tồn sổ sách", required: true, min: 0, default: 20 },
              { type: "number", name: "actual_qty", label: "Tồn thực đếm", required: true, min: 0, default: 20 },
              { type: "money", name: "unit_cost", label: "Đơn giá vốn", required: true, currency: "VND", min: 0, default: 150_000, span: 2 },
            ],
          },
          { type: "textarea", name: "notes", label: "Giải trình chênh lệch", span: "full", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Biên bản kiểm kê",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã kiểm kê", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: STOCKTAKE_STATUS_BADGES },
          { type: "text", name: "zone", label: "Khu vực kệ" },
          { type: "text", name: "counter_name", label: "Người phụ trách" },
          { type: "date", name: "counted_at", label: "Thời điểm kiểm", format: "datetime" },
          { type: "text", name: "notes", label: "Giải trình", span: "full" },
        ],
      },
      {
        title: "Kết quả đối chiếu",
        aside: true,
        entries: [
          { type: "number", name: "item_count", label: "Số mặt hàng kiểm", suffix: "mã" },
          { type: "number", name: "variance_qty", label: "Tổng chênh lệch số lượng" },
          { type: "money", name: "variance_value", label: "Giá trị chênh lệch", currency: "VND" },
        ],
      },
    ],
  },
};

export const nhaCungCapResource: DemoResourceSpec = {
  slug: "nha-cung-cap",
  label: "Nhà cung cấp",
  singularLabel: "nhà cung cấp",
  icon: "users",
  titleField: "name",
  subtitleField: "code",
  maskColumn: {
    phone: maskDemoPhone,
  },
  table: {
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    csv_export: { filename: "nha-cung-cap-kho.csv", max_rows: 1000, can_export_unmasked: true },
    columns: [
      { type: "text", name: "code", label: "Mã đối tác", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên nhà cung cấp", description: "address", searchable: true, sortable: true },
      { type: "text", name: "contact_name", label: "Đầu mối liên hệ", searchable: true, hide_below: "md" },
      { type: "text", name: "phone", label: "Điện thoại", masked: true, copyable: true },
      { type: "number", name: "lead_time_days", label: "Thời gian giao", suffix: "ngày", sortable: true, hide_below: "lg" },
      { type: "badge", name: "rating_tier", label: "Mức ưu tiên", sortable: true, options: SUPPLIER_TIER_BADGES },
      { type: "toggle", name: "active", label: "Đang hợp tác", sortable: true },
    ],
    filters: [
      {
        type: "select",
        name: "rating_tier",
        label: "Mức ưu tiên",
        display: "chips",
        options: SUPPLIER_TIER_BADGES.map((b) => ({ value: b.value, label: b.label })),
      },
      { type: "ternary", name: "active", label: "Trạng thái hợp tác", true_label: "Đang hợp tác", false_label: "Tạm ngừng" },
    ],
    actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ nhà cung cấp",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã đối tác", required: true, mono: true, default: "NCC-020" },
          { type: "text", name: "name", label: "Tên nhà cung cấp", required: true, max_length: 140 },
          { type: "text", name: "contact_name", label: "Đầu mối liên hệ", required: true, max_length: 100 },
          { type: "text", name: "phone", label: "Số điện thoại", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 500" },
          { type: "text", name: "email", label: "Thư điện tử", required: true, input: "email", placeholder: "cung.ung@example.com" },
          { type: "number", name: "lead_time_days", label: "Thời gian giao hàng dự kiến", required: true, min: 1, max: 60, default: 3, suffix: "ngày" },
          {
            type: "select",
            name: "rating_tier",
            label: "Mức ưu tiên",
            required: true,
            default: "tieu_chuan",
            options: SUPPLIER_TIER_BADGES.map((b) => ({ value: b.value, label: b.label })),
          },
          { type: "toggle", name: "active", label: "Đang hợp tác cung ứng", default: true },
          { type: "text", name: "address", label: "Địa chỉ kho xuất của đối tác", span: "full", max_length: 220 },
          { type: "textarea", name: "notes", label: "Ghi chú lịch giao hàng", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin đối tác cung ứng",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã đối tác", mono: true, copyable: true },
          { type: "badge", name: "rating_tier", label: "Mức ưu tiên", options: SUPPLIER_TIER_BADGES },
          { type: "text", name: "name", label: "Tên nhà cung cấp", span: "full" },
          { type: "text", name: "contact_name", label: "Đầu mối liên hệ" },
          { type: "text", name: "phone", label: "Điện thoại", copyable: true },
          { type: "text", name: "email", label: "Thư điện tử", copyable: true },
          { type: "number", name: "lead_time_days", label: "Thời gian giao hàng", suffix: "ngày" },
          { type: "boolean", name: "active", label: "Đang hợp tác" },
          { type: "text", name: "address", label: "Địa chỉ", span: "full" },
          { type: "text", name: "notes", label: "Ghi chú", span: "full", placeholder: "Chưa có ghi chú" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "supplier_id",
      schema: {
        name: "hang-hoa-cung-cap",
        kind: "has_many",
        title: "Mặt hàng do nhà cung cấp phân phối",
        icon: "cube",
        resource: { slug: "hang-hoa", label: "Hàng hoá", singular_label: "mặt hàng" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã hàng", mono: true },
            { type: "text", name: "name", label: "Tên hàng hoá", searchable: true },
            { type: "number", name: "stock_qty", label: "Tồn thực tế" },
            { type: "money", name: "unit_cost", label: "Đơn giá vốn", currency: "VND" },
            { type: "badge", name: "stock_status", label: "Mức tồn", options: STOCK_STATUS_BADGES },
          ],
        },
      },
    },
    {
      foreignKey: "supplier_id",
      hiddenOnEdit: true,
      schema: {
        name: "lich-su-phieu-nhap",
        kind: "has_many",
        title: "Lịch sử phiếu nhập từ đối tác",
        icon: "inbox",
        resource: { slug: "phieu-nhap", label: "Phiếu nhập", singular_label: "phiếu nhập" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã phiếu", mono: true },
            { type: "date", name: "received_at", label: "Ngày nhập", format: "datetime" },
            { type: "number", name: "total_qty", label: "Số lượng" },
            { type: "money", name: "total_amount", label: "Tổng tiền", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: INBOUND_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
