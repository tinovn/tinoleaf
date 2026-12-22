// Resource declaration for `phieu-sua-chua` (Phiếu sửa chữa) inside `gara`.
// Automatically recalculates `parts_total`, `labor_total`, `total_amount`, and `item_count` from repeater items.
import type { RepeaterItem } from "@renderer/schema";
import { toHoChiMinhDate } from "../../data";
import type { DemoResourceSpec } from "../types";
import {
  BAY_OPTIONS,
  PART_CATEGORY_BADGES,
  REPAIR_STATUS_BADGES,
  REPAIR_STATUS_CHOICES,
  SERVICE_GROUP_BADGES,
  SERVICE_GROUP_CHOICES,
  STOCK_STATUS_BADGES,
} from "./constants";

export const phieuSuaChuaResource: DemoResourceSpec = {
  slug: "phieu-sua-chua",
  label: "Phiếu sửa chữa",
  singularLabel: "phiếu sửa chữa",
  icon: "clipboard",
  titleField: "display_title",
  subtitleField: "vehicle_owner",
  conflictCheck: true,
  createAnother: true,
  belongsTo: {
    "vehicle.plate": { resource: "xe-khach", foreignKey: "vehicle_id", titleField: "plate_code" },
    "mechanic.name": { resource: "tho-sua", foreignKey: "mechanic_id", titleField: "full_name" },
    vehicle_id: { resource: "xe-khach", titleField: "plate_code" },
    mechanic_id: { resource: "tho-sua", titleField: "full_name" },
  },
  belongsToMany: {
    part_ids: { resource: "phu-tung", titleField: "name" },
  },
  dependentOptions: {
    mechanic_id: (req, db) => {
      const group = typeof req.form.service_group === "string" ? req.form.service_group : "";
      return db
        .records("tho-sua")
        .filter((m) => Boolean(m.available) && (!group || m.specialty === group))
        .map((m) => ({ value: m._key, label: String(m.full_name ?? m._key) }));
    },
  },
  rowUrls: (record, basePath) => ({
    code: `${basePath}/phieu-sua-chua/${encodeURIComponent(record._key)}`,
    checklist_download: "/demo/media/tai-lieu-mau.txt",
  }),
  canRecord: (record) => {
    const status = String(record.status ?? "");
    const closed = status === "da_ban_giao" || status === "da_huy";
    return {
      update: !closed,
      delete: status === "tiep_nhan" || status === "da_huy",
      view: true,
      actions: {
        "dua-len-cau-nang": status === "tiep_nhan" || status === "chan_doan",
        "hoan-tat-ky-thuat": status === "dang_sua" || status === "chan_doan",
        "ban-giao-xe": status === "cho_giao",
        "huy-phieu-sua": !closed,
      },
    };
  },
  tabFilter: {
    "dang-sua": (rec) => rec.status === "tiep_nhan" || rec.status === "chan_doan" || rec.status === "dang_sua",
    "cho-giao": (rec) => rec.status === "cho_giao",
    "da-ban-giao": (rec) => rec.status === "da_ban_giao",
    "hom-nay": (rec, db) => toHoChiMinhDate(rec.received_at) === db.anchorDate,
  },
  validate: (input) => {
    const rec = String(input.received_at ?? "");
    const prom = String(input.promised_at ?? "");
    if (rec && prom && prom < rec) {
      return {
        promised_at: ["Thời điểm hẹn giao xe phải sau thời điểm tiếp nhận xe."],
      };
    }
    return undefined;
  },
  beforeSave: (data, { db }) => {
    const items = Array.isArray(data.items) ? (data.items as RepeaterItem[]) : [];
    const partsTotal = items
      .filter((it) => it.item_kind === "phu_tung")
      .reduce((s, it) => s + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0), 0);
    const laborTotal = items
      .filter((it) => it.item_kind !== "phu_tung")
      .reduce((s, it) => s + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0), 0);
    const vehicle = db.find("xe-khach", String(data.vehicle_id ?? ""));
    const mechanic = db.find("tho-sua", String(data.mechanic_id ?? ""));
    return {
      ...data,
      display_title: `${String(data.code ?? "PSC")} · ${String(vehicle?.plate_code ?? "51W-000.00")}`.trim(),
      vehicle_owner: String(vehicle?.owner_name ?? data.vehicle_owner ?? "Khách vãng lai"),
      workshop: String(mechanic?.workshop ?? vehicle?.workshop ?? data.workshop ?? "xuong-bac"),
      item_count: items.length,
      parts_total: partsTotal,
      labor_total: laborTotal,
      total_amount: partsTotal + laborTotal,
    };
  },
  listKpis: {
    spec: {
      items: [
        { id: "gara-kpi-in-shop", label: "Xe đang xử lý trong xưởng", format: "number", icon: "gear", color: "warning", filter_tab: "dang-sua" },
        { id: "gara-kpi-ready", label: "Sẵn sàng bàn giao khách", format: "number", icon: "check", color: "info", filter_tab: "cho-giao" },
        { id: "gara-kpi-revenue", label: "Doanh thu phiếu đã bàn giao", format: "money", currency: "VND", icon: "coins", color: "success" },
        { id: "gara-kpi-avg", label: "Giá trị bình quân mỗi phiếu", format: "money", currency: "VND", icon: "bars", color: "info" },
      ],
    },
    compute: (db) => {
      const all = db.records("phieu-sua-chua");
      const inShop = all.filter(
        (r) => r.status === "tiep_nhan" || r.status === "chan_doan" || r.status === "dang_sua",
      ).length;
      const ready = all.filter((r) => r.status === "cho_giao").length;
      const done = all.filter((r) => r.status === "da_ban_giao");
      const revenue = done.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
      const avg = done.length > 0 ? Math.round(revenue / done.length) : 0;
      return [
        { id: "gara-kpi-in-shop", value: inShop, note: "Đang tiếp nhận và sửa chữa" },
        { id: "gara-kpi-ready", value: ready, note: "Đã nghiệm thu chạy thử" },
        { id: "gara-kpi-revenue", value: revenue, note: "Cộng từ phiếu đã bàn giao" },
        { id: "gara-kpi-avg", value: avg, note: "Bình quân mỗi phiếu hoàn tất" },
      ];
    },
  },
  table: {
    quick_view: true,
    soft_deletes: true,
    per_page: 25,
    default_sort: { column: "promised_at", direction: "desc" },
    customizable: {
      locked_columns: ["code", "vehicle.plate"],
      default_density: "default",
    },
    csv_export: { filename: "phieu-sua-chua-gara.csv", max_rows: 5000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "dang-sua", label: "Đang xử lý", icon: "gear", badge: true, badge_color: "warning" },
      { slug: "cho-giao", label: "Chờ giao xe", icon: "clock", badge: true, badge_color: "info" },
      { slug: "da-ban-giao", label: "Đã bàn giao", icon: "check", badge: true, badge_color: "success" },
      { slug: "hom-nay", label: "Tiếp nhận hôm nay", icon: "calendar", badge: true, badge_color: "info" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã phiếu", mono: true, link: "page", copyable: true, searchable: true, sortable: true },
      { type: "text", name: "vehicle.plate", label: "Biển số mẫu", description: "vehicle_owner", mono: true, searchable: true, sortable: true },
      { type: "text", name: "mechanic.name", label: "Thợ phụ trách", searchable: true, sortable: true, hide_below: "md" },
      { type: "text", name: "bay_name", label: "Vị trí cầu", hide_below: "md" },
      { type: "date", name: "promised_at", label: "Hẹn giao xe", format: "datetime", sortable: true, hide_below: "lg" },
      {
        type: "money",
        name: "total_amount",
        label: "Tổng chi phí",
        currency: "VND",
        sortable: true,
        summaries: ["sum", "avg"],
      },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: REPAIR_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: REPAIR_STATUS_CHOICES },
      { type: "select", name: "service_group", label: "Nhóm dịch vụ", options: SERVICE_GROUP_CHOICES },
      { type: "select", name: "mechanic_id", label: "Thợ phụ trách", searchable: true },
      { type: "date_range", name: "received_at", label: "Ngày tiếp nhận", presets: true },
    ],
    advanced_filters: [
      { name: "code", label: "Mã phiếu", kind: "text" },
      { name: "vehicle.plate", label: "Biển số mẫu", kind: "text" },
      { name: "total_amount", label: "Tổng chi phí", kind: "money", currency: "VND" },
      { name: "service_group", label: "Nhóm dịch vụ", kind: "select", options: [SERVICE_GROUP_CHOICES[0]!, ...SERVICE_GROUP_CHOICES.slice(1)] },
      { name: "status", label: "Trạng thái", kind: "select", options: [REPAIR_STATUS_CHOICES[0]!, ...REPAIR_STATUS_CHOICES.slice(1)] },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "dua-len-cau-nang",
        label: "Đưa xe lên cầu sửa",
        icon: "gear",
        color: "info",
        fields: [
          { type: "select", name: "bay_name", label: "Chọn cầu nâng", required: true, default: "Cầu nâng 1", options: BAY_OPTIONS },
        ],
      },
      {
        type: "custom",
        name: "hoan-tat-ky-thuat",
        label: "Nghiệm thu chờ giao xe",
        icon: "check",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Xác nhận kỹ thuật đã hoàn tất và sẵn sàng bàn giao xe?",
          confirm_label: "Chuyển chờ giao",
        },
      },
      {
        type: "custom",
        name: "ban-giao-xe",
        label: "Bàn giao và thu tiền",
        icon: "coins",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận khách đã nghiệm thu xe và thanh toán đủ phiếu sửa chữa?",
          confirm_label: "Hoàn tất bàn giao",
        },
      },
      {
        type: "custom",
        name: "huy-phieu-sua",
        label: "Huỷ phiếu sửa chữa",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Huỷ phiếu sửa chữa này?",
          min_reason: 8,
          confirm_label: "Xác nhận huỷ",
        },
      },
      { type: "delete" },
      { type: "restore" },
      { type: "force_delete" },
    ],
    bulk_actions: [
      {
        type: "custom",
        name: "chuyen-cho-giao-hang-loat",
        label: "Chuyển sang chờ giao xe",
        icon: "check",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Chuyển các phiếu đang sửa đã chọn sang trạng thái Chờ giao xe?",
          confirm_label: "Xác nhận",
        },
      },
      { type: "bulk_delete" },
      { type: "bulk_restore" },
      { type: "bulk_force_delete" },
    ],
  },
  headerActions: [
    {
      type: "custom",
      name: "hoan-tat-ky-thuat",
      label: "Nghiệm thu chờ giao xe",
      icon: "check",
      color: "info",
      confirm: {
        kind: "confirm",
        title: "Xác nhận đã hoàn tất kỹ thuật cho phiếu sửa chữa này?",
        confirm_label: "Chuyển chờ giao",
      },
    },
    {
      type: "custom",
      name: "ban-giao-xe",
      label: "Bàn giao và thu tiền",
      icon: "coins",
      color: "success",
      confirm: {
        kind: "confirm",
        title: "Xác nhận hoàn tất bàn giao xe cho khách hàng?",
        confirm_label: "Bàn giao ngay",
      },
    },
    {
      type: "custom",
      name: "huy-phieu-sua",
      label: "Huỷ phiếu",
      icon: "warning",
      color: "danger",
      confirm: {
        kind: "reason",
        title: "Ghi rõ lý do huỷ phiếu sửa chữa?",
        min_reason: 8,
        confirm_label: "Huỷ phiếu",
      },
    },
  ],
  actions: {
    "dua-len-cau-nang": ({ record, data, updateRecord }) => {
      if (record) {
        updateRecord("phieu-sua-chua", record._key, {
          status: "dang_sua",
          bay_name: String(data.bay_name ?? record.bay_name ?? "Cầu nâng 1"),
        });
      }
      return { notification: { status: "info", title: "Đã đưa xe lên cầu nâng bắt đầu sửa chữa" } };
    },
    "hoan-tat-ky-thuat": ({ record, updateRecord }) => {
      if (record) updateRecord("phieu-sua-chua", record._key, { status: "cho_giao" });
      return { notification: { status: "success", title: "Đã chuyển xe sang khu chờ bàn giao" } };
    },
    "ban-giao-xe": ({ record, updateRecord }) => {
      if (record) updateRecord("phieu-sua-chua", record._key, { status: "da_ban_giao" });
      return { notification: { status: "success", title: "Đã bàn giao xe và ghi nhận doanh thu" } };
    },
    "huy-phieu-sua": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("phieu-sua-chua", record._key, {
          status: "da_huy",
          cancel_reason: reason ?? "Khách yêu cầu huỷ phiếu sửa chữa.",
        });
      }
      return { notification: { status: "warning", title: "Đã huỷ phiếu sửa chữa" } };
    },
    "chuyen-cho-giao-hang-loat": ({ records, updateRecord }) => {
      let count = 0;
      for (const rec of records ?? []) {
        if (rec.status === "dang_sua" || rec.status === "chan_doan") {
          updateRecord("phieu-sua-chua", rec._key, { status: "cho_giao" });
          count += 1;
        }
      }
      return { notification: { status: "success", title: `Đã chuyển ${count} xe sang trạng thái chờ bàn giao` } };
    },
  },
  form: {
    columns: 2,
    sections: [],
    tabs: [
      {
        id: "tiep-nhan-xe",
        label: "Tiếp nhận và phân công",
        icon: "gear",
        sections: [
          {
            title: "Thông tin xe và cố vấn tiếp nhận",
            columns: 2,
            fields: [
              { type: "text", name: "code", label: "Mã phiếu sửa chữa", required: true, mono: true, default: "PSC-3199" },
              { type: "select", name: "vehicle_id", label: "Xe của khách", required: true, searchable: true },
              {
                type: "radio",
                name: "service_group",
                label: "Nhóm dịch vụ xưởng",
                required: true,
                default: "bao_duong",
                buttons: true,
                span: "full",
                keep_on_create_another: true,
                options: [
                  { value: "bao_duong", label: "Bảo dưỡng định kỳ", icon: "check", color: "info" },
                  { value: "may_gam", label: "Máy gầm", icon: "gear", color: "warning" },
                  { value: "dien_lanh", label: "Điện lạnh", icon: "bolt", color: "success" },
                  { value: "dong_son", label: "Đồng sơn", icon: "sliders", color: "neutral" },
                ],
              },
              {
                type: "select",
                name: "mechanic_id",
                label: "Thợ sửa chữa phụ trách",
                required: true,
                searchable: true,
                options_from_server: true,
                depends_on: ["service_group"],
              },
              { type: "select", name: "bay_name", label: "Cầu nâng tiếp nhận", required: true, default: "Cầu nâng 1", options: BAY_OPTIONS },
              { type: "number", name: "odometer_km", label: "Số công tơ mét lúc vào xưởng", required: true, min: 0, max: 999_999, default: 30_000, suffix: "km" },
              { type: "select", name: "status", label: "Trạng thái phiếu", required: true, default: "tiep_nhan", options: REPAIR_STATUS_CHOICES },
              { type: "datetime", name: "received_at", label: "Thời điểm tiếp nhận", required: true, lunar: true },
              { type: "datetime", name: "promised_at", label: "Thời điểm hẹn giao xe", required: true },
              { type: "textarea", name: "customer_request", label: "Yêu cầu của chủ xe và hiện trạng ban đầu", required: true, span: "full", rows: 3 },
              {
                type: "textarea",
                name: "cancel_reason",
                label: "Lý do huỷ phiếu",
                span: "full",
                rows: 2,
                visible_when: { field: "status", op: "eq", value: "da_huy" },
              },
            ],
          },
        ],
      },
      {
        id: "hang-muc-phu-tung",
        label: "Phụ tùng và công sửa",
        icon: "coins",
        sections: [
          {
            title: "Bảng kê phụ tùng thay thế và tiền công thợ (Tổng phiếu tự động cộng khớp dòng)",
            columns: 2,
            fields: [
              {
                type: "repeater",
                name: "items",
                label: "Danh mục phụ tùng và công sửa",
                span: "full",
                required: true,
                min_items: 1,
                max_items: 20,
                columns: 4,
                reorderable: true,
                collapsible: true,
                cloneable: true,
                item_key: "item_id",
                item_label: "item_name",
                add_label: "Thêm hạng mục",
                fields: [
                  {
                    type: "select",
                    name: "item_kind",
                    label: "Loại hạng mục",
                    required: true,
                    default: "phu_tung",
                    options: [
                      { value: "phu_tung", label: "Phụ tùng vật tư" },
                      { value: "cong_sua", label: "Công sửa chữa" },
                    ],
                  },
                  { type: "text", name: "item_name", label: "Tên phụ tùng hoặc công việc", required: true, span: 2 },
                  { type: "number", name: "quantity", label: "Số lượng", required: true, min: 1, max: 50, default: 1 },
                  { type: "money", name: "unit_price", label: "Đơn giá", required: true, currency: "VND", min: 0, default: 350_000, span: 2 },
                ],
              },
              {
                type: "file_upload",
                name: "attachment",
                label: "Ảnh hiện trạng xe khi tiếp nhận",
                span: "full",
                image: true,
                max_kb: 2048,
                accept: ["image/png", "image/jpeg", "image/webp"],
              },
            ],
          },
        ],
      },
    ],
  },
  infolistEntryVisible: (entryName, record) => {
    if (entryName === "cancel_reason") return record.status === "da_huy";
    return true;
  },
  quickViewInfolist: {
    columns: 1,
    sections: [
      {
        title: "Tóm tắt phiếu sửa chữa",
        columns: 1,
        entries: [
          { type: "text", name: "code", label: "Mã phiếu", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: REPAIR_STATUS_BADGES },
          { type: "text", name: "vehicle.plate", label: "Biển số mẫu", mono: true },
          { type: "text", name: "vehicle_owner", label: "Chủ xe" },
          { type: "text", name: "mechanic.name", label: "Thợ phụ trách" },
          { type: "text", name: "bay_name", label: "Cầu nâng" },
          { type: "date", name: "promised_at", label: "Hẹn giao xe", format: "datetime" },
          { type: "money", name: "total_amount", label: "Tổng chi phí", currency: "VND" },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin phiếu sửa chữa",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã phiếu", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: REPAIR_STATUS_BADGES },
          { type: "text", name: "vehicle.plate", label: "Biển số mẫu", mono: true },
          { type: "text", name: "vehicle_owner", label: "Chủ xe" },
          { type: "text", name: "mechanic.name", label: "Thợ phụ trách" },
          { type: "badge", name: "service_group", label: "Nhóm dịch vụ", options: SERVICE_GROUP_BADGES },
          { type: "text", name: "bay_name", label: "Vị trí cầu nâng" },
          { type: "number", name: "odometer_km", label: "Số công tơ mét", suffix: "km" },
          { type: "date", name: "received_at", label: "Tiếp nhận lúc", format: "datetime", lunar: true },
          { type: "date", name: "promised_at", label: "Hẹn giao xe", format: "datetime" },
          { type: "text", name: "customer_request", label: "Yêu cầu khách hàng", span: "full" },
        ],
      },
      {
        title: "Tổng hợp chi phí sửa chữa",
        aside: true,
        entries: [
          { type: "number", name: "item_count", label: "Số hạng mục", suffix: "mục" },
          { type: "money", name: "parts_total", label: "Tổng tiền phụ tùng", currency: "VND" },
          { type: "money", name: "labor_total", label: "Tổng tiền công thợ", currency: "VND" },
          { type: "money", name: "total_amount", label: "Tổng thanh toán", currency: "VND", in_words: true },
          {
            type: "text",
            name: "checklist_download",
            label: "Phiếu kiểm tra an toàn 32 điểm",
            link: "download",
            placeholder: "Tải biên bản kiểm tra mẫu",
          },
        ],
      },
    ],
  },
  relations: [
    {
      fieldOnParent: "part_ids",
      schema: {
        name: "phu-tung-su-dung",
        kind: "belongs_to_many",
        title: "Phụ tùng xuất kho cho phiếu sửa chữa",
        icon: "layers",
        resource: { slug: "phu-tung", label: "Phụ tùng", singular_label: "phụ tùng" },
        can: { create: false, attach: true, detach: true },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã phụ tùng", mono: true },
            { type: "text", name: "name", label: "Tên phụ tùng", searchable: true },
            { type: "badge", name: "category", label: "Nhóm hàng", options: PART_CATEGORY_BADGES },
            { type: "money", name: "unit_price", label: "Đơn giá bán", currency: "VND" },
            { type: "badge", name: "stock_status", label: "Tồn kho", options: STOCK_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
