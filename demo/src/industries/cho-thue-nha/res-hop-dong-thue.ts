// Resource declaration for `hop-dong-thue` (Hợp đồng thuê) inside `cho-thue-nha`.
import { addDays, diffDays } from "../../data";
import type { DemoResourceSpec } from "../types";
import {
  ELECTRICITY_UNIT_PRICE,
  INVOICE_STATUS_BADGES,
  LEASE_STATUS_BADGES,
  LEASE_STATUS_CHOICES,
  WATER_UNIT_PRICE,
} from "./constants";

export const hopDongThueResource: DemoResourceSpec = {
  slug: "hop-dong-thue",
  label: "Hợp đồng thuê",
  singularLabel: "hợp đồng thuê",
  icon: "doc",
  titleField: "display_title",
  subtitleField: "tenant.name",
  conflictCheck: true,
  createAnother: true,
  belongsTo: {
    "building.name": { resource: "toa-nha", foreignKey: "building_id", titleField: "name" },
    "apartment.name": { resource: "can-ho", foreignKey: "apartment_id", titleField: "name" },
    "tenant.name": { resource: "khach-thue", foreignKey: "tenant_id", titleField: "full_name" },
    building_id: { resource: "toa-nha", titleField: "name" },
    apartment_id: { resource: "can-ho", titleField: "name" },
    tenant_id: { resource: "khach-thue", titleField: "full_name" },
  },
  dependentOptions: {
    apartment_id: (req, db) => {
      const buildingId = typeof req.form.building_id === "string" ? req.form.building_id : "";
      return db
        .records("can-ho")
        .filter((a) => !buildingId || String(a.building_id) === buildingId)
        .map((a) => ({ value: a._key, label: `${String(a.name ?? a.code)} (${String(a.code ?? "")})` }));
    },
  },
  rowUrls: (record, basePath) => ({
    code: `${basePath}/hop-dong-thue/${encodeURIComponent(record._key)}`,
    contract_download: "/demo/media/tai-lieu-mau.txt",
  }),
  canRecord: (record) => {
    const status = String(record.status ?? "");
    const closed = status === "da_thanh_ly";
    return {
      update: !closed,
      delete: closed,
      view: true,
      actions: {
        "gia-han-hop-dong": !closed,
        "tao-hoa-don-thang": !closed,
        "thanh-ly-hop-dong": !closed,
      },
    };
  },
  tabFilter: {
    "dang-hieu-luc": (rec) => rec.status === "dang_hieu_luc" || rec.status === "da_gia_han",
    "sap-het-han": (rec, db) => {
      if (rec.status === "da_thanh_ly") return false;
      const left = diffDays(db.anchorDate, String(rec.end_date ?? ""));
      return rec.status === "sap_het_han" || (left >= 0 && left <= 30);
    },
    "da-thanh-ly": (rec) => rec.status === "da_thanh_ly",
  },
  validate: (input) => {
    const start = String(input.start_date ?? "");
    const end = String(input.end_date ?? "");
    if (start && end && end <= start) {
      return {
        end_date: ["Ngày kết thúc hợp đồng phải sau ngày bắt đầu thuê."],
      };
    }
    return undefined;
  },
  beforeSave: (data, { db }) => {
    const apt = db.find("can-ho", String(data.apartment_id ?? ""));
    const rent = Number(data.monthly_rent ?? apt?.monthly_rent ?? 8_000_000);
    const depositMonths = Math.max(1, Number(data.deposit_months ?? 1));
    const depositAmount = rent * depositMonths;
    return {
      ...data,
      display_title: `${String(data.code ?? "HDT")} · ${String(apt?.name ?? "Căn hộ")}`.trim(),
      building_id: String(data.building_id ?? apt?.building_id ?? "1"),
      zone: String(apt?.zone ?? data.zone ?? "khu-trung-tam"),
      monthly_rent: rent,
      deposit_months: depositMonths,
      deposit_amount: depositAmount,
    };
  },
  listKpis: {
    spec: {
      items: [
        { id: "ctn-kpi-active", label: "Hợp đồng đang hiệu lực", format: "number", icon: "doc", color: "info", filter_tab: "dang-hieu-luc" },
        { id: "ctn-kpi-expiring", label: "Sắp hết hạn trong 30 ngày", format: "number", icon: "clock", color: "warning", filter_tab: "sap-het-han" },
        { id: "ctn-kpi-rent", label: "Doanh thu tiền thuê hàng tháng", format: "money", currency: "VND", icon: "coins", color: "success" },
        { id: "ctn-kpi-deposit", label: "Tổng tiền đặt cọc đang giữ", format: "money", currency: "VND", icon: "shield", color: "info" },
      ],
    },
    compute: (db) => {
      const all = db.records("hop-dong-thue");
      const active = all.filter((r) => r.status !== "da_thanh_ly");
      const expiring = active.filter((r) => {
        const left = diffDays(db.anchorDate, String(r.end_date ?? ""));
        return r.status === "sap_het_han" || (left >= 0 && left <= 30);
      });
      const monthlyRent = active.reduce((s, r) => s + Number(r.monthly_rent ?? 0), 0);
      const totalDeposit = active.reduce((s, r) => s + Number(r.deposit_amount ?? 0), 0);
      return [
        { id: "ctn-kpi-active", value: active.length, note: "Hợp đồng đang có hiệu lực" },
        { id: "ctn-kpi-expiring", value: expiring.length, note: "Cần liên hệ gia hạn sớm" },
        { id: "ctn-kpi-rent", value: monthlyRent, note: "Tổng giá thuê theo hợp đồng" },
        { id: "ctn-kpi-deposit", value: totalDeposit, note: "Đang giữ theo kỳ hạn thuê" },
      ];
    },
  },
  table: {
    quick_view: true,
    soft_deletes: true,
    per_page: 25,
    default_sort: { column: "code", direction: "asc" },
    customizable: {
      locked_columns: ["code", "apartment.name"],
      default_density: "default",
    },
    csv_export: { filename: "hop-dong-thue-can-ho.csv", max_rows: 5000 },
    tabs: [
      { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
      { slug: "dang-hieu-luc", label: "Đang hiệu lực", icon: "check", badge: true, badge_color: "success" },
      { slug: "sap-het-han", label: "Sắp hết hạn", icon: "clock", badge: true, badge_color: "warning" },
      { slug: "da-thanh-ly", label: "Đã thanh lý", icon: "doc", badge: true, badge_color: "neutral" },
    ],
    default_tab: "tat-ca",
    columns: [
      { type: "text", name: "code", label: "Mã hợp đồng", mono: true, link: "page", copyable: true, searchable: true, sortable: true },
      { type: "text", name: "apartment.name", label: "Căn hộ", searchable: true, sortable: true },
      { type: "text", name: "building.name", label: "Toà nhà", searchable: true, sortable: true, hide_below: "md" },
      { type: "text", name: "tenant.name", label: "Khách thuê", searchable: true, sortable: true },
      { type: "date", name: "end_date", label: "Ngày hết hạn", format: "date", lunar: true, sortable: true },
      {
        type: "money",
        name: "monthly_rent",
        label: "Tiền thuê tháng",
        currency: "VND",
        sortable: true,
        summaries: ["sum", "avg"],
      },
      { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: LEASE_STATUS_BADGES },
    ],
    filters: [
      { type: "select", name: "status", label: "Trạng thái", display: "chips", options: LEASE_STATUS_CHOICES },
      { type: "select", name: "building_id", label: "Toà nhà", searchable: true },
      { type: "date_range", name: "end_date", label: "Ngày hết hạn", presets: true },
    ],
    advanced_filters: [
      { name: "code", label: "Mã hợp đồng", kind: "text" },
      { name: "tenant.name", label: "Khách thuê", kind: "text" },
      { name: "monthly_rent", label: "Tiền thuê tháng", kind: "money", currency: "VND" },
      { name: "end_date", label: "Ngày hết hạn", kind: "date" },
      { name: "status", label: "Trạng thái", kind: "select", options: [LEASE_STATUS_CHOICES[0]!, ...LEASE_STATUS_CHOICES.slice(1)] },
    ],
    actions: [
      { type: "view" },
      { type: "edit" },
      {
        type: "custom",
        name: "gia-han-hop-dong",
        label: "Gia hạn hợp đồng",
        icon: "calendar",
        color: "info",
        fields: [
          {
            type: "select",
            name: "extend_months",
            label: "Thời gian gia hạn thêm",
            required: true,
            default: "12",
            options: [
              { value: "6", label: "Thêm 6 tháng" },
              { value: "12", label: "Thêm 12 tháng" },
              { value: "24", label: "Thêm 24 tháng" },
            ],
          },
          {
            type: "money",
            name: "monthly_rent",
            label: "Giá thuê mới mỗi tháng (nếu điều chỉnh)",
            currency: "VND",
            min: 2_000_000,
          },
        ],
      },
      {
        type: "custom",
        name: "tao-hoa-don-thang",
        label: "Lập hoá đơn tháng mới",
        icon: "coins",
        color: "success",
        fields: [
          { type: "number", name: "electricity_kwh", label: "Chỉ số điện tiêu thụ (kWh)", required: true, min: 0, max: 3000, default: 160 },
          { type: "number", name: "water_m3", label: "Chỉ số nước tiêu thụ (m3)", required: true, min: 0, max: 200, default: 12 },
        ],
      },
      {
        type: "custom",
        name: "thanh-ly-hop-dong",
        label: "Thanh lý hợp đồng",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Xác nhận thanh lý hợp đồng và trả căn hộ?",
          description: "Căn hộ sẽ tự động chuyển về trạng thái Còn trống để sẵn sàng cho thuê mới.",
          confirm_label: "Thanh lý hợp đồng",
          min_reason: 8,
        },
      },
      { type: "delete" },
      { type: "restore" },
      { type: "force_delete" },
    ],
    bulk_actions: [
      {
        type: "custom",
        name: "gia-han-hang-loat-6-thang",
        label: "Gia hạn thêm 6 tháng",
        icon: "calendar",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Gia hạn thêm 6 tháng cho toàn bộ hợp đồng đang chọn?",
          confirm_label: "Gia hạn hàng loạt",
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
      name: "gia-han-hop-dong",
      label: "Gia hạn hợp đồng",
      icon: "calendar",
      color: "info",
      fields: [
        {
          type: "select",
          name: "extend_months",
          label: "Thời gian gia hạn thêm",
          required: true,
          default: "12",
          options: [
            { value: "6", label: "Thêm 6 tháng" },
            { value: "12", label: "Thêm 12 tháng" },
            { value: "24", label: "Thêm 24 tháng" },
          ],
        },
      ],
    },
    {
      type: "custom",
      name: "thanh-ly-hop-dong",
      label: "Thanh lý hợp đồng",
      icon: "warning",
      color: "danger",
      confirm: {
        kind: "reason",
        title: "Thanh lý hợp đồng thuê căn hộ này?",
        min_reason: 8,
        confirm_label: "Xác nhận thanh lý",
      },
    },
  ],
  actions: {
    "gia-han-hop-dong": ({ record, data, updateRecord }) => {
      if (record) {
        const months = Number(data.extend_months ?? 12);
        const days = months * 30;
        const nextEnd = addDays(String(record.end_date ?? "2026-12-31"), days);
        const nextRent = Number(data.monthly_rent ?? 0) > 0 ? Number(data.monthly_rent) : Number(record.monthly_rent ?? 0);
        updateRecord("hop-dong-thue", record._key, {
          end_date: nextEnd,
          monthly_rent: nextRent,
          status: "da_gia_han",
          renewal_note: `Đã gia hạn thêm ${months} tháng tới ngày ${nextEnd}.`,
        });
      }
      return {
        notification: { status: "success", title: "Đã gia hạn hợp đồng thuê thành công" },
      };
    },
    "tao-hoa-don-thang": ({ record, data, db, createRecord }) => {
      if (!record) return { notification: { status: "warning", title: "Không tìm thấy hợp đồng" } };
      const kwh = Math.max(0, Number(data.electricity_kwh ?? 150));
      const m3 = Math.max(0, Number(data.water_m3 ?? 10));
      const bld = db.find("toa-nha", String(record.building_id ?? "1"));
      const apt = db.find("can-ho", String(record.apartment_id ?? "1"));
      const rent = Number(record.monthly_rent ?? 8_000_000);
      const elecFee = kwh * ELECTRICITY_UNIT_PRICE;
      const waterFee = m3 * WATER_UNIT_PRICE;
      const svcFee = Number(bld?.service_fee ?? 300_000);
      const count = db.records("hoa-don-thang").length + 1;
      const newCode = `HD-${String(3100 + count)}`;
      createRecord("hoa-don-thang", {
        code: newCode,
        display_title: `${newCode} · ${String(apt?.name ?? "Căn hộ")}`,
        billing_month: db.anchorDate.slice(0, 7),
        lease_id: record._key,
        building_id: String(record.building_id),
        apartment_id: String(record.apartment_id),
        tenant_id: String(record.tenant_id),
        zone: String(record.zone ?? "khu-trung-tam"),
        issue_date: db.anchorDate,
        due_date: addDays(db.anchorDate, 5),
        paid_date: null,
        rent_amount: rent,
        electricity_kwh: kwh,
        electricity_fee: elecFee,
        water_m3: m3,
        water_fee: waterFee,
        service_fee: svcFee,
        total_amount: rent + elecFee + waterFee + svcFee,
        status: "chua_thanh_toan",
        note: "Hoá đơn lập trực tiếp từ hợp đồng thuê.",
      });
      return {
        notification: { status: "success", title: "Đã lập hoá đơn tháng mới cho hợp đồng" },
      };
    },
    "thanh-ly-hop-dong": ({ record, reason, updateRecord }) => {
      if (record) {
        updateRecord("hop-dong-thue", record._key, {
          status: "da_thanh_ly",
          renewal_note: `Đã thanh lý: ${reason ?? "Khách bàn giao căn hộ đúng hẹn."}`,
        });
        if (record.apartment_id) {
          updateRecord("can-ho", String(record.apartment_id), { status: "con_trong" });
        }
      }
      return {
        notification: { status: "warning", title: "Đã thanh lý hợp đồng và mở lại căn hộ trống" },
      };
    },
    "gia-han-hang-loat-6-thang": ({ records, updateRecord }) => {
      let count = 0;
      for (const rec of records ?? []) {
        if (rec.status !== "da_thanh_ly") {
          const nextEnd = addDays(String(rec.end_date ?? "2026-12-31"), 180);
          updateRecord("hop-dong-thue", rec._key, { end_date: nextEnd, status: "da_gia_han" });
          count += 1;
        }
      }
      return {
        notification: { status: "success", title: `Đã gia hạn thêm 6 tháng cho ${count} hợp đồng` },
      };
    },
  },
  form: {
    columns: 2,
    sections: [],
    tabs: [
      {
        id: "can-ho-khach-thue",
        label: "Căn hộ và khách thuê",
        icon: "key",
        sections: [
          {
            title: "Đối tượng cho thuê",
            columns: 2,
            fields: [
              { type: "text", name: "code", label: "Mã hợp đồng", required: true, mono: true, default: "HDT-2199" },
              { type: "select", name: "building_id", label: "Toà nhà", required: true, searchable: true, keep_on_create_another: true },
              {
                type: "select",
                name: "apartment_id",
                label: "Căn hộ cho thuê",
                required: true,
                searchable: true,
                options_from_server: true,
                depends_on: ["building_id"],
              },
              { type: "select", name: "tenant_id", label: "Khách thuê đứng tên", required: true, searchable: true },
              { type: "date", name: "start_date", label: "Ngày bắt đầu thuê", required: true, lunar: true },
              { type: "date", name: "end_date", label: "Ngày hết hạn hợp đồng", required: true, lunar: true },
            ],
          },
        ],
      },
      {
        id: "dieu-khoan-tai-chinh",
        label: "Điều khoản và tiền cọc",
        icon: "coins",
        sections: [
          {
            title: "Giá thuê và đặt cọc",
            columns: 2,
            fields: [
              { type: "money", name: "monthly_rent", label: "Tiền thuê hằng tháng", required: true, currency: "VND", min: 2_000_000, default: 8_500_000, in_words: true },
              { type: "number", name: "deposit_months", label: "Số tháng đặt cọc", required: true, min: 1, max: 6, default: 1, suffix: "tháng" },
              { type: "number", name: "payment_day", label: "Ngày hạn đóng tiền hằng tháng", required: true, min: 1, max: 28, default: 5 },
              { type: "select", name: "status", label: "Trạng thái hợp đồng", required: true, default: "dang_hieu_luc", options: LEASE_STATUS_CHOICES },
              { type: "textarea", name: "renewal_note", label: "Ghi chú gia hạn hoặc bàn giao", span: "full", rows: 3 },
            ],
          },
        ],
      },
    ],
  },
  infolistEntryVisible: (entryName, record) => {
    if (entryName === "renewal_note") {
      return typeof record.renewal_note === "string" && record.renewal_note.trim().length > 0;
    }
    return true;
  },
  quickViewInfolist: {
    columns: 1,
    sections: [
      {
        title: "Tóm tắt hợp đồng thuê",
        columns: 1,
        entries: [
          { type: "text", name: "code", label: "Mã hợp đồng", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: LEASE_STATUS_BADGES },
          { type: "text", name: "building.name", label: "Toà nhà" },
          { type: "text", name: "apartment.name", label: "Căn hộ" },
          { type: "text", name: "tenant.name", label: "Khách thuê" },
          { type: "date", name: "end_date", label: "Ngày hết hạn", format: "date", lunar: true },
          { type: "money", name: "monthly_rent", label: "Tiền thuê tháng", currency: "VND" },
          { type: "money", name: "deposit_amount", label: "Tiền đặt cọc", currency: "VND" },
        ],
      },
    ],
  },
  infolist: {
    columns: 2,
    sections: [
      {
        title: "Thông tin hợp đồng thuê",
        columns: 2,
        entries: [
          { type: "text", name: "code", label: "Mã hợp đồng", mono: true, copyable: true },
          { type: "badge", name: "status", label: "Trạng thái", options: LEASE_STATUS_BADGES },
          { type: "text", name: "building.name", label: "Toà nhà" },
          { type: "text", name: "apartment.name", label: "Căn hộ" },
          { type: "text", name: "tenant.name", label: "Khách thuê" },
          { type: "number", name: "payment_day", label: "Ngày hạn đóng tiền hằng tháng" },
          { type: "date", name: "start_date", label: "Ngày bắt đầu", format: "date", lunar: true },
          { type: "date", name: "end_date", label: "Ngày hết hạn", format: "date", lunar: true },
          { type: "text", name: "renewal_note", label: "Ghi chú gia hạn", span: "full" },
        ],
      },
      {
        title: "Giá trị tài chính",
        aside: true,
        entries: [
          { type: "money", name: "monthly_rent", label: "Tiền thuê mỗi tháng", currency: "VND", in_words: true },
          { type: "number", name: "deposit_months", label: "Số tháng cọc", suffix: "tháng" },
          { type: "money", name: "deposit_amount", label: "Tổng tiền đặt cọc", currency: "VND", in_words: true },
          {
            type: "text",
            name: "contract_download",
            label: "Bản thảo hợp đồng mẫu",
            link: "download",
            placeholder: "Tải bản thảo mẫu",
          },
        ],
      },
    ],
  },
  relations: [
    {
      foreignKey: "lease_id",
      schema: {
        name: "hoa-don-theo-hop-dong",
        kind: "has_many",
        title: "Hoá đơn hằng tháng của hợp đồng",
        icon: "coins",
        resource: { slug: "hoa-don-thang", label: "Hoá đơn hằng tháng", singular_label: "hoá đơn" },
        can: { create: false, attach: false, detach: false },
        table: {
          columns: [
            { type: "text", name: "code", label: "Mã hoá đơn", mono: true },
            { type: "text", name: "billing_month", label: "Kỳ thu", mono: true },
            { type: "date", name: "due_date", label: "Hạn thanh toán", format: "date" },
            { type: "money", name: "total_amount", label: "Tổng cộng", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: INVOICE_STATUS_BADGES },
          ],
        },
      },
    },
  ],
};
