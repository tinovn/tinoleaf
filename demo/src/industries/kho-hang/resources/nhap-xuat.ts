// Inbound receipt (`phieu-nhap`) and Outbound slip (`phieu-xuat`) resources for `kho-hang`.
import type { RepeaterItem } from "@renderer/schema";
import type { DemoResourceSpec } from "../../types";
import { deriveStockStatus } from "../seed";
import {
  EXPORT_REASON_CHOICES,
  INBOUND_STATUS_BADGES,
  OUTBOUND_STATUS_BADGES,
  WAREHOUSE_CHOICES,
} from "./shared";

function computeLineTotals(itemsRaw: unknown): { totalQty: number; totalAmount: number } {
  const items = Array.isArray(itemsRaw) ? (itemsRaw as RepeaterItem[]) : [];
  const totalQty = items.reduce((s, it) => s + Math.max(0, Number(it.quantity ?? 0)), 0);
  const totalAmount = items.reduce(
    (s, it) => s + Math.max(0, Number(it.quantity ?? 0)) * Math.max(0, Number(it.unit_cost ?? 0)),
    0,
  );
  return { totalQty, totalAmount };
}

export const phieuNhapResource: DemoResourceSpec = {
  slug: "phieu-nhap",
  label: "Phiếu nhập",
  singularLabel: "phiếu nhập kho",
  icon: "inbox",
  titleField: "code",
  subtitleField: "supplier.name",
  belongsTo: {
    "supplier.name": { resource: "nha-cung-cap", foreignKey: "supplier_id", titleField: "name" },
    supplier_id: { resource: "nha-cung-cap", titleField: "name" },
  },
  beforeSave: (data) => {
    const { totalQty, totalAmount } = computeLineTotals(data.items);
    return { ...data, total_qty: totalQty, total_amount: totalAmount };
  },
  canRecord: (record) => {
    const status = String(record.status ?? "");
    return {
      update: status !== "da_nhap_kho" && status !== "da_huy",
      delete: status === "nhap_nhap" || status === "da_huy",
      view: true,
      actions: {
        "xac-nhan-nhap-kho": status === "nhap_nhap" || status === "cho_kiem_dem",
        "huy-phieu-nhap": status === "nhap_nhap" || status === "cho_kiem_dem",
      },
    };
  },
  tabFilter: {
    "cho-kiem-dem": (rec) => rec.status === "cho_kiem_dem" || rec.status === "nhap_nhap",
    "da-nhap-kho": (rec) => rec.status === "da_nhap_kho",
  },
  table: {
    per_page: 25,
    default_sort: { column: "received_at", direction: "desc" },
    csv_export: { filename: "phieu-nhap-kho.csv", max_rows: 2000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "cho-kiem-dem", label: "Chờ kiểm đếm", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "da-nhap-kho", label: "Đã nhập kho", icon: "check", badge: true, badge_color: "success" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã phiếu nhập", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "supplier.name", label: "Nhà cung cấp", searchable: true, sortable: true, limit: 30 },
      { type: "date", name: "received_at", label: "Ngày nhập", format: "datetime", sortable: true },
      { type: "text", name: "received_by", label: "Thủ kho nhận", searchable: true, hide_below: "md" },
      { type: "number", name: "total_qty", label: "Tổng số lượng", sortable: true, summaries: ["sum"] },
      { type: "money", name: "total_amount", label: "Tổng giá trị nhập", currency: "VND", sortable: true, summaries: ["sum", "avg"] },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: INBOUND_STATUS_BADGES },
    ],
    filters: [
      {
        type: "select",
        name: "status",
        label: "Trạng thái",
        display: "chips",
        options: INBOUND_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
      },
      { type: "select", name: "supplier_id", label: "Nhà cung cấp", searchable: true },
      { type: "date_range", name: "received_at", label: "Ngày nhập kho", presets: true },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "xac-nhan-nhap-kho",
        label: "Xác nhận nhập kho",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận đã kiểm đủ hàng và cộng tồn vào kho?",
          description: "Số lượng từng mặt hàng trong phiếu sẽ được cộng trực tiếp vào tồn thực tế.",
          confirm_label: "Nhập kho ngay",
        },
      },
      {
        type: "custom",
        name: "huy-phieu-nhap",
        label: "Huỷ phiếu nhập",
        icon: "warning",
        color: "danger",
        confirm: { kind: "reason", title: "Huỷ phiếu nhập kho này?", min_reason: 6, confirm_label: "Xác nhận huỷ" },
      },
      { type: "delete" },
    ],
  },
  headerActions: [
    {
      type: "custom",
      name: "xac-nhan-nhap-kho",
      label: "Xác nhận nhập kho",
      icon: "check",
      color: "success",
      confirm: { kind: "confirm", title: "Xác nhận nhập kho và cộng tồn thực tế?", confirm_label: "Nhập kho" },
    },
  ],
  actions: {
    "xac-nhan-nhap-kho": ({ db, record, updateRecord }) => {
      if (!record) return { notification: { status: "warning", title: "Không tìm thấy phiếu nhập" } };
      const lines = Array.isArray(record.items) ? (record.items as RepeaterItem[]) : [];
      for (const line of lines) {
        const pid = typeof line.product_id === "string" ? line.product_id : "";
        const qty = Math.max(0, Number(line.quantity ?? 0));
        if (pid && qty > 0) {
          const item = db.find("hang-hoa", pid);
          if (item) {
            const nextStock = Number(item.stock_qty ?? 0) + qty;
            const reserved = Number(item.reserved_qty ?? 0);
            const unitCost = Number(item.unit_cost ?? 0);
            updateRecord("hang-hoa", item._key, {
              stock_qty: nextStock,
              available_qty: Math.max(0, nextStock - reserved),
              inventory_value: nextStock * unitCost,
              stock_status: deriveStockStatus(nextStock, Number(item.min_stock ?? 10), Number(item.max_stock ?? 60)),
            });
          }
        }
      }
      updateRecord("phieu-nhap", record._key, { status: "da_nhap_kho" });
      return {
        notification: {
          status: "success",
          title: `Đã nhập kho phiếu ${String(record.code)} và cập nhật tồn thực tế`,
        },
      };
    },
    "huy-phieu-nhap": ({ record, reason, updateRecord }) => {
      if (record) updateRecord("phieu-nhap", record._key, { status: "da_huy", notes: reason ?? "Huỷ phiếu nhập." });
      return { notification: { status: "warning", title: "Đã huỷ phiếu nhập kho" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin phiếu nhập kho",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã phiếu nhập", required: true, mono: true, default: "PN-2099" },
          { type: "select", name: "supplier_id", label: "Nhà cung cấp", required: true, searchable: true },
          { type: "select", name: "warehouse", label: "Kho tiếp nhận", required: true, default: "kho-bac", options: WAREHOUSE_CHOICES },
          { type: "datetime", name: "received_at", label: "Thời điểm nhận hàng", required: true },
          { type: "text", name: "received_by", label: "Thủ kho tiếp nhận", required: true, default: "Phạm Đức Thịnh", max_length: 80 },
          {
            type: "select",
            name: "status",
            label: "Trạng thái",
            required: true,
            default: "cho_kiem_dem",
            options: INBOUND_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
          },
          {
            type: "repeater",
            name: "items",
            label: "Chi tiết hàng hoá nhập kho",
            span: "full",
            required: true,
            min_items: 1,
            max_items: 20,
            columns: 4,
            reorderable: true,
            cloneable: true,
            item_key: "item_id",
            item_label: "product_name",
            add_label: "Thêm mặt hàng nhập",
            fields: [
              { type: "text", name: "product_name", label: "Tên mặt hàng", required: true, span: 2 },
              { type: "number", name: "quantity", label: "Số lượng nhập", required: true, min: 1, max: 10_000, default: 10 },
              { type: "money", name: "unit_cost", label: "Đơn giá nhập", required: true, currency: "VND", min: 0, default: 150_000 },
            ],
          },
          { type: "textarea", name: "notes", label: "Ghi chú kiểm đếm", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chứng từ nhập kho",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã phiếu nhập", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: INBOUND_STATUS_BADGES },
          { type: "text", name: "supplier.name", label: "Nhà cung cấp" },
          { type: "text", name: "received_by", label: "Thủ kho tiếp nhận" },
          { type: "date", name: "received_at", label: "Thời điểm nhập", format: "datetime" },
          { type: "text", name: "notes", label: "Ghi chú kiểm đếm", span: "full" },
        ],
      },
      {
        title: "Tổng hợp số lượng và giá trị",
        aside: true,
        entries: [
          { type: "number", name: "total_qty", label: "Tổng số lượng nhập" },
          { type: "money", name: "total_amount", label: "Tổng giá trị phiếu nhập", currency: "VND", in_words: true },
        ],
      },
    ],
  },
};

export const phieuXuatResource: DemoResourceSpec = {
  slug: "phieu-xuat",
  label: "Phiếu xuất",
  singularLabel: "phiếu xuất kho",
  icon: "send",
  titleField: "code",
  subtitleField: "recipient_name",
  beforeSave: (data) => {
    const { totalQty, totalAmount } = computeLineTotals(data.items);
    return { ...data, total_qty: totalQty, total_amount: totalAmount };
  },
  canRecord: (record) => {
    const status = String(record.status ?? "");
    return {
      update: status !== "da_xuat_kho" && status !== "da_huy",
      delete: status === "cho_soan_hang" || status === "da_huy",
      view: true,
      actions: {
        "bat-dau-soan": status === "cho_soan_hang",
        "xac-nhan-xuat-kho": status === "cho_soan_hang" || status === "dang_soan_hang",
        "huy-phieu-xuat": status === "cho_soan_hang" || status === "dang_soan_hang",
      },
    };
  },
  tabFilter: {
    "cho-soan-hang": (rec) => rec.status === "cho_soan_hang",
    "dang-soan-hang": (rec) => rec.status === "dang_soan_hang",
    "da-xuat-kho": (rec) => rec.status === "da_xuat_kho",
  },
  table: {
    per_page: 25,
    default_sort: { column: "dispatched_at", direction: "desc" },
    csv_export: { filename: "phieu-xuat-kho.csv", max_rows: 2000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "cho-soan-hang", label: "Chờ soạn hàng", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "dang-soan-hang", label: "Đang soạn hàng", icon: "activity", badge: true, badge_color: "info" },
      { slug: "da-xuat-kho", label: "Đã xuất kho", icon: "check", badge: true, badge_color: "success" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã phiếu xuất", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "recipient_name", label: "Đơn vị nhận hàng", searchable: true, sortable: true, limit: 30 },
      {
        type: "badge",
        name: "export_reason",
        label: "Mục đích xuất",
        sortable: true,
        hide_below: "md",
        options: [
          { value: "xuat_ban", label: "Xuất bán hàng", color: "success" },
          { value: "chuyen_kho", label: "Điều chuyển kho", color: "info" },
          { value: "san_xuat", label: "Cấp phát sản xuất", color: "neutral" },
          { value: "tra_ncc", label: "Trả nhà cung cấp", color: "warning" },
        ],
      },
      { type: "date", name: "dispatched_at", label: "Thời điểm xuất", format: "datetime", sortable: true },
      { type: "number", name: "total_qty", label: "Tổng số lượng", sortable: true, summaries: ["sum"] },
      { type: "money", name: "total_amount", label: "Giá trị xuất kho", currency: "VND", sortable: true, summaries: ["sum", "avg"] },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: OUTBOUND_STATUS_BADGES },
    ],
    filters: [
      {
        type: "select",
        name: "status",
        label: "Trạng thái",
        display: "chips",
        options: OUTBOUND_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
      },
      { type: "select", name: "export_reason", label: "Mục đích xuất", options: EXPORT_REASON_CHOICES },
      { type: "date_range", name: "dispatched_at", label: "Ngày xuất kho", presets: true },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "bat-dau-soan",
        label: "Bắt đầu soạn hàng",
        icon: "activity",
        color: "info",
        confirm: { kind: "confirm", title: "Chuyển phiếu sang trạng thái đang soạn hàng tại kệ?", confirm_label: "Bắt đầu soạn" },
      },
      {
        type: "custom",
        name: "xac-nhan-xuat-kho",
        label: "Xác nhận xuất kho",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận xuất hàng khỏi kho và trừ tồn thực tế?",
          description: "Hệ thống sẽ kiểm tra tồn kho để đảm bảo không mặt hàng nào bị âm tồn.",
          confirm_label: "Xuất kho ngay",
        },
      },
      {
        type: "custom",
        name: "huy-phieu-xuat",
        label: "Huỷ phiếu xuất",
        icon: "warning",
        color: "danger",
        confirm: { kind: "reason", title: "Huỷ phiếu xuất kho này?", min_reason: 6, confirm_label: "Xác nhận huỷ" },
      },
      { type: "delete" },
    ],
  },
  actions: {
    "bat-dau-soan": ({ record, updateRecord }) => {
      if (record) updateRecord("phieu-xuat", record._key, { status: "dang_soan_hang" });
      return { notification: { status: "info", title: "Đã chuyển phiếu sang đang soạn hàng" } };
    },
    "xac-nhan-xuat-kho": ({ db, record, updateRecord }) => {
      if (!record) return { notification: { status: "warning", title: "Không tìm thấy phiếu xuất" } };
      const lines = Array.isArray(record.items) ? (record.items as RepeaterItem[]) : [];
      // Pre-check to guarantee non-negative stock invariant
      for (const line of lines) {
        const pid = typeof line.product_id === "string" ? line.product_id : "";
        const qty = Math.max(0, Number(line.quantity ?? 0));
        if (pid && qty > 0) {
          const item = db.find("hang-hoa", pid);
          if (item && Number(item.stock_qty ?? 0) < qty) {
            return {
              notification: {
                status: "danger",
                title: "Không đủ tồn kho để xuất",
                body: `Mặt hàng "${String(item.name)}" chỉ còn ${String(item.stock_qty)}, không đủ xuất ${qty}.`,
              },
            };
          }
        }
      }
      for (const line of lines) {
        const pid = typeof line.product_id === "string" ? line.product_id : "";
        const qty = Math.max(0, Number(line.quantity ?? 0));
        if (pid && qty > 0) {
          const item = db.find("hang-hoa", pid);
          if (item) {
            const nextStock = Math.max(0, Number(item.stock_qty ?? 0) - qty);
            const reserved = Math.min(nextStock, Number(item.reserved_qty ?? 0));
            const unitCost = Number(item.unit_cost ?? 0);
            updateRecord("hang-hoa", item._key, {
              stock_qty: nextStock,
              reserved_qty: reserved,
              available_qty: nextStock - reserved,
              inventory_value: nextStock * unitCost,
              stock_status: deriveStockStatus(nextStock, Number(item.min_stock ?? 10), Number(item.max_stock ?? 60)),
            });
          }
        }
      }
      updateRecord("phieu-xuat", record._key, { status: "da_xuat_kho" });
      return {
        notification: {
          status: "success",
          title: `Đã xuất kho phiếu ${String(record.code)} và trừ tồn thực tế`,
        },
      };
    },
    "huy-phieu-xuat": ({ record, reason, updateRecord }) => {
      if (record) updateRecord("phieu-xuat", record._key, { status: "da_huy", notes: reason ?? "Huỷ phiếu xuất." });
      return { notification: { status: "warning", title: "Đã huỷ phiếu xuất kho" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin phiếu xuất kho",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã phiếu xuất", required: true, mono: true, default: "PX-3099" },
          { type: "select", name: "warehouse", label: "Kho xuất hàng", required: true, default: "kho-bac", options: WAREHOUSE_CHOICES },
          {
            type: "radio",
            name: "export_reason",
            label: "Mục đích xuất",
            required: true,
            default: "xuat_ban",
            buttons: true,
            span: "full",
            options: EXPORT_REASON_CHOICES,
          },
          { type: "text", name: "recipient_name", label: "Đơn vị hoặc bộ phận nhận hàng", required: true, max_length: 140 },
          { type: "datetime", name: "dispatched_at", label: "Thời điểm xuất kho", required: true },
          {
            type: "select",
            name: "status",
            label: "Trạng thái",
            required: true,
            default: "cho_soan_hang",
            options: OUTBOUND_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
          },
          {
            type: "repeater",
            name: "items",
            label: "Chi tiết hàng hoá xuất kho",
            span: "full",
            required: true,
            min_items: 1,
            max_items: 20,
            columns: 4,
            reorderable: true,
            cloneable: true,
            item_key: "item_id",
            item_label: "product_name",
            add_label: "Thêm mặt hàng xuất",
            fields: [
              { type: "text", name: "product_name", label: "Tên mặt hàng", required: true, span: 2 },
              { type: "number", name: "quantity", label: "Số lượng xuất", required: true, min: 1, max: 10_000, default: 5 },
              { type: "money", name: "unit_cost", label: "Đơn giá vốn", required: true, currency: "VND", min: 0, default: 150_000 },
            ],
          },
          { type: "textarea", name: "notes", label: "Ghi chú bàn giao", span: "full", rows: 2 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chứng từ xuất kho",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã phiếu xuất", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: OUTBOUND_STATUS_BADGES },
          { type: "text", name: "recipient_name", label: "Đơn vị nhận hàng" },
          { type: "date", name: "dispatched_at", label: "Thời điểm xuất", format: "datetime" },
          { type: "text", name: "notes", label: "Ghi chú bàn giao", span: "full" },
        ],
      },
      {
        title: "Tổng hợp xuất kho",
        aside: true,
        entries: [
          { type: "number", name: "total_qty", label: "Tổng số lượng xuất" },
          { type: "money", name: "total_amount", label: "Tổng giá trị xuất kho", currency: "VND", in_words: true },
        ],
      },
    ],
  },
};
