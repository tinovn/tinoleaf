// Primary resource `hoi-vien` (Hội viên) for `phong-tap`.
// Automatically computes end_date from start_date + plan.duration_days and creates renewal receipts on extension.
import { addDays, diffDays, maskDemoPhone } from "../../data";
import type { DemoResourceSpec } from "../types";
import {
  GOAL_CHOICES,
  MEMBER_STATUS_BADGES,
  MEMBER_STATUS_CHOICES,
  PLAN_CATEGORY_CHOICES,
  RECEIPT_STATUS_BADGES,
  RECEIPT_TYPE_BADGES,
} from "./shared";

export const hoiVienResource: DemoResourceSpec = {
  slug: "hoi-vien",
  label: "Hội viên",
  singularLabel: "hội viên",
  icon: "users",
  titleField: "display_title",
  subtitleField: "code",
  conflictCheck: true,
  createAnother: true,
  belongsTo: {
    "plan.name": { resource: "goi-tap", foreignKey: "plan_id", titleField: "name" },
    "trainer.name": { resource: "huan-luyen-vien", foreignKey: "trainer_id", titleField: "full_name" },
    plan_id: { resource: "goi-tap", titleField: "name" },
    trainer_id: { resource: "huan-luyen-vien", titleField: "full_name" },
  },
  maskColumn: {
    phone: maskDemoPhone,
  },
  rowMedia: (record) => ({
    avatar: typeof record.avatar === "string" && record.avatar.startsWith("/") ? record.avatar : "/demo/media/avatar-1.svg",
  }),
  beforeSave: (data, { current, db }) => {
    const planId = String(data.plan_id ?? current?.plan_id ?? "1");
    const plan = db.find("goi-tap", planId);
    const durationDays = Number(plan?.duration_days ?? 90);
    const startDate = String(data.start_date ?? current?.start_date ?? db.anchorDate);
    const endDate = addDays(startDate, durationDays);
    const remainingDays = diffDays(db.anchorDate, endDate);
    const requestedStatus = String(data.status ?? current?.status ?? "");
    let status: string;
    if (requestedStatus === "tam_bao_luu") status = "tam_bao_luu";
    else if (remainingDays < 0) status = "da_het_han";
    else if (remainingDays <= 14) status = "sap_het_han";
    else status = "dang_hoat_dong";

    const code = String(data.code ?? current?.code ?? "HV");
    const fullName = String(data.full_name ?? current?.full_name ?? "");
    return {
      ...data,
      display_title: fullName ? `${code} · ${fullName}` : code,
      plan_category: String(plan?.category ?? current?.plan_category ?? "tu_tap"),
      start_date: startDate,
      end_date: endDate,
      remaining_days: remainingDays,
      status,
    };
  },
  canRecord: (record) => {
    const st = String(record.status ?? "");
    return {
      update: true,
      delete: st !== "dang_hoat_dong",
      view: true,
      actions: {
        "gia-han-goi": true,
        "bao-luu-the": st === "dang_hoat_dong" || st === "sap_het_han",
        "mo-lai-the": st === "tam_bao_luu",
      },
    };
  },
  tabFilter: {
    "dang-hoat-dong": (r) => r.status === "dang_hoat_dong",
    "sap-het-han": (r) => r.status === "sap_het_han",
    "tam-bao-luu": (r) => r.status === "tam_bao_luu",
    "da-het-han": (r) => r.status === "da_het_han",
  },
  listKpis: {
    spec: {
      items: [
        { id: "pt-kpi-active", label: "Hội viên đang hoạt động", format: "number", icon: "users", color: "success", filter_tab: "dang-hoat-dong" },
        { id: "pt-kpi-expiring", label: "Sắp hết hạn (14 ngày)", format: "number", icon: "clock", color: "warning", filter_tab: "sap-het-han" },
        { id: "pt-kpi-paused", label: "Đang tạm bảo lưu", format: "number", icon: "hourglass", color: "info", filter_tab: "tam-bao-luu" },
        { id: "pt-kpi-retention", label: "Tỉ lệ thẻ còn hiệu lực", format: "percent", icon: "check", color: "success" },
      ],
      charts_label: "Xem biểu đồ trạng thái hội viên",
    },
    charts: [
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "pt-list-chart-status",
          title: "Phân bổ hội viên theo trạng thái thẻ",
          variant: "donut",
          format: "number",
        },
        compute: ({ db }) => {
          const all = db.records("hoi-vien");
          return {
            labels: MEMBER_STATUS_BADGES.map((b) => b.label),
            series: [{ name: "Hội viên", values: MEMBER_STATUS_BADGES.map((b) => all.filter((r) => r.status === b.value).length) }],
          };
        },
      },
    ],
    compute: (db) => {
      const all = db.records("hoi-vien");
      const active = all.filter((r) => r.status === "dang_hoat_dong").length;
      const expiring = all.filter((r) => r.status === "sap_het_han").length;
      const paused = all.filter((r) => r.status === "tam_bao_luu").length;
      const retention = all.length > 0 ? Number((((active + expiring) / all.length) * 100).toFixed(1)) : 0;
      return [
        { id: "pt-kpi-active", value: active, note: "Nhấp để lọc thẻ hoạt động" },
        { id: "pt-kpi-expiring", value: expiring, note: "Nhấp để lọc nhóm sắp hết hạn" },
        { id: "pt-kpi-paused", value: paused, note: "Nhấp để lọc thẻ tạm bảo lưu" },
        { id: "pt-kpi-retention", value: retention, note: "Tính trên tổng hội viên hiện hữu" },
      ];
    },
  },
  quickViewInfolist: {
    columns: 1,
    sections: [
      {
        title: "Tóm tắt thẻ hội viên",
        columns: 1,
        entries: [
          { type: "text", name: "code", label: "Mã hội viên", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái thẻ", options: MEMBER_STATUS_BADGES },
          { type: "text", name: "full_name", label: "Họ và tên" },
          { type: "text", name: "phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "plan.name", label: "Gói tập hiện tại" },
          { type: "text", name: "trainer.name", label: "Huấn luyện viên" },
          { type: "date", name: "end_date", label: "Ngày hết hạn", format: "date", lunar: true },
          { type: "number", name: "remaining_days", label: "Số ngày còn lại", suffix: "ngày" },
          { type: "number", name: "checkin_count_month", label: "Buổi tập trong tháng", suffix: "buổi" },
        ],
      },
    ],
  },
  table: {
    quick_view: true,
    soft_deletes: true,
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    customizable: {
      locked_columns: ["code", "full_name"],
      default_density: "default",
    },
    csv_export: { filename: "danh-sach-hoi-vien.csv", max_rows: 5000, can_export_unmasked: true },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "dang-hoat-dong", label: "Đang hoạt động", icon: "check", badge: true, badge_color: "success" },
      { slug: "sap-het-han", label: "Sắp hết hạn", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "tam-bao-luu", label: "Tạm bảo lưu", icon: "hourglass", badge: true, badge_color: "info" },
      { slug: "da-het-han", label: "Đã hết hạn", icon: "warning", badge: true, badge_color: "danger" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "image", name: "avatar", label: "Ảnh", rounded: "full" },
      { type: "text", name: "code", label: "Mã thẻ", mono: true, copyable: true, searchable: true, sortable: true },
      { type: "text", name: "full_name", label: "Họ và tên", description: "plan.name", searchable: true, sortable: true },
      { type: "text", name: "phone", label: "Điện thoại", masked: true, searchable: true },
      { type: "date", name: "end_date", label: "Hết hạn", format: "date", lunar: true, sortable: true },
      { type: "number", name: "checkin_count_month", label: "Buổi tập", suffix: "buổi", sortable: true, summaries: ["sum", "avg"], hide_below: "md" },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: MEMBER_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái thẻ", display: "chips", options: MEMBER_STATUS_CHOICES },
      { type: "select", name: "plan_category", label: "Nhóm gói tập", options: PLAN_CATEGORY_CHOICES },
      { type: "select", name: "trainer_id", label: "Huấn luyện viên", searchable: true },
      { type: "date_range", name: "end_date", label: "Ngày hết hạn", presets: true },
    ],
    advanced_filters: [
      { name: "code", label: "Mã hội viên", kind: "text" },
      { name: "full_name", label: "Họ và tên", kind: "text" },
      { name: "checkin_count_month", label: "Số buổi tập tháng", kind: "number" },
      { name: "end_date", label: "Ngày hết hạn", kind: "date" },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "gia-han-goi",
        label: "Gia hạn gói tập",
        icon: "bolt",
        color: "success",
        fields: [
          {
            type: "number",
            name: "extend_days",
            label: "Số ngày gia hạn thêm",
            required: true,
            min: 30,
            max: 365,
            default: 90,
            suffix: "ngày",
          },
          {
            type: "money",
            name: "renewal_fee",
            label: "Số tiền thu gia hạn",
            required: true,
            currency: "VND",
            min: 300_000,
            default: 1_850_000,
          },
        ],
      },
      {
        type: "custom",
        name: "bao-luu-the",
        label: "Tạm bảo lưu thẻ",
        icon: "hourglass",
        color: "warning",
        confirm: {
          kind: "reason",
          title: "Xác nhận tạm bảo lưu thẻ cho hội viên này?",
          description: "Ghi rõ lý do bảo lưu và ngày dự kiến quay lại tập luyện.",
          confirm_label: "Lưu bảo lưu",
          min_reason: 8,
        },
      },
      {
        type: "custom",
        name: "mo-lai-the",
        label: "Kích hoạt lại thẻ",
        icon: "check",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Mở lại quyền sử dụng phòng tập cho hội viên này?",
          confirm_label: "Kích hoạt lại",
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
      name: "gia-han-goi",
      label: "Gia hạn gói tập",
      icon: "bolt",
      color: "success",
      fields: [
        { type: "number", name: "extend_days", label: "Số ngày gia hạn thêm", required: true, min: 30, max: 365, default: 90, suffix: "ngày" },
        { type: "money", name: "renewal_fee", label: "Số tiền thu gia hạn", required: true, currency: "VND", min: 300_000, default: 1_850_000 },
      ],
    },
  ],
  actions: {
    "gia-han-goi": ({ record, data, db, updateRecord, createRecord }) => {
      if (record) {
        const extendDays = Math.max(30, Number(data.extend_days ?? 90));
        const fee = Math.max(0, Number(data.renewal_fee ?? 1_850_000));
        const currentEnd = String(record.end_date ?? db.anchorDate);
        const baseDate = currentEnd > db.anchorDate ? currentEnd : db.anchorDate;
        const nextEnd = addDays(baseDate, extendDays);
        const nextRem = diffDays(db.anchorDate, nextEnd);
        updateRecord("hoi-vien", record._key, {
          end_date: nextEnd,
          remaining_days: nextRem,
          status: nextRem <= 14 ? "sap_het_han" : "dang_hoat_dong",
        });
        createRecord("phieu-thu", {
          code: `PT-${7200 + db.records("phieu-thu").length}`,
          member_id: record._key,
          plan_id: String(record.plan_id ?? "1"),
          club: String(record.club ?? "clb-q1"),
          issued_at: `${db.anchorDate}T10:00:00+07:00`,
          receipt_type: "gia_han",
          payment_method: "chuyen_khoan",
          items: [{ item_id: "gia-han-1", item_name: `Gia hạn thẻ hội viên (${extendDays} ngày)`, quantity: 1, unit_price: fee }],
          subtotal: fee,
          discount_amount: 0,
          total_amount: fee,
          status: "da_thu",
          notes: "Tự động lập từ thao tác gia hạn gói tập.",
        });
      }
      return { notification: { status: "success", title: "Đã gia hạn thẻ hội viên và lập phiếu thu tương ứng" } };
    },
    "bao-luu-the": ({ record, reason, updateRecord }) => {
      if (record) updateRecord("hoi-vien", record._key, { status: "tam_bao_luu", notes: reason ?? "Bảo lưu theo yêu cầu hội viên." });
      return { notification: { status: "warning", title: "Đã chuyển thẻ hội viên sang tạm bảo lưu" } };
    },
    "mo-lai-the": ({ record, db, updateRecord }) => {
      if (record) {
        const rem = diffDays(db.anchorDate, String(record.end_date ?? db.anchorDate));
        updateRecord("hoi-vien", record._key, {
          remaining_days: rem,
          status: rem < 0 ? "da_het_han" : rem <= 14 ? "sap_het_han" : "dang_hoat_dong",
        });
      }
      return { notification: { status: "success", title: "Đã kích hoạt lại thẻ hội viên" } };
    },
  },
  form: {
    columns: 2,
    sections: [
      {
        title: "Hồ sơ hội viên",
        columns: 2,
        fields: [
          { type: "text", name: "code", label: "Mã hội viên", required: true, mono: true, default: "HV-5200" },
          { type: "text", name: "full_name", label: "Họ và tên", required: true, max_length: 120 },
          {
            type: "radio",
            name: "gender",
            label: "Giới tính",
            required: true,
            default: "female",
            options: [
              { value: "female", label: "Nữ" },
              { value: "male", label: "Nam" },
            ],
          },
          { type: "date", name: "birth_date", label: "Ngày sinh", required: true, lunar: true },
          { type: "text", name: "phone", label: "Số điện thoại", required: true, input: "tel", vn_format: "phone", placeholder: "0900 000 123" },
          { type: "text", name: "email", label: "Thư điện tử", required: true, input: "email", placeholder: "hoi.vien@example.com" },
          { type: "text", name: "address", label: "Địa chỉ liên hệ", span: "full", max_length: 200 },
        ],
      },
      {
        title: "Gói tập và mục tiêu",
        aside: true,
        fields: [
          { type: "select", name: "plan_id", label: "Gói tập đăng ký", required: true, searchable: true, keep_on_create_another: true },
          { type: "select", name: "trainer_id", label: "Huấn luyện viên đồng hành", searchable: true },
          { type: "date", name: "start_date", label: "Ngày bắt đầu gói", required: true },
          { type: "select", name: "goal", label: "Mục tiêu luyện tập", required: true, default: "tang_co", options: GOAL_CHOICES },
          {
            type: "tags",
            name: "tags",
            label: "Nhãn chăm sóc",
            suggestions: ["Tập khung giờ sáng", "Quan tâm gói kèm riêng", "Ưu tiên lớp nhóm", "Hội viên lâu năm"],
            max_items: 5,
          },
          { type: "textarea", name: "notes", label: "Ghi chú sức khoẻ và tư vấn", rows: 3 },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin hội viên",
        columns: 2,
        entries: [
          { type: "image", name: "avatar", label: "Ảnh thẻ hội viên" },
          { type: "text", name: "code", label: "Mã hội viên", mono: true, copyable: true },
          { type: "text", name: "full_name", label: "Họ và tên" },
          { type: "badge", name: "status", label: "Trạng thái thẻ", options: MEMBER_STATUS_BADGES },
          { type: "text", name: "phone", label: "Số điện thoại", copyable: true },
          { type: "text", name: "email", label: "Thư điện tử", copyable: true },
          { type: "date", name: "birth_date", label: "Ngày sinh", format: "date", lunar: true },
          { type: "text", name: "address", label: "Địa chỉ", span: "full" },
        ],
      },
      {
        title: "Thời hạn gói tập",
        aside: true,
        entries: [
          { type: "text", name: "plan.name", label: "Gói tập hiện tại" },
          { type: "text", name: "trainer.name", label: "Huấn luyện viên" },
          { type: "date", name: "start_date", label: "Ngày bắt đầu", format: "date" },
          { type: "date", name: "end_date", label: "Ngày hết hạn", format: "date", lunar: true },
          { type: "number", name: "remaining_days", label: "Số ngày còn lại", suffix: "ngày" },
          { type: "number", name: "checkin_count_month", label: "Số buổi tập tháng này", suffix: "buổi" },
          { type: "text", name: "notes", label: "Ghi chú" },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "member_id",
      schema: {
        name: "lich-su-phieu-thu",
        kind: "has_many",
        title: "Lịch sử phiếu thu của hội viên",
        icon: "coins",
        resource: { slug: "phieu-thu", label: "Phiếu thu", singular_label: "phiếu thu" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã phiếu", mono: true },
            { type: "date", name: "issued_at", label: "Ngày lập", format: "datetime" },
            { type: "badge", name: "receipt_type", label: "Loại phiếu", options: RECEIPT_TYPE_BADGES },
            { type: "money", name: "total_amount", label: "Số tiền thu", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: RECEIPT_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
