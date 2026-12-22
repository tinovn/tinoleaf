// Primary resource declaration for `kho-hang`: Hàng hoá (`hang-hoa`).
import type { DemoResourceSpec } from "../../types";
import { deriveStockStatus } from "../seed";
import {
  CATEGORY_BADGES,
  CATEGORY_CHOICES,
  STOCK_STATUS_BADGES,
  STOCK_STATUS_CHOICES,
  WAREHOUSE_CHOICES,
} from "./shared";

export const hangHoaResource: DemoResourceSpec = {
  slug: "hang-hoa",
  label: "Hàng hoá",
  singularLabel: "mặt hàng",
  icon: "cube",
  titleField: "display_title",
  subtitleField: "code",
  conflictCheck: true,
  createAnother: true,
  belongsTo: {
    "supplier.name": { resource: "nha-cung-cap", foreignKey: "supplier_id", titleField: "name" },
    supplier_id: { resource: "nha-cung-cap", titleField: "name" },
  },
  belongsToMany: {
    inbound_ids: { resource: "phieu-nhap", titleField: "code" },
  },
  validate: (input) => {
    const stock = Number(input.stock_qty ?? 0);
    const reserved = Number(input.reserved_qty ?? 0);
    const minStock = Number(input.min_stock ?? 0);
    const maxStock = Number(input.max_stock ?? 0);
    const errors: Record<string, [string, ...string[]]> = {};
    if (stock < 0) errors.stock_qty = ["Số lượng tồn kho không được âm."];
    if (reserved > stock) errors.reserved_qty = ["Số lượng đang giữ chỗ không được lớn hơn tồn thực tế."];
    if (maxStock < minStock) errors.max_stock = ["Định mức tối đa phải lớn hơn hoặc bằng định mức tối thiểu."];
    return Object.keys(errors).length > 0 ? errors : undefined;
  },
  beforeSave: (data) => {
    const stockQty = Math.max(0, Math.round(Number(data.stock_qty ?? 0)));
    const reservedQty = Math.max(0, Math.min(stockQty, Math.round(Number(data.reserved_qty ?? 0))));
    const availableQty = stockQty - reservedQty;
    const minStock = Math.max(0, Math.round(Number(data.min_stock ?? 10)));
    const maxStock = Math.max(minStock, Math.round(Number(data.max_stock ?? 60)));
    const unitCost = Math.max(0, Number(data.unit_cost ?? 0));
    const code = String(data.code ?? "HH-1100");
    const name = String(data.name ?? "Mặt hàng mới");
    return {
      ...data,
      display_title: `${code} · ${name}`,
      stock_qty: stockQty,
      reserved_qty: reservedQty,
      available_qty: availableQty,
      min_stock: minStock,
      max_stock: maxStock,
      inventory_value: stockQty * unitCost,
      stock_status: deriveStockStatus(stockQty, minStock, maxStock),
    };
  },
  canRecord: () => ({
    update: true,
    delete: true,
    view: true,
    actions: {
      "dieu-chinh-ton": true,
      "cap-nhat-dinh-muc": true,
    },
  }),
  tabFilter: {
    "sap-het": (rec) => Number(rec.stock_qty ?? 0) > 0 && Number(rec.stock_qty ?? 0) <= Number(rec.min_stock ?? 0),
    "het-hang": (rec) => Number(rec.stock_qty ?? 0) <= 0,
    "du-hang": (rec) => rec.stock_status === "du_hang",
    "vuot-muc": (rec) => rec.stock_status === "vuot_muc",
  },
  listKpis: {
    spec: {
      items: [
        { id: "kh-kpi-total", label: "Mặt hàng đang quản lý", format: "number", icon: "cube", color: "info", filter_tab: "tat-ca" },
        { id: "kh-kpi-low", label: "Dưới mức tối thiểu", format: "number", icon: "warning", color: "warning", filter_tab: "sap-het" },
        { id: "kh-kpi-empty", label: "Đã hết tồn kho", format: "number", icon: "flag", color: "danger", filter_tab: "het-hang" },
        { id: "kh-kpi-value", label: "Tổng giá trị tồn kho", format: "money", currency: "VND", icon: "coins", color: "success" },
      ],
      charts_label: "Xem biểu đồ phân bổ mức tồn",
    },
    charts: [
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "kh-list-chart-stock-status",
          title: "Phân bổ mặt hàng theo mức tồn",
          variant: "donut",
          format: "number",
        },
        compute: ({ db }) => {
          const all = db.records("hang-hoa");
          return {
            labels: STOCK_STATUS_BADGES.map((b) => b.label),
            series: [
              {
                name: "Số mặt hàng",
                values: STOCK_STATUS_BADGES.map((b) => all.filter((r) => r.stock_status === b.value).length),
              },
            ],
            summary: `${all.length.toLocaleString("vi-VN")} mã`,
          };
        },
      },
    ],
    compute: (db) => {
      const all = db.records("hang-hoa");
      const low = all.filter((r) => Number(r.stock_qty ?? 0) > 0 && Number(r.stock_qty ?? 0) <= Number(r.min_stock ?? 0)).length;
      const empty = all.filter((r) => Number(r.stock_qty ?? 0) <= 0).length;
      const value = all.reduce((s, r) => s + Number(r.stock_qty ?? 0) * Number(r.unit_cost ?? 0), 0);
      return [
        { id: "kh-kpi-total", value: all.length, note: "Toàn bộ danh mục đang theo dõi" },
        { id: "kh-kpi-low", value: low, note: "Cần lên kế hoạch đặt bổ sung" },
        { id: "kh-kpi-empty", value: empty, note: "Ưu tiên nhập kho khẩn cấp" },
        { id: "kh-kpi-value", value, note: "Tính theo đơn giá vốn bình quân" },
      ];
    },
  },
  table: {
    quick_view: true,
    soft_deletes: true,
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    customizable: {
      locked_columns: ["code", "name"],
      default_hidden_columns: ["supplier.name", "min_stock", "unit_cost"],
      default_density: "default",
    },
    csv_export: { filename: "ton-kho-hang-hoa.csv", max_rows: 5000 },
    csv_import: {
      max_rows: 500,
      max_kb: 512,
      columns: [
        { name: "code", label: "Mã hàng hoá", required: true },
        { name: "name", label: "Tên hàng hoá", required: true },
        { name: "category", label: "Nhóm vật tư", required: true },
        { name: "unit", label: "Đơn vị tính", required: true },
        { name: "stock_qty", label: "Tồn thực tế", required: true },
        { name: "unit_cost", label: "Đơn giá vốn (VND)", required: true },
      ],
    },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "sap-het", label: "Dưới mức tối thiểu", icon: "warning", badge: true, badge_color: "warning" },
      { slug: "het-hang", label: "Hết tồn kho", icon: "flag", badge: true, badge_color: "danger" },
      { slug: "du-hang", label: "Đủ tồn kho", icon: "check", badge: true, badge_color: "success" },
      { slug: "vuot-muc", label: "Vượt mức tối đa", icon: "layers", badge: true, badge_color: "info" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã hàng", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "name", label: "Tên hàng hoá", description: "bin_location", limit: 28, searchable: true, sortable: true },
      { type: "badge", name: "category", label: "Nhóm", sortable: true, options: CATEGORY_BADGES, hide_below: "md" },
      { type: "text", name: "supplier.name", label: "Nhà cung cấp", searchable: true, sortable: true, limit: 22 },
      {
        type: "number",
        name: "stock_qty",
        label: "Tồn kho",
        sortable: true,
        summaries: ["sum"],
        editable: { kind: "number", min: 0, max: 100_000 },
      },
      { type: "number", name: "min_stock", label: "Tối thiểu", sortable: true },
      { type: "money", name: "unit_cost", label: "Đơn giá vốn", currency: "VND", sortable: true, summaries: ["avg"] },
      { type: "money", name: "inventory_value", label: "Giá trị tồn", currency: "VND", sortable: true, summaries: ["sum"] },
      { type: "badge", name: "stock_status", label: "Mức tồn", sortable: true, options: STOCK_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "stock_status", label: "Mức tồn kho", display: "chips", options: STOCK_STATUS_CHOICES },
      { type: "select", name: "category", label: "Nhóm vật tư", options: CATEGORY_CHOICES },
      { type: "select", name: "supplier_id", label: "Nhà cung cấp", searchable: true },
      { type: "ternary", name: "active", label: "Đang lưu kho", true_label: "Đang theo dõi", false_label: "Ngừng theo dõi" },
    ],
    advanced_filters: [
      { name: "code", label: "Mã hàng", kind: "text" },
      { name: "name", label: "Tên hàng hoá", kind: "text" },
      { name: "category", label: "Nhóm vật tư", kind: "select", options: CATEGORY_CHOICES },
      { name: "stock_qty", label: "Tồn thực tế", kind: "number" },
      { name: "inventory_value", label: "Giá trị tồn", kind: "money", currency: "VND" },
      { name: "active", label: "Đang lưu kho", kind: "boolean" },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "dieu-chinh-ton",
        label: "Điều chỉnh tồn kho",
        icon: "sliders",
        color: "info",
        fields: [
          { type: "number", name: "new_stock_qty", label: "Số lượng tồn mới (không âm)", required: true, min: 0, max: 100_000, default: 25 },
          { type: "text", name: "reason", label: "Lý do điều chỉnh", required: true, default: "Cập nhật sau kiểm đếm nhanh tại kệ.", max_length: 180 },
        ],
      },
      {
        type: "custom",
        name: "cap-nhat-dinh-muc",
        label: "Cập nhật định mức",
        icon: "layers",
        color: "neutral",
        fields: [
          { type: "number", name: "min_stock", label: "Định mức tối thiểu", required: true, min: 1, default: 15 },
          { type: "number", name: "max_stock", label: "Định mức tối đa", required: true, min: 5, default: 80 },
        ],
      },
      { type: "delete" },
      { type: "restore" },
      { type: "force_delete" },
    ],
    bulk_actions: [
      { type: "bulk_delete" },
      { type: "bulk_restore" },
      { type: "bulk_force_delete" },
    ],
    empty_state: {
      title: "Chưa có mặt hàng nào trong kho",
      description: "Thêm danh mục hàng hoá mới để theo dõi tồn thực tế và định mức cảnh báo.",
    },
  },
  headerActions: [
    {
      type: "custom",
      name: "dieu-chinh-ton",
      label: "Điều chỉnh tồn kho",
      icon: "sliders",
      color: "info",
      fields: [
        { type: "number", name: "new_stock_qty", label: "Số lượng tồn mới", required: true, min: 0, default: 25 },
        { type: "text", name: "reason", label: "Lý do điều chỉnh", required: true, default: "Điều chỉnh theo biên bản kho." },
      ],
    },
  ],
  actions: {
    "dieu-chinh-ton": ({ record, data, updateRecord }) => {
      const qty = Math.max(0, Math.round(Number(data.new_stock_qty ?? 0)));
      if (record) {
        const reserved = Math.min(Number(record.reserved_qty ?? 0), qty);
        const unitCost = Number(record.unit_cost ?? 0);
        const minStock = Number(record.min_stock ?? 10);
        const maxStock = Number(record.max_stock ?? 60);
        updateRecord("hang-hoa", record._key, {
          stock_qty: qty,
          reserved_qty: reserved,
          available_qty: qty - reserved,
          inventory_value: qty * unitCost,
          stock_status: deriveStockStatus(qty, minStock, maxStock),
        });
      }
      return { notification: { status: "success", title: `Đã cập nhật tồn kho thành ${qty}` } };
    },
    "cap-nhat-dinh-muc": ({ record, data, updateRecord }) => {
      const minStock = Math.max(0, Math.round(Number(data.min_stock ?? 10)));
      const maxStock = Math.max(0, Math.round(Number(data.max_stock ?? 60)));
      if (maxStock < minStock) {
        return { errors: { max_stock: ["Định mức tối đa phải lớn hơn hoặc bằng định mức tối thiểu."] } };
      }
      if (record) {
        const qty = Number(record.stock_qty ?? 0);
        updateRecord("hang-hoa", record._key, {
          min_stock: minStock,
          max_stock: maxStock,
          stock_status: deriveStockStatus(qty, minStock, maxStock),
        });
      }
      return { notification: { status: "success", title: "Đã cập nhật định mức tồn kho" } };
    },
  },
  form: {
    columns: 2,
    sections: [],
    tabs: [
      {
        id: "thong-tin-hang",
        label: "Thông tin vật tư và vị trí",
        icon: "cube",
        sections: [
          {
            title: "Định danh và lưu trữ",
            columns: 2,
            fields: [
              { type: "text", name: "code", label: "Mã hàng hoá", required: true, mono: true, default: "HH-1100", max_length: 24 },
              { type: "text", name: "name", label: "Tên hàng hoá", required: true, max_length: 160 },
              { type: "select", name: "category", label: "Nhóm vật tư", required: true, default: "vat_tu_dien", options: CATEGORY_CHOICES, keep_on_create_another: true },
              { type: "text", name: "unit", label: "Đơn vị tính", required: true, default: "Cái", max_length: 30 },
              { type: "select", name: "supplier_id", label: "Nhà cung cấp chính", required: true, searchable: true },
              { type: "select", name: "warehouse", label: "Kho lưu trữ", required: true, default: "kho-bac", options: WAREHOUSE_CHOICES, keep_on_create_another: true },
              { type: "text", name: "bin_location", label: "Vị trí kệ chứa", required: true, default: "Kệ A1-01", max_length: 40 },
              { type: "toggle", name: "active", label: "Đang theo dõi lưu kho", default: true },
              { type: "textarea", name: "description", label: "Quy cách bảo quản", span: "full", rows: 3 },
            ],
          },
        ],
      },
      {
        id: "dinh-muc-gia-von",
        label: "Tồn kho, định mức và giá vốn",
        icon: "sliders",
        sections: [
          {
            title: "Kiểm soát số lượng và giá trị",
            columns: 2,
            fields: [
              { type: "number", name: "stock_qty", label: "Tồn thực tế", required: true, min: 0, default: 20 },
              { type: "number", name: "reserved_qty", label: "Đang giữ cho phiếu xuất", required: true, min: 0, default: 0 },
              { type: "number", name: "min_stock", label: "Định mức tối thiểu", required: true, min: 0, default: 15 },
              { type: "number", name: "max_stock", label: "Định mức tối đa", required: true, min: 1, default: 80 },
              { type: "money", name: "unit_cost", label: "Đơn giá vốn bình quân", required: true, currency: "VND", min: 0, default: 150_000, in_words: true },
            ],
          },
        ],
      },
    ],
  },
  quickViewInfolist: {
    columns: 1,
    sections: [
      {
        title: "Tóm tắt tồn kho mặt hàng",
        columns: 1,
        entries: [
          { type: "text", name: "code", label: "Mã hàng hoá", mono: true, copyable: true },
          { type: "badge", name: "stock_status", label: "Tình trạng tồn", options: STOCK_STATUS_BADGES },
          { type: "text", name: "name", label: "Tên hàng hoá" },
          { type: "badge", name: "category", label: "Nhóm vật tư", options: CATEGORY_BADGES },
          { type: "text", name: "bin_location", label: "Vị trí kệ chứa", mono: true },
          { type: "text", name: "supplier.name", label: "Nhà cung cấp chính" },
          { type: "number", name: "stock_qty", label: "Tồn thực tế" },
          { type: "number", name: "min_stock", label: "Định mức tối thiểu" },
          { type: "money", name: "inventory_value", label: "Giá trị tồn kho", currency: "VND" },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ mặt hàng",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã hàng hoá", mono: true, copyable: true },
          { type: "badge", name: "stock_status", label: "Tình trạng tồn", options: STOCK_STATUS_BADGES },
          { type: "text", name: "name", label: "Tên hàng hoá", span: "full" },
          { type: "badge", name: "category", label: "Nhóm vật tư", options: CATEGORY_BADGES },
          { type: "text", name: "unit", label: "Đơn vị tính" },
          { type: "text", name: "supplier.name", label: "Nhà cung cấp chính" },
          { type: "text", name: "bin_location", label: "Vị trí kệ chứa", mono: true },
          { type: "text", name: "description", label: "Quy cách bảo quản", span: "full" },
        ],
      },
      {
        title: "Số lượng và giá trị tồn",
        aside: true,
        entries: [
          { type: "number", name: "stock_qty", label: "Tồn thực tế" },
          { type: "number", name: "reserved_qty", label: "Đang giữ cho phiếu xuất" },
          { type: "number", name: "available_qty", label: "Tồn khả dụng" },
          { type: "number", name: "min_stock", label: "Định mức tối thiểu" },
          { type: "number", name: "max_stock", label: "Định mức tối đa" },
          { type: "money", name: "unit_cost", label: "Đơn giá vốn", currency: "VND" },
          { type: "money", name: "inventory_value", label: "Tổng giá trị tồn kho", currency: "VND", in_words: true },
        ],
      },
    ],
  },
  relations: [
    {
      fieldOnParent: "inbound_ids",
      hiddenOnEdit: true,
      schema: {
        name: "phieu-nhap-gan-day",
        kind: "belongs_to_many",
        title: "Phiếu nhập kho liên quan đến mặt hàng",
        icon: "inbox",
        resource: { slug: "phieu-nhap", label: "Phiếu nhập", singular_label: "phiếu nhập" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã phiếu nhập", mono: true },
            { type: "text", name: "supplier.name", label: "Nhà cung cấp" },
            { type: "date", name: "received_at", label: "Ngày nhập", format: "datetime" },
            { type: "number", name: "total_qty", label: "Tổng số lượng" },
            { type: "money", name: "total_amount", label: "Tổng giá trị", currency: "VND" },
          ],
        },
      },
    },
  ],
};
