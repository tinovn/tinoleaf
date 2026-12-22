// Primary resource `dat-ban` (Đặt bàn) for `nha-hang`.
import { maskDemoPhone, toHoChiMinhDate } from "../../data";
import type { DemoResourceSpec } from "../types";
import {
  BILL_STATUS_BADGES,
  OCCASION_CHOICES,
  RESERVATION_STATUS_BADGES,
  RESERVATION_STATUS_CHOICES,
  SHIFT_CHOICES,
  ZONE_CHOICES,
} from "./shared";

export const datBanResource: DemoResourceSpec = {
  slug: "dat-ban",
  label: "Đặt bàn",
  singularLabel: "lượt đặt bàn",
  icon: "calendar",
  titleField: "display_title",
  subtitleField: "code",
  conflictCheck: true,
  createAnother: true,
  beforeSave: (data, { current }) => {
    const code = String(data.code ?? current?.code ?? "DB");
    const name = String(data.guest_name ?? current?.guest_name ?? "");
    return {
      ...data,
      display_title: name ? `${code} · ${name}` : code,
    };
  },
  belongsTo: {
    "table.name": { resource: "ban", foreignKey: "table_id", titleField: "name" },
    table_id: { resource: "ban", titleField: "name" },
  },
  maskColumn: {
    guest_phone: maskDemoPhone,
  },
  dependentOptions: {
    table_id: (req, db) => {
      const zone = typeof req.form.zone === "string" ? req.form.zone : "";
      return db
        .records("ban")
        .filter((t) => Boolean(t.active) && (!zone || t.zone === zone))
        .map((t) => ({
          value: t._key,
          label: `${String(t.name ?? t._key)} (${String(t.seats ?? 4)} ghế)`,
        }));
    },
  },
  canRecord: (record) => {
    const st = String(record.status ?? "");
    const done = st === "hoan_tat" || st === "khong_den" || st === "da_huy";
    return {
      update: true,
      delete: st !== "da_nhan_ban",
      view: true,
      actions: {
        "giu-ban": st === "cho_xac_nhan",
        "xep-khach-vao-ban": st === "cho_xac_nhan" || st === "da_giu_ban",
        "hoan-tat-bua": st === "da_nhan_ban",
        "danh-dau-khong-den": !done,
      },
    };
  },
  tabFilter: {
    "hom-nay": (r, db) => toHoChiMinhDate(r.reserved_at) === db.anchorDate,
    "cho-xac-nhan": (r) => r.status === "cho_xac_nhan",
    "dang-dung-bua": (r) => r.status === "da_nhan_ban",
    "nhom-dong": (r) => Number(r.party_size ?? 0) >= 6,
  },
  listKpis: {
    spec: {
      items: [
        { id: "nh-kpi-today", label: "Bàn đặt hôm nay", format: "number", icon: "calendar", color: "info", filter_tab: "hom-nay" },
        { id: "nh-kpi-guests", label: "Khách dự kiến hôm nay", format: "number", icon: "users", color: "success" },
        { id: "nh-kpi-dining", label: "Bàn đang dùng bữa", format: "number", icon: "crown", color: "info", filter_tab: "dang-dung-bua" },
        { id: "nh-kpi-deposit", label: "Tiền đặt cọc đang giữ", format: "money", currency: "VND", icon: "coins", color: "warning" },
      ],
      charts_label: "Xem biểu đồ trạng thái đặt bàn",
    },
    charts: [
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "nh-list-chart-status",
          title: "Phân bổ lượt đặt bàn theo trạng thái",
          variant: "donut",
          format: "number",
        },
        compute: ({ db }) => {
          const all = db.records("dat-ban");
          return {
            labels: RESERVATION_STATUS_BADGES.map((b) => b.label),
            series: [{ name: "Lượt đặt", values: RESERVATION_STATUS_BADGES.map((b) => all.filter((r) => r.status === b.value).length) }],
          };
        },
      },
    ],
    compute: (db) => {
      const all = db.records("dat-ban");
      const todayRows = all.filter((r) => toHoChiMinhDate(r.reserved_at) === db.anchorDate);
      const todayGuests = todayRows.reduce((s, r) => s + Number(r.party_size ?? 0), 0);
      const diningCount = all.filter((r) => r.status === "da_nhan_ban").length;
      const heldDeposits = all
        .filter((r) => r.status === "cho_xac_nhan" || r.status === "da_giu_ban" || r.status === "da_nhan_ban")
        .reduce((s, r) => s + Number(r.deposit_amount ?? 0), 0);
      return [
        { id: "nh-kpi-today", value: todayRows.length, note: "Nhấp để xem lịch hôm nay" },
        { id: "nh-kpi-guests", value: todayGuests, note: "Tổng khách ca trưa và ca tối" },
        { id: "nh-kpi-dining", value: diningCount, note: "Nhấp để lọc bàn đang phục vụ" },
        { id: "nh-kpi-deposit", value: heldDeposits, note: "Cọc bàn tiệc và phòng riêng" },
      ];
    },
  },
  quickViewInfolist: {
    columns: 1,
    sections: [
      {
        title: "Tóm tắt lượt đặt bàn",
        columns: 1,
        entries: [
          { type: "text", name: "code", label: "Mã đặt bàn", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: RESERVATION_STATUS_BADGES },
          { type: "text", name: "guest_name", label: "Khách đặt bàn" },
          { type: "text", name: "guest_phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "table.name", label: "Bàn bố trí" },
          { type: "date", name: "reserved_at", label: "Giờ nhận bàn", format: "datetime", lunar: true },
          { type: "number", name: "party_size", label: "Số lượng khách", suffix: "khách" },
          { type: "money", name: "deposit_amount", label: "Tiền đặt cọc", currency: "VND" },
          { type: "text", name: "special_request", label: "Yêu cầu phục vụ" },
        ],
      },
    ],
  },
  table: {
    quick_view: true,
    soft_deletes: true,
    per_page: 25,
    default_sort: { column: "reserved_at", direction: "desc" },
    customizable: {
      locked_columns: ["code", "guest_name"],
      default_density: "default",
    },
    csv_export: { filename: "danh-sach-dat-ban.csv", max_rows: 3000, can_export_unmasked: true },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "hom-nay", label: "Hôm nay", icon: "calendar", badge: true, badge_color: "info" },
      { slug: "cho-xac-nhan", label: "Chờ xác nhận", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "dang-dung-bua", label: "Đang dùng bữa", icon: "crown", badge: true, badge_color: "success" },
      { slug: "nhom-dong", label: "Tiệc nhóm từ 6 khách", icon: "users", badge: true, badge_color: "neutral" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã đặt bàn", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "guest_name", label: "Khách đặt bàn", description: "special_request", limit: 28, searchable: true, sortable: true },
      { type: "text", name: "guest_phone", label: "Điện thoại", masked: true, searchable: true },
      { type: "text", name: "table.name", label: "Bàn bố trí", searchable: true, sortable: true, hide_below: "md" },
      { type: "date", name: "reserved_at", label: "Giờ nhận bàn", format: "datetime", lunar: true, sortable: true },
      { type: "number", name: "party_size", label: "Số khách", suffix: "khách", sortable: true, summaries: ["sum", "avg"] },
      {
        type: "badge",
        name: "status",
        label: "Trạng thái",
        sortable: true,
        options: RESERVATION_STATUS_BADGES,
        editable: {
          kind: "select",
          required: true,
          options: [RESERVATION_STATUS_CHOICES[0]!, ...RESERVATION_STATUS_CHOICES.slice(1)],
        },
      },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: RESERVATION_STATUS_CHOICES },
      { type: "select", name: "zone", label: "Khu vực", options: ZONE_CHOICES },
      { type: "select", name: "shift", label: "Ca phục vụ", options: SHIFT_CHOICES },
      { type: "date_range", name: "reserved_at", label: "Ngày đặt bàn", presets: true },
    ],
    advanced_filters: [
      { name: "code", label: "Mã đặt bàn", kind: "text" },
      { name: "guest_name", label: "Khách đặt bàn", kind: "text" },
      { name: "party_size", label: "Số khách", kind: "number" },
      { name: "deposit_amount", label: "Tiền cọc", kind: "money", currency: "VND" },
      { name: "reserved_at", label: "Ngày đặt bàn", kind: "date" },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "giu-ban",
        label: "Xác nhận giữ bàn",
        icon: "check",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Xác nhận đã liên hệ khách và giữ bàn theo giờ hẹn?",
          confirm_label: "Giữ bàn ngay",
        },
      },
      {
        type: "custom",
        name: "xep-khach-vao-ban",
        label: "Nhận bàn vào dùng bữa",
        icon: "crown",
        color: "success",
        fields: [
          { type: "number", name: "party_size", label: "Số khách thực tế đến", required: true, min: 1, max: 30, default: 4, suffix: "khách" },
        ],
      },
      {
        type: "custom",
        name: "hoan-tat-bua",
        label: "Hoàn tất bữa ăn",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Đánh dấu khách đã dùng bữa xong và chuyển bàn sang trạng thái cần dọn?",
          confirm_label: "Hoàn tất",
        },
      },
      {
        type: "custom",
        name: "danh-dau-khong-den",
        label: "Đánh dấu không đến",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Xác nhận khách không đến nhận bàn?",
          confirm_label: "Lưu ghi nhận",
          min_reason: 8,
        },
      },
      { type: "delete" },
      { type: "restore" },
      { type: "force_delete" },
    ],
    bulk_actions: [{ type: "bulk_delete" }, { type: "bulk_restore" }, { type: "bulk_force_delete" }],
  },
  headerActions: [
    {
      type: "custom",
      name: "giu-ban",
      label: "Xác nhận giữ bàn",
      icon: "check",
      color: "info",
      confirm: { kind: "confirm", title: "Xác nhận giữ bàn cho khách?", confirm_label: "Giữ bàn ngay" },
    },
    {
      type: "custom",
      name: "hoan-tat-bua",
      label: "Hoàn tất bữa ăn",
      icon: "check",
      color: "success",
      confirm: { kind: "confirm", title: "Hoàn tất bữa ăn và báo dọn bàn?", confirm_label: "Hoàn tất" },
    },
  ],
  actions: {
    "giu-ban": ({ record, updateRecord }) => {
      if (record) {
        updateRecord("dat-ban", record._key, { status: "da_giu_ban" });
        if (record.table_id) updateRecord("ban", String(record.table_id), { status: "da_dat" });
      }
      return { notification: { status: "success", title: "Đã xác nhận giữ bàn cho khách" } };
    },
    "xep-khach-vao-ban": ({ record, data, updateRecord }) => {
      if (record) {
        const size = Number(data.party_size ?? record.party_size ?? 4);
        updateRecord("dat-ban", record._key, { status: "da_nhan_ban", party_size: size });
        if (record.table_id) updateRecord("ban", String(record.table_id), { status: "dang_phuc_vu" });
      }
      return { notification: { status: "success", title: "Đã xếp khách vào bàn phục vụ" } };
    },
    "hoan-tat-bua": ({ record, updateRecord }) => {
      if (record) {
        updateRecord("dat-ban", record._key, { status: "hoan_tat" });
        if (record.table_id) updateRecord("ban", String(record.table_id), { status: "can_don" });
      }
      return { notification: { status: "success", title: "Đã hoàn tất bữa ăn và báo nhân viên dọn bàn" } };
    },
    "danh-dau-khong-den": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("dat-ban", record._key, { status: "khong_den", special_request: reason ?? "Khách không đến sau thời gian giữ bàn." });
        if (record.table_id) updateRecord("ban", String(record.table_id), { status: "trong" });
      }
      return { notification: { status: "warning", title: "Đã giải phóng bàn do khách không đến" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Thông tin khách và bàn đặt",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã đặt bàn", required: true, mono: true, default: "DB-5200" },
          { type: "text", name: "guest_name", label: "Họ tên khách đặt", required: true, max_length: 120 },
          { type: "text", name: "guest_phone", label: "Số điện thoại", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 123" },
          { type: "text", name: "guest_email", label: "Thư điện tử", input: "email", placeholder: "khach.hang@example.com" },
          { type: "select", name: "zone", label: "Khu vực mong muốn", required: true, default: "tang-tret", options: ZONE_CHOICES, keep_on_create_another: true },
          { type: "select", name: "table_id", label: "Bàn bố trí", required: true, searchable: true, options_from_server: true, depends_on: ["zone"] },
          {
            type: "radio",
            name: "shift",
            label: "Ca phục vụ",
            required: true,
            default: "toi",
            buttons: true,
            span: "full",
            options: [
              { value: "trua", label: "Ca trưa (10:30 - 14:30)", icon: "sun", color: "warning" },
              { value: "toi", label: "Ca tối (17:00 - 22:00)", icon: "moon", color: "info" },
            ],
          },
          { type: "datetime", name: "reserved_at", label: "Thời điểm nhận bàn", required: true, lunar: true },
          { type: "number", name: "party_size", label: "Số lượng khách", required: true, min: 1, max: 30, default: 4, suffix: "khách" },
        ],
      },
      {
        title: "Đặt cọc và yêu cầu riêng",
        aside: true,
        fields: [
          { type: "select", name: "occasion", label: "Dịp dùng bữa", required: true, default: "thuong", options: OCCASION_CHOICES },
          { type: "money", name: "deposit_amount", label: "Tiền đặt cọc", currency: "VND", min: 0, default: 0, in_words: true },
          { type: "select", name: "status", label: "Trạng thái", required: true, default: "cho_xac_nhan", options: RESERVATION_STATUS_CHOICES },
          {
            type: "textarea",
            name: "decoration_note",
            label: "Yêu cầu trang trí tiệc",
            rows: 2,
            visible_when: { field: "occasion", op: "eq", value: "sinh_nhat" },
          },
          { type: "textarea", name: "special_request", label: "Lưu ý phục vụ và dị ứng món", rows: 3, max_length: 260 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Chi tiết lượt đặt bàn",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã đặt bàn", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: RESERVATION_STATUS_BADGES },
          { type: "text", name: "guest_name", label: "Tên khách đặt" },
          { type: "text", name: "guest_phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "table.name", label: "Bàn bố trí" },
          { type: "date", name: "reserved_at", label: "Giờ nhận bàn", format: "datetime", lunar: true },
          { type: "number", name: "party_size", label: "Số khách", suffix: "khách" },
          { type: "text", name: "special_request", label: "Yêu cầu phục vụ", span: "full" },
        ],
      },
      {
        title: "Đặt cọc và dịp dùng bữa",
        aside: true,
        entries: [
          { type: "money", name: "deposit_amount", label: "Tiền đặt cọc", currency: "VND", in_words: true },
          {
            type: "badge",
            name: "shift",
            label: "Ca phục vụ",
            options: [
              { value: "trua", label: "Ca trưa (10:30 - 14:30)", color: "warning" },
              { value: "toi", label: "Ca tối (17:00 - 22:00)", color: "info" },
            ],
          },
          { type: "text", name: "guest_email", label: "Thư điện tử" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "reservation_id",
      schema: {
        name: "hoa-don-dat-ban",
        kind: "has_many",
        title: "Hoá đơn gắn với lượt đặt bàn",
        icon: "clipboard",
        resource: { slug: "hoa-don", label: "Hoá đơn", singular_label: "hoá đơn" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã hoá đơn", mono: true },
            { type: "text", name: "table.name", label: "Bàn phục vụ" },
            { type: "date", name: "opened_at", label: "Giờ mở bàn", format: "datetime" },
            { type: "money", name: "total_amount", label: "Tổng thanh toán", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: BILL_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
