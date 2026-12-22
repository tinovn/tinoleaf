// Primary resource `dat-phong` (Đặt phòng) for `khach-san`.
// Strictly validates check_out_date > check_in_date and recomputes nights & total_amount on save/extend.
import { addDays, diffDays } from "../../data";
import type { DemoResourceSpec } from "../types";
import {
  BOOKING_SOURCE_CHOICES,
  BOOKING_STATUS_BADGES,
  BOOKING_STATUS_CHOICES,
  EXTRA_SERVICE_STATUS_BADGES,
  ROOM_TYPE_BADGES,
  ROOM_TYPE_CHOICES,
} from "./shared";

export const datPhongResource: DemoResourceSpec = {
  slug: "dat-phong",
  label: "Đặt phòng",
  singularLabel: "phiếu đặt phòng",
  icon: "calendar",
  titleField: "display_title",
  subtitleField: "code",
  conflictCheck: true,
  createAnother: true,
  belongsTo: {
    "guest.name": { resource: "khach-luu-tru", foreignKey: "guest_id", titleField: "full_name" },
    "room.name": { resource: "phong", foreignKey: "room_id", titleField: "name" },
    guest_id: { resource: "khach-luu-tru", titleField: "full_name" },
    room_id: { resource: "phong", titleField: "name" },
  },
  dependentOptions: {
    room_id: (req, db) => {
      const rt = typeof req.form.room_type === "string" ? req.form.room_type : "";
      return db
        .records("phong")
        .filter((r) => r.housekeeping_status !== "bao_tri" && (!rt || r.room_type === rt))
        .map((r) => ({ value: r._key, label: String(r.name ?? r._key) }));
    },
  },
  validate: (input) => {
    const checkIn = typeof input.check_in_date === "string" ? input.check_in_date : "";
    const checkOut = typeof input.check_out_date === "string" ? input.check_out_date : "";
    if (checkIn && checkOut && checkOut <= checkIn) {
      return { check_out_date: ["Ngày trả phòng phải sau ngày nhận phòng ít nhất một đêm."] };
    }
    return undefined;
  },
  beforeSave: (data, { current, db }) => {
    const checkIn = String(data.check_in_date ?? current?.check_in_date ?? "");
    const checkOut = String(data.check_out_date ?? current?.check_out_date ?? "");
    const nights = Math.max(1, diffDays(checkIn, checkOut));
    const nightlyRate = Math.max(0, Number(data.nightly_rate ?? current?.nightly_rate ?? 0));
    const extraTotal = Math.max(0, Number(data.extra_service_total ?? current?.extra_service_total ?? 0));
    const code = String(data.code ?? current?.code ?? "DP");
    const guestId = String(data.guest_id ?? current?.guest_id ?? "");
    const guestName = db.relatedTitle("khach-luu-tru", guestId, "full_name") ?? "";
    return {
      ...data,
      display_title: guestName ? `${code} · ${guestName}` : code,
      nights,
      extra_service_total: extraTotal,
      total_amount: nights * nightlyRate + extraTotal,
    };
  },
  canRecord: (record) => {
    const st = String(record.status ?? "");
    return {
      update: st !== "da_huy",
      delete: st !== "dang_o",
      view: true,
      actions: {
        "nhan-phong": st === "da_dat",
        "tra-phong": st === "dang_o",
        "gia-han-luu-tru": st === "da_dat" || st === "dang_o",
        "huy-dat-phong": st === "da_dat",
      },
    };
  },
  tabFilter: {
    "nhan-hom-nay": (r, db) => String(r.check_in_date ?? "") === db.anchorDate && r.status !== "da_huy",
    "tra-hom-nay": (r, db) => String(r.check_out_date ?? "") === db.anchorDate && r.status !== "da_huy",
    "dang-luu-tru": (r) => r.status === "dang_o",
    "sap-den": (r, db) => String(r.check_in_date ?? "") > db.anchorDate && r.status === "da_dat",
  },
  listKpis: {
    spec: {
      items: [
        { id: "ks-kpi-in", label: "Nhận phòng hôm nay", format: "number", icon: "key", color: "info", filter_tab: "nhan-hom-nay" },
        { id: "ks-kpi-out", label: "Trả phòng hôm nay", format: "number", icon: "clock", color: "warning", filter_tab: "tra-hom-nay" },
        { id: "ks-kpi-staying", label: "Phòng đang lưu trú", format: "number", icon: "users", color: "success", filter_tab: "dang-luu-tru" },
        { id: "ks-kpi-total", label: "Tổng doanh thu lưu trú", format: "money", currency: "VND", icon: "coins", color: "success" },
      ],
      charts_label: "Xem biểu đồ hạng phòng đã đặt",
    },
    charts: [
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "ks-list-chart-roomtype",
          title: "Phiếu đặt phòng theo hạng phòng",
          variant: "donut",
          format: "number",
        },
        compute: ({ db }) => {
          const all = db.records("dat-phong").filter((r) => r.status !== "da_huy");
          return {
            labels: ROOM_TYPE_BADGES.map((b) => b.label),
            series: [{ name: "Phiếu đặt", values: ROOM_TYPE_BADGES.map((b) => all.filter((r) => r.room_type === b.value).length) }],
          };
        },
      },
    ],
    compute: (db) => {
      const all = db.records("dat-phong");
      const inToday = all.filter((r) => String(r.check_in_date ?? "") === db.anchorDate && r.status !== "da_huy").length;
      const outToday = all.filter((r) => String(r.check_out_date ?? "") === db.anchorDate && r.status !== "da_huy").length;
      const staying = all.filter((r) => r.status === "dang_o").length;
      const rev = all
        .filter((r) => r.status === "dang_o" || r.status === "da_tra_phong")
        .reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
      return [
        { id: "ks-kpi-in", value: inToday, note: "Nhấp để lọc khách nhận hôm nay" },
        { id: "ks-kpi-out", value: outToday, note: "Nhấp để lọc khách trả hôm nay" },
        { id: "ks-kpi-staying", value: staying, note: "Nhấp để lọc phòng đang có khách" },
        { id: "ks-kpi-total", value: rev, note: "Gồm tiền phòng và dịch vụ thêm" },
      ];
    },
  },
  quickViewInfolist: {
    columns: 1,
    sections: [
      {
        title: "Tóm tắt phiếu đặt phòng",
        columns: 1,
        entries: [
          { type: "text", name: "code", label: "Mã đặt phòng", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: BOOKING_STATUS_BADGES },
          { type: "text", name: "guest.name", label: "Khách lưu trú" },
          { type: "text", name: "room.name", label: "Phòng nghỉ" },
          { type: "badge", name: "room_type", label: "Hạng phòng", options: ROOM_TYPE_BADGES },
          { type: "date", name: "check_in_date", label: "Ngày nhận phòng", format: "date", lunar: true },
          { type: "date", name: "check_out_date", label: "Ngày trả phòng", format: "date" },
          { type: "number", name: "nights", label: "Số đêm lưu trú", suffix: "đêm" },
          { type: "money", name: "total_amount", label: "Tổng cộng hoá đơn", currency: "VND" },
        ],
      },
    ],
  },
  table: {
    quick_view: true,
    soft_deletes: true,
    per_page: 25,
    default_sort: { column: "check_in_date", direction: "desc" },
    customizable: {
      locked_columns: ["code", "guest.name"],
      default_hidden_columns: ["nights"],
      default_density: "default",
    },
    csv_export: { filename: "danh-sach-dat-phong.csv", max_rows: 5000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "nhan-hom-nay", label: "Nhận phòng hôm nay", icon: "key", badge: true, badge_color: "info" },
      { slug: "tra-hom-nay", label: "Trả phòng hôm nay", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "dang-luu-tru", label: "Đang lưu trú", icon: "users", badge: true, badge_color: "success" },
      { slug: "sap-den", label: "Sắp đến", icon: "calendar", badge: true, badge_color: "neutral" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã đặt phòng", mono: true, searchable: true, sortable: true },
      { type: "text", name: "guest.name", label: "Khách lưu trú", description: "room.name", searchable: true, sortable: true },
      { type: "badge", name: "room_type", label: "Hạng phòng", sortable: true, options: ROOM_TYPE_BADGES, hide_below: "lg" },
      { type: "date", name: "check_in_date", label: "Nhận phòng", format: "date", lunar: true, sortable: true },
      { type: "date", name: "check_out_date", label: "Trả phòng", format: "date", sortable: true },
      { type: "number", name: "nights", label: "Số đêm", suffix: "đêm", sortable: true, summaries: ["sum", "avg"], hide_below: "md" },
      { type: "money", name: "total_amount", label: "Tổng cộng", currency: "VND", sortable: true, summaries: ["sum", "avg"] },
      {
        type: "badge",
        name: "status",
        label: "Trạng thái",
        sortable: true,
        options: BOOKING_STATUS_BADGES,
        editable: {
          kind: "select",
          required: true,
          options: [BOOKING_STATUS_CHOICES[0]!, ...BOOKING_STATUS_CHOICES.slice(1)],
        },
      },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: BOOKING_STATUS_CHOICES },
      { type: "select", name: "room_type", label: "Hạng phòng", options: ROOM_TYPE_CHOICES },
      { type: "select", name: "source", label: "Kênh đặt phòng", options: BOOKING_SOURCE_CHOICES },
      { type: "date_range", name: "check_in_date", label: "Ngày nhận phòng", presets: true },
    ],
    advanced_filters: [
      { name: "code", label: "Mã đặt phòng", kind: "text" },
      { name: "guest.name", label: "Khách lưu trú", kind: "text" },
      { name: "nights", label: "Số đêm", kind: "number" },
      { name: "total_amount", label: "Tổng tiền phòng", kind: "money", currency: "VND" },
      { name: "check_in_date", label: "Ngày nhận phòng", kind: "date" },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "nhan-phong",
        label: "Làm thủ tục nhận phòng",
        icon: "key",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Xác nhận giao chìa khoá và nhận phòng cho khách?",
          confirm_label: "Nhận phòng ngay",
        },
      },
      {
        type: "custom",
        name: "gia-han-luu-tru",
        label: "Gia hạn thêm đêm",
        icon: "calendar",
        color: "info",
        fields: [
          { type: "number", name: "extra_nights", label: "Số đêm muốn gia hạn thêm", required: true, min: 1, max: 14, default: 1, suffix: "đêm" },
        ],
      },
      {
        type: "custom",
        name: "tra-phong",
        label: "Làm thủ tục trả phòng",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận trả phòng và tự động tạo phiếu dọn phòng cho bộ phận buồng phòng?",
          confirm_label: "Hoàn tất trả phòng",
        },
      },
      {
        type: "custom",
        name: "huy-dat-phong",
        label: "Huỷ đặt phòng",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Xác nhận huỷ phiếu đặt phòng này?",
          confirm_label: "Xác nhận huỷ",
          min_reason: 8,
        },
      },
      { type: "delete" },
      { type: "restore" },
      { type: "force_delete" },
    ],
    bulk_actions: [{ type: "bulk_delete" }, { type: "bulk_restore" }, { type: "bulk_force_delete" }],
  },
  quickViewActions: [
    {
      type: "custom",
      name: "nhan-phong",
      label: "Nhận phòng",
      icon: "key",
      color: "info",
      confirm: { kind: "confirm", title: "Xác nhận làm thủ tục nhận phòng?", confirm_label: "Nhận phòng" },
    },
    {
      type: "custom",
      name: "tra-phong",
      label: "Trả phòng",
      icon: "check",
      color: "success",
      confirm: { kind: "confirm", title: "Xác nhận trả phòng và chuyển phòng sang chờ dọn?", confirm_label: "Trả phòng" },
    },
  ],
  headerActions: [
    {
      type: "custom",
      name: "nhan-phong",
      label: "Nhận phòng",
      icon: "key",
      color: "info",
      confirm: { kind: "confirm", title: "Xác nhận làm thủ tục nhận phòng?", confirm_label: "Nhận phòng" },
    },
    {
      type: "custom",
      name: "tra-phong",
      label: "Trả phòng",
      icon: "check",
      color: "success",
      confirm: { kind: "confirm", title: "Xác nhận trả phòng và chuyển phòng sang chờ dọn?", confirm_label: "Trả phòng" },
    },
  ],
  actions: {
    "nhan-phong": ({ record, updateRecord }) => {
      if (record) {
        updateRecord("dat-phong", record._key, { status: "dang_o" });
        if (record.room_id) updateRecord("phong", String(record.room_id), { occupancy_status: "co_khach" });
      }
      return { notification: { status: "success", title: "Đã hoàn tất thủ tục nhận phòng" } };
    },
    "gia-han-luu-tru": ({ record, data, updateRecord }) => {
      if (record) {
        const added = Math.max(1, Number(data.extra_nights ?? 1));
        const nextOut = addDays(String(record.check_out_date), added);
        const nextNights = Number(record.nights ?? 1) + added;
        const nextTotal = nextNights * Number(record.nightly_rate ?? 0) + Number(record.extra_service_total ?? 0);
        updateRecord("dat-phong", record._key, {
          check_out_date: nextOut,
          nights: nextNights,
          total_amount: nextTotal,
        });
      }
      return { notification: { status: "success", title: "Đã gia hạn thời gian lưu trú và cập nhật tổng tiền" } };
    },
    "tra-phong": ({ record, db, updateRecord, createRecord }) => {
      if (record) {
        updateRecord("dat-phong", record._key, { status: "da_tra_phong" });
        if (record.room_id) {
          updateRecord("phong", String(record.room_id), {
            occupancy_status: "trong",
            housekeeping_status: "cho_don",
          });
          createRecord("don-phong", {
            code: `HK-${9100 + db.records("don-phong").length}`,
            room_id: String(record.room_id),
            building: String(record.building ?? "toa-bien"),
            task_type: "don_tra_phong",
            staff_name: "Nguyễn Thị Hoa",
            priority: "gap",
            scheduled_at: `${db.anchorDate}T12:15:00+07:00`,
            status: "cho_don",
            checklist: [],
            notes: `Tự động tạo khi khách trả phòng từ mã đặt ${String(record.code)}.`,
          });
        }
      }
      return { notification: { status: "success", title: "Đã trả phòng và gửi lệnh dọn phòng cho bộ phận buồng phòng" } };
    },
    "huy-dat-phong": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("dat-phong", record._key, { status: "da_huy", special_notes: reason ?? "Khách huỷ lịch trình." });
        if (record.room_id) updateRecord("phong", String(record.room_id), { occupancy_status: "trong" });
      }
      return { notification: { status: "warning", title: "Đã huỷ phiếu đặt phòng và mở lại phòng trống" } };
    },
  },
  form: {
    columns: 2,
    sections: [],
    tabs: [
      {
        id: "thong-tin-luu-tru",
        label: "Thông tin lưu trú",
        icon: "key",
        sections: [
          {
            title: "Khách hàng và phòng xếp",
            columns: 2,
            fields: [
              { type: "text", name: "code", label: "Mã đặt phòng", required: true, mono: true, default: "DP-6200" },
              { type: "select", name: "guest_id", label: "Khách lưu trú", required: true, searchable: true },
              { type: "select", name: "room_type", label: "Hạng phòng", required: true, default: "cao_cap", options: ROOM_TYPE_CHOICES, keep_on_create_another: true },
              { type: "select", name: "room_id", label: "Số phòng xếp", required: true, searchable: true, options_from_server: true, depends_on: ["room_type"] },
              { type: "date", name: "check_in_date", label: "Ngày nhận phòng", required: true, lunar: true },
              { type: "date", name: "check_out_date", label: "Ngày trả phòng", required: true },
              { type: "number", name: "adults", label: "Số người lớn", required: true, min: 1, max: 6, default: 2, suffix: "người" },
              { type: "select", name: "source", label: "Kênh đặt phòng", required: true, default: "truc_tiep", options: BOOKING_SOURCE_CHOICES },
            ],
          },
        ],
      },
      {
        id: "gia-phong-dat-coc",
        label: "Giá phòng và đặt cọc",
        icon: "coins",
        sections: [
          {
            title: "Biểu giá và ghi chú đón khách",
            columns: 2,
            fields: [
              { type: "money", name: "nightly_rate", label: "Giá phòng mỗi đêm", required: true, currency: "VND", min: 300_000, default: 1_850_000, in_words: true },
              { type: "money", name: "deposit_paid", label: "Tiền đặt cọc đã thu", currency: "VND", min: 0, default: 500_000 },
              { type: "select", name: "status", label: "Trạng thái lưu trú", required: true, default: "da_dat", options: BOOKING_STATUS_CHOICES },
              { type: "textarea", name: "special_notes", label: "Yêu cầu đặc biệt của khách", span: "full", rows: 3 },
            ],
          },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ đặt phòng",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã đặt phòng", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: BOOKING_STATUS_BADGES },
          { type: "text", name: "guest.name", label: "Khách lưu trú" },
          { type: "text", name: "room.name", label: "Phòng xếp" },
          { type: "badge", name: "room_type", label: "Hạng phòng", options: ROOM_TYPE_BADGES },
          { type: "number", name: "adults", label: "Số khách", suffix: "người" },
          { type: "date", name: "check_in_date", label: "Ngày nhận phòng", format: "date", lunar: true },
          { type: "date", name: "check_out_date", label: "Ngày trả phòng", format: "date" },
          { type: "text", name: "special_notes", label: "Yêu cầu đặc biệt", span: "full" },
        ],
      },
      {
        title: "Tổng hợp chi phí lưu trú",
        aside: true,
        entries: [
          { type: "number", name: "nights", label: "Số đêm lưu trú", suffix: "đêm" },
          { type: "money", name: "nightly_rate", label: "Đơn giá mỗi đêm", currency: "VND" },
          { type: "money", name: "extra_service_total", label: "Dịch vụ thêm", currency: "VND" },
          { type: "money", name: "total_amount", label: "Tổng cộng hoá đơn", currency: "VND", in_words: true },
          { type: "money", name: "deposit_paid", label: "Đã đặt cọc", currency: "VND" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "booking_id",
      schema: {
        name: "dich-vu-da-dung",
        kind: "has_many",
        title: "Dịch vụ thêm phát sinh trong kỳ lưu trú",
        icon: "layers",
        resource: { slug: "dich-vu-them", label: "Dịch vụ thêm", singular_label: "dịch vụ thêm" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã phiếu", mono: true },
            { type: "text", name: "service_name", label: "Tên dịch vụ" },
            { type: "number", name: "quantity", label: "Số lượng" },
            { type: "money", name: "total_amount", label: "Thành tiền", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: EXTRA_SERVICE_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
