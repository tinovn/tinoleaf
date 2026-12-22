// Primary resource declaration for `van-chuyen`: Vận đơn (`van-don`).
import { maskDemoPhone, toHoChiMinhDate, workHoursIso } from "../../../data";
import type { DemoResourceSpec } from "../../types";
import {
  HUB_CHOICES,
  SHIPMENT_STATUS_BADGES,
  SHIPMENT_STATUS_CHOICES,
} from "./shared";

export const vanDonResource: DemoResourceSpec = {
  slug: "van-don",
  label: "Vận đơn",
  singularLabel: "vận đơn",
  icon: "send",
  titleField: "display_title",
  subtitleField: "code",
  conflictCheck: true,
  createAnother: true,
  maskColumn: {
    recipient_phone: maskDemoPhone,
  },
  belongsTo: {
    "route.name": { resource: "tuyen", foreignKey: "route_id", titleField: "name" },
    "driver.name": { resource: "tai-xe", foreignKey: "driver_id", titleField: "full_name" },
    "vehicle.code": { resource: "xe", foreignKey: "vehicle_id", titleField: "code" },
    route_id: { resource: "tuyen", titleField: "name" },
    driver_id: { resource: "tai-xe", titleField: "full_name" },
    vehicle_id: { resource: "xe", titleField: "code" },
  },
  belongsToMany: {
    reconciliation_ids: { resource: "doi-soat-thu-ho", titleField: "code" },
  },
  beforeSave: (data) => {
    const code = String(data.code ?? "VD-5200");
    const recipientName = String(data.recipient_name ?? "Người nhận");
    return { ...data, display_title: `${code} · ${recipientName}` };
  },
  dependentOptions: {
    driver_id: (req, db) => {
      const routeId = typeof req.form.route_id === "string" ? req.form.route_id : "";
      const allDrivers = db.records("tai-xe").filter((d) => d.status !== "tam_nghi");
      const matched = routeId ? allDrivers.filter((d) => d.route_id === routeId) : allDrivers;
      const list = matched.length > 0 ? matched : allDrivers;
      return list.map((d) => ({ value: d._key, label: String(d.full_name ?? d._key) }));
    },
  },
  validate: (input) => {
    const pickup = typeof input.pickup_at === "string" ? Date.parse(input.pickup_at) : NaN;
    const promised = typeof input.promised_at === "string" ? Date.parse(input.promised_at) : NaN;
    if (Number.isFinite(pickup) && Number.isFinite(promised) && promised < pickup) {
      return { promised_at: ["Thời gian hẹn giao phải sau thời điểm lấy hàng."] };
    }
    return undefined;
  },
  canRecord: (record) => {
    const status = String(record.status ?? "");
    const finished = status === "da_giao" || status === "hoan_hang";
    return {
      update: true,
      delete: status !== "dang_giao",
      view: true,
      actions: {
        "xac-nhan-lay-hang": status === "cho_lay_hang",
        "xuat-tuyen-giao": status === "cho_lay_hang" || status === "da_lay_hang" || status === "giao_that_bai",
        "xac-nhan-da-giao": status === "dang_giao" || status === "da_lay_hang",
        "bao-giao-that-bai": !finished && status !== "giao_that_bai",
        "chuyen-hoan-hang": status === "giao_that_bai",
      },
    };
  },
  tabFilter: {
    "hom-nay": (rec, db) => toHoChiMinhDate(rec.pickup_at) === db.anchorDate,
    "cho-lay-hang": (rec) => rec.status === "cho_lay_hang",
    "dang-giao": (rec) => rec.status === "dang_giao" || rec.status === "da_lay_hang",
    "da-giao": (rec) => rec.status === "da_giao",
  },
  listKpis: {
    spec: {
      items: [
        { id: "vc-kpi-today", label: "Vận đơn hôm nay", format: "number", icon: "clock", color: "info", filter_tab: "hom-nay" },
        { id: "vc-kpi-transit", label: "Đang giao trên tuyến", format: "number", icon: "send", color: "info", filter_tab: "dang-giao" },
        { id: "vc-kpi-cod-open", label: "Thu hộ chưa đối soát", format: "money", currency: "VND", icon: "coins", color: "warning" },
        { id: "vc-kpi-freight", label: "Tổng cước vận chuyển", format: "money", currency: "VND", icon: "card", color: "success", filter_tab: "da-giao" },
      ],
      charts_label: "Xem biểu đồ tiến độ vận đơn",
    },
    charts: [
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "vc-list-chart-status",
          title: "Cơ cấu trạng thái vận đơn",
          variant: "donut",
          format: "number",
        },
        compute: ({ db }) => {
          const all = db.records("van-don");
          return {
            labels: SHIPMENT_STATUS_BADGES.map((b) => b.label),
            series: [
              {
                name: "Số vận đơn",
                values: SHIPMENT_STATUS_BADGES.map((b) => all.filter((r) => r.status === b.value).length),
              },
            ],
            summary: `${all.length.toLocaleString("vi-VN")} đơn`,
          };
        },
      },
    ],
    compute: (db) => {
      const all = db.records("van-don");
      const todayCount = all.filter((r) => toHoChiMinhDate(r.pickup_at) === db.anchorDate).length;
      const inTransit = all.filter((r) => r.status === "dang_giao" || r.status === "da_lay_hang").length;
      const openCod = all
        .filter((r) => r.status === "da_giao" && !r.cod_settled)
        .reduce((s, r) => s + Number(r.cod_amount ?? 0), 0);
      const totalFreight = all
        .filter((r) => r.status !== "hoan_hang")
        .reduce((s, r) => s + Number(r.shipping_fee ?? 0), 0);
      return [
        { id: "vc-kpi-today", value: todayCount, note: "Phát sinh lịch lấy trong ngày" },
        { id: "vc-kpi-transit", value: inTransit, note: "Đang được tài xế vận chuyển" },
        { id: "vc-kpi-cod-open", value: openCod, note: "Đơn đã giao chờ chốt bảng đối soát" },
        { id: "vc-kpi-freight", value: totalFreight, note: "Cước phí toàn bộ đơn không hoàn" },
      ];
    },
  },
  table: {
    quick_view: true,
    soft_deletes: true,
    per_page: 25,
    default_sort: { column: "promised_at", direction: "desc" },
    customizable: {
      locked_columns: ["code", "recipient_name"],
      default_hidden_columns: ["driver.name", "promised_at", "weight_kg"],
      default_density: "default",
    },
    csv_export: { filename: "danh-sach-van-don.csv", max_rows: 5000, can_export_unmasked: true },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "hom-nay", label: "Hôm nay", icon: "clock", badge: true, badge_color: "info" },
      { slug: "cho-lay-hang", label: "Chờ lấy", icon: "inbox", badge: true, badge_color: "warning" },
      { slug: "dang-giao", label: "Đang giao", icon: "send", badge: true, badge_color: "info" },
      { slug: "da-giao", label: "Đã giao", icon: "check", badge: true, badge_color: "success" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã vận đơn", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "recipient_name", label: "Người nhận", description: "recipient_phone", searchable: true, sortable: true },
      { type: "text", name: "route.name", label: "Tuyến", searchable: true, sortable: true, hide_below: "md", limit: 22 },
      { type: "text", name: "driver.name", label: "Tài xế", searchable: true, sortable: true },
      { type: "date", name: "promised_at", label: "Hẹn giao", format: "datetime", sortable: true },
      { type: "number", name: "weight_kg", label: "Khối lượng", suffix: "kg", decimals: 1, sortable: true, summaries: ["sum", "avg"] },
      {
        type: "money",
        name: "shipping_fee",
        label: "Cước phí",
        currency: "VND",
        sortable: true,
        summaries: ["sum", "avg"],
        editable: { kind: "money", min: 0, max: 50_000_000 },
      },
      { type: "money", name: "cod_amount", label: "Thu hộ", currency: "VND", sortable: true, summaries: ["sum"] },
      {
        type: "badge",
        name: "status",
        label: "Trạng thái",
        sortable: true,
        options: SHIPMENT_STATUS_BADGES,
        editable: {
          kind: "select",
          required: true,
          options: SHIPMENT_STATUS_CHOICES,
        },
      },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: SHIPMENT_STATUS_CHOICES },
      { type: "select", name: "route_id", label: "Tuyến vận chuyển", searchable: true },
      { type: "select", name: "driver_id", label: "Tài xế", searchable: true },
      { type: "ternary", name: "cod_settled", label: "Đối soát thu hộ", true_label: "Đã đối soát", false_label: "Chưa đối soát" },
      { type: "date_range", name: "pickup_at", label: "Ngày lấy hàng", presets: true },
    ],
    advanced_filters: [
      { name: "code", label: "Mã vận đơn", kind: "text" },
      { name: "recipient_name", label: "Người nhận", kind: "text" },
      { name: "status", label: "Trạng thái", kind: "select", options: SHIPMENT_STATUS_CHOICES },
      { name: "cod_amount", label: "Tiền thu hộ", kind: "money", currency: "VND" },
      { name: "shipping_fee", label: "Cước phí", kind: "money", currency: "VND" },
      { name: "pickup_at", label: "Ngày lấy hàng", kind: "date" },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "xac-nhan-lay-hang",
        label: "Xác nhận đã lấy hàng",
        icon: "inbox",
        color: "info",
        confirm: { kind: "confirm", title: "Xác nhận tài xế đã nhận kiện hàng từ người gửi?", confirm_label: "Đã lấy hàng" },
      },
      {
        type: "custom",
        name: "xuat-tuyen-giao",
        label: "Xuất tuyến giao hàng",
        icon: "send",
        color: "info",
        fields: [
          {
            type: "text",
            name: "notes",
            label: "Ghi chú giao nhận cho tài xế",
            required: true,
            default: "Liên hệ trước 15 phút khi đến điểm giao.",
            max_length: 180,
          },
        ],
      },
      {
        type: "custom",
        name: "xac-nhan-da-giao",
        label: "Xác nhận giao thành công",
        icon: "check",
        color: "success",
        confirm: { kind: "confirm", title: "Xác nhận người nhận đã ký nhận hàng và nộp đủ tiền thu hộ?", confirm_label: "Giao thành công" },
      },
      {
        type: "custom",
        name: "bao-giao-that-bai",
        label: "Báo giao thất bại",
        icon: "warning",
        color: "danger",
        confirm: { kind: "reason", title: "Ghi nhận giao hàng thất bại?", min_reason: 8, confirm_label: "Lưu sự cố" },
      },
      {
        type: "custom",
        name: "chuyen-hoan-hang",
        label: "Chuyển hoàn về người gửi",
        icon: "flag",
        color: "warning",
        confirm: { kind: "reason", title: "Chuyển vận đơn sang hoàn hàng về kho gửi?", min_reason: 8, confirm_label: "Xác nhận hoàn" },
      },
      { type: "delete" },
      { type: "restore" },
      { type: "force_delete" },
    ],
    bulk_actions: [
      {
        type: "custom",
        name: "lay-hang-hang-loat",
        label: "Xác nhận đã lấy hàng loạt",
        icon: "check",
        color: "info",
        confirm: { kind: "confirm", title: "Xác nhận đã lấy hàng cho các vận đơn đang chờ?", confirm_label: "Xác nhận" },
      },
      { type: "bulk_delete" },
      { type: "bulk_restore" },
      { type: "bulk_force_delete" },
    ],
    empty_state: {
      title: "Chưa có vận đơn nào",
      description: "Tạo vận đơn mới để gán tuyến đường, tài xế và theo dõi tiền thu hộ.",
    },
  },
  headerActions: [
    {
      type: "custom",
      name: "xac-nhan-da-giao",
      label: "Giao thành công",
      icon: "check",
      color: "success",
      confirm: { kind: "confirm", title: "Xác nhận giao vận đơn thành công?", confirm_label: "Xác nhận" },
    },
    {
      type: "custom",
      name: "bao-giao-that-bai",
      label: "Báo giao thất bại",
      icon: "warning",
      color: "danger",
      confirm: { kind: "reason", title: "Ghi nhận lý do giao thất bại", min_reason: 8, confirm_label: "Lưu sự cố" },
    },
  ],
  actions: {
    "xac-nhan-lay-hang": ({ record, updateRecord }) => {
      if (record) updateRecord("van-don", record._key, { status: "da_lay_hang" });
      return { notification: { status: "info", title: "Đã xác nhận lấy hàng tại điểm gửi" } };
    },
    "xuat-tuyen-giao": ({ record, data, updateRecord }) => {
      const notes = typeof data.notes === "string" && data.notes.trim() ? data.notes.trim() : "Đang trên tuyến giao.";
      if (record) updateRecord("van-don", record._key, { status: "dang_giao", notes });
      return { notification: { status: "info", title: "Đã xuất tuyến giao hàng" } };
    },
    "xac-nhan-da-giao": ({ db, record, updateRecord }) => {
      if (record) {
        updateRecord("van-don", record._key, {
          status: "da_giao",
          delivered_at: workHoursIso(db.anchorDate, 0, 15, 30),
        });
      }
      return { notification: { status: "success", title: "Đã xác nhận giao vận đơn thành công" } };
    },
    "bao-giao-that-bai": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("van-don", record._key, {
          status: "giao_that_bai",
          failure_reason: reason ?? "Không liên hệ được người nhận.",
        });
      }
      return { notification: { status: "warning", title: "Đã ghi nhận sự cố giao thất bại" } };
    },
    "chuyen-hoan-hang": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("van-don", record._key, {
          status: "hoan_hang",
          failure_reason: reason ?? "Hoàn hàng về người gửi theo yêu cầu.",
        });
      }
      return { notification: { status: "warning", title: "Đã chuyển vận đơn sang hoàn hàng" } };
    },
    "lay-hang-hang-loat": ({ records, updateRecord }) => {
      let count = 0;
      for (const rec of records ?? []) {
        if (rec.status === "cho_lay_hang") {
          updateRecord("van-don", rec._key, { status: "da_lay_hang" });
          count += 1;
        }
      }
      return { notification: { status: "success", title: `Đã xác nhận lấy hàng cho ${count} vận đơn` } };
    },
  },
  form: {
    columns: 2,
    sections: [],
    tabs: [
      {
        id: "tuyen-va-nguoi-nhan",
        label: "Người nhận và điều phối tuyến",
        icon: "send",
        sections: [
          {
            title: "Thông tin giao nhận",
            columns: 2,
            fields: [],
            items: [
              {
                type: "fieldset",
                title: "Định danh và điểm giao",
                columns: 2,
                fields: [
                  { type: "text", name: "code", label: "Mã vận đơn", required: true, mono: true, default: "VD-5200", max_length: 24 },
                  { type: "text", name: "sender_name", label: "Đơn vị gửi hàng", required: true, max_length: 140 },
                  { type: "text", name: "recipient_name", label: "Tên người nhận", required: true, max_length: 120 },
                  { type: "text", name: "recipient_phone", label: "Điện thoại người nhận", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 901" },
                  { type: "text", name: "recipient_address", label: "Địa chỉ giao hàng", required: true, span: "full", max_length: 240 },
                ],
              },
              {
                type: "fieldset",
                title: "Phân công tuyến, tài xế và phương tiện",
                columns: 2,
                fields: [
                  { type: "select", name: "hub", label: "Trung tâm trung chuyển", required: true, default: "tram-hcm", options: HUB_CHOICES, keep_on_create_another: true },
                  { type: "select", name: "route_id", label: "Tuyến vận chuyển", required: true, searchable: true, keep_on_create_another: true },
                  { type: "select", name: "driver_id", label: "Tài xế phụ trách", required: true, searchable: true, options_from_server: true, depends_on: ["route_id"] },
                  { type: "select", name: "vehicle_id", label: "Phương tiện vận chuyển", required: true, searchable: true },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "cuoc-phi-va-thu-ho",
        label: "Hàng hoá, cước phí và thu hộ",
        icon: "coins",
        sections: [
          {
            title: "Thời gian cam kết và tài chính vận đơn",
            columns: 2,
            fields: [
              { type: "datetime", name: "pickup_at", label: "Thời điểm lấy hàng", required: true },
              { type: "datetime", name: "promised_at", label: "Thời gian cam kết giao", required: true },
              { type: "number", name: "weight_kg", label: "Khối lượng kiện hàng", required: true, min: 0.1, max: 5000, step: 0.5, default: 2, suffix: "kg" },
              { type: "money", name: "shipping_fee", label: "Cước phí vận chuyển", required: true, currency: "VND", min: 0, default: 45_000, in_words: true },
              { type: "money", name: "cod_amount", label: "Tiền thu hộ khi giao", required: true, currency: "VND", min: 0, default: 0, in_words: true },
              { type: "toggle", name: "cod_settled", label: "Đã đối soát tiền thu hộ", default: false },
              { type: "select", name: "status", label: "Trạng thái vận đơn", required: true, default: "cho_lay_hang", options: SHIPMENT_STATUS_CHOICES },
              {
                type: "textarea",
                name: "failure_reason",
                label: "Lý do giao thất bại hoặc hoàn hàng",
                span: "full",
                rows: 2,
                visible_when: { field: "status", op: "in", values: ["giao_that_bai", "hoan_hang"] },
              },
              { type: "textarea", name: "notes", label: "Ghi chú điều phối", span: "full", rows: 2 },
            ],
          },
        ],
      },
    ],
  },
  infolistEntryVisible: (entryName, record) => {
    if (entryName === "delivered_at") return Boolean(record.delivered_at);
    return true;
  },
  quickViewInfolist: {
    columns: 1,
    sections: [
      {
        title: "Tóm tắt vận đơn",
        columns: 1,
        entries: [
          { type: "text", name: "code", label: "Mã vận đơn", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: SHIPMENT_STATUS_BADGES },
          { type: "text", name: "recipient_name", label: "Người nhận" },
          { type: "text", name: "recipient_phone", label: "Điện thoại người nhận", copyable: true },
          { type: "text", name: "route.name", label: "Tuyến vận chuyển" },
          { type: "text", name: "driver.name", label: "Tài xế phụ trách" },
          { type: "money", name: "shipping_fee", label: "Cước phí", currency: "VND" },
          { type: "money", name: "cod_amount", label: "Tiền thu hộ", currency: "VND", in_words: true },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Hành trình và điểm giao nhận",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã vận đơn", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: SHIPMENT_STATUS_BADGES },
          { type: "text", name: "sender_name", label: "Đơn vị gửi hàng" },
          { type: "text", name: "recipient_name", label: "Người nhận" },
          { type: "text", name: "recipient_phone", label: "Điện thoại người nhận", copyable: true },
          { type: "text", name: "route.name", label: "Tuyến vận chuyển" },
          { type: "text", name: "driver.name", label: "Tài xế phụ trách" },
          { type: "text", name: "vehicle.code", label: "Mã phương tiện", mono: true },
          { type: "text", name: "recipient_address", label: "Địa chỉ giao hàng", span: "full" },
          { type: "text", name: "notes", label: "Ghi chú điều phối", span: "full" },
        ],
      },
      {
        title: "Thời gian và cước phí",
        aside: true,
        entries: [
          { type: "date", name: "pickup_at", label: "Lấy hàng lúc", format: "datetime" },
          { type: "date", name: "promised_at", label: "Cam kết giao trước", format: "datetime" },
          { type: "date", name: "delivered_at", label: "Giao thành công lúc", format: "datetime" },
          { type: "number", name: "weight_kg", label: "Khối lượng", suffix: "kg" },
          { type: "money", name: "shipping_fee", label: "Cước phí vận chuyển", currency: "VND" },
          { type: "money", name: "cod_amount", label: "Tiền thu hộ", currency: "VND", in_words: true },
          { type: "boolean", name: "cod_settled", label: "Đã đối soát thu hộ" },
        ],
      },
    ],
  },
  relations: [
    {
      fieldOnParent: "reconciliation_ids",
      hiddenOnEdit: true,
      schema: {
        name: "bang-doi-soat-lien-quan",
        kind: "belongs_to_many",
        title: "Bảng đối soát tiền thu hộ liên quan",
        icon: "coins",
        resource: { slug: "doi-soat-thu-ho", label: "Đối soát tiền thu hộ", singular_label: "bảng đối soát" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã đối soát", mono: true },
            { type: "text", name: "driver.name", label: "Tài xế nộp tiền" },
            { type: "date", name: "settlement_date", label: "Ngày đối soát", format: "date" },
            { type: "money", name: "total_cod", label: "Tổng thu hộ", currency: "VND" },
            { type: "money", name: "net_payable", label: "Thực trả khách", currency: "VND" },
          ],
        },
      },
    },
  ],
};
