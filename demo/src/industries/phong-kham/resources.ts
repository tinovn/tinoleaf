// Resource declarations for `phong-kham`: Lịch hẹn, Bệnh nhân, Bác sĩ, Dịch vụ, Đơn thuốc.
import type { BadgeOption, Choice, RepeaterItem } from "@renderer/schema";
import { addDays, maskDemoPhone, toHoChiMinhDate } from "../../data";
import type { DemoResourceSpec } from "../types";
import { CLINIC_SPECIALTIES } from "./seed";

export const APPOINTMENT_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "cho_xac_nhan", label: "Chờ xác nhận", color: "warning" },
  { value: "da_xac_nhan", label: "Đã xác nhận", color: "info" },
  { value: "dang_kham", label: "Đang khám", color: "info" },
  { value: "hoan_tat", label: "Hoàn tất", color: "success" },
  { value: "da_huy", label: "Đã huỷ", color: "danger" },
];

export const SPECIALTY_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "noi_tong_quat", label: "Nội tổng quát", color: "info" },
  { value: "nhi_khoa", label: "Nhi khoa", color: "success" },
  { value: "tai_mui_hong", label: "Tai mũi họng", color: "warning" },
  { value: "da_lieu", label: "Da liễu", color: "neutral" },
  { value: "tim_mach", label: "Tim mạch", color: "danger" },
];

const PRESCRIPTION_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "cho_cap_phat", label: "Chờ cấp phát", color: "warning" },
  { value: "da_cap_phat", label: "Đã cấp phát", color: "success" },
  { value: "da_huy", label: "Đã huỷ", color: "danger" },
];

const SPECIALTY_CHOICES: Choice[] = CLINIC_SPECIALTIES.map((s) => ({ value: s.value, label: s.label }));
const APPOINTMENT_STATUS_CHOICES: Choice[] = APPOINTMENT_STATUS_BADGES.map((s) => ({ value: s.value, label: s.label }));

export const phongKhamResources: readonly DemoResourceSpec[] = [
  // 1. Lịch hẹn (90 active rows + 3 trashed)
  {
    slug: "lich-hen",
    label: "Lịch hẹn",
    singularLabel: "lịch hẹn",
    icon: "calendar",
    titleField: "code",
    subtitleField: "patient.name",
    conflictCheck: true,
    createAnother: true,
    belongsTo: {
      "patient.name": { resource: "benh-nhan", foreignKey: "patient_id", titleField: "full_name" },
      "doctor.name": { resource: "bac-si", foreignKey: "doctor_id", titleField: "full_name" },
      "service.name": { resource: "dich-vu", foreignKey: "service_id", titleField: "name" },
      patient_id: { resource: "benh-nhan", titleField: "full_name" },
      doctor_id: { resource: "bac-si", titleField: "full_name" },
      service_id: { resource: "dich-vu", titleField: "name" },
    },
    dependentOptions: {
      doctor_id: (req, db) => {
        const spec = typeof req.form.specialty === "string" ? req.form.specialty : "";
        return db
          .records("bac-si")
          .filter((d) => Boolean(d.active) && (!spec || d.specialty === spec))
          .map((d) => ({ value: d._key, label: String(d.full_name ?? d._key) }));
      },
      service_id: (req, db) => {
        const spec = typeof req.form.specialty === "string" ? req.form.specialty : "";
        return db
          .records("dich-vu")
          .filter((s) => Boolean(s.active) && (!spec || s.specialty === spec))
          .map((s) => ({ value: s._key, label: String(s.name ?? s._key) }));
      },
    },
    canRecord: (record) => {
      const status = String(record.status ?? "");
      const locked = status === "hoan_tat" || status === "da_huy";
      return {
        update: true,
        delete: status !== "dang_kham",
        view: true,
        actions: {
          "xac-nhan-lich": status === "cho_xac_nhan",
          "bat-dau-kham": status === "cho_xac_nhan" || status === "da_xac_nhan",
          "hoan-tat-kham": status === "dang_kham" || status === "da_xac_nhan",
          "huy-lich-hen": !locked,
        },
      };
    },
    tabFilter: {
      "hom-nay": (rec, db) => toHoChiMinhDate(rec.scheduled_at) === db.anchorDate,
      "cho-xac-nhan": (rec) => rec.status === "cho_xac_nhan",
      "dang-kham": (rec) => rec.status === "dang_kham",
      "hoan-tat": (rec) => rec.status === "hoan_tat",
    },
    listKpis: {
      spec: {
        items: [
          { id: "kpi-today", label: "Lịch hẹn hôm nay", format: "number", icon: "calendar", color: "info", filter_tab: "hom-nay" },
          { id: "kpi-pending", label: "Chờ xác nhận", format: "number", icon: "clock", color: "warning", filter_tab: "cho-xac-nhan" },
          { id: "kpi-done", label: "Đã hoàn tất khám", format: "number", icon: "check", color: "success", filter_tab: "hoan-tat" },
          { id: "kpi-fee", label: "Doanh thu lịch hoàn tất", format: "money", currency: "VND", icon: "coins", color: "success" },
        ],
        charts_label: "Xem biểu đồ lịch hẹn",
      },
      charts: [
        {
          type: "chart",
          schema: {
            type: "chart",
            id: "pk-list-chart-daily",
            title: "Lượt hẹn 14 ngày gần nhất",
            variant: "bar",
            format: "number",
            y_axis: true,
          },
          compute: ({ db, anchorDate }) => {
            const appts = db.records("lich-hen");
            const labels: string[] = [];
            const values: number[] = [];
            for (let d = -13; d <= 0; d++) {
              const day = addDays(anchorDate, d);
              labels.push(`${day.slice(8, 10)}/${day.slice(5, 7)}`);
              values.push(appts.filter((r) => toHoChiMinhDate(r.scheduled_at) === day).length);
            }
            return {
              labels,
              series: [{ name: "Lịch hẹn", color: "info", values }],
            };
          },
        },
        {
          type: "chart",
          schema: {
            type: "chart",
            id: "pk-list-chart-status",
            title: "Cơ cấu theo trạng thái",
            variant: "donut",
            format: "number",
          },
          compute: ({ db }) => {
            const appts = db.records("lich-hen");
            return {
              labels: APPOINTMENT_STATUS_BADGES.map((b) => b.label),
              series: [
                {
                  name: "Số lịch",
                  values: APPOINTMENT_STATUS_BADGES.map((b) => appts.filter((r) => r.status === b.value).length),
                },
              ],
            };
          },
        },
      ],
      compute: (db) => {
        const all = db.records("lich-hen");
        const todayCount = all.filter((r) => toHoChiMinhDate(r.scheduled_at) === db.anchorDate).length;
        const pendingCount = all.filter((r) => r.status === "cho_xac_nhan").length;
        const doneList = all.filter((r) => r.status === "hoan_tat");
        const doneFee = doneList.reduce((sum, r) => sum + Number(r.fee ?? 0), 0);
        return [
          { id: "kpi-today", value: todayCount, note: "Ca khám trong ngày" },
          { id: "kpi-pending", value: pendingCount, note: "Cần lễ tân gọi xác nhận" },
          { id: "kpi-done", value: doneList.length, note: "Đã kết thúc buổi khám" },
          { id: "kpi-fee", value: doneFee, note: "Chưa gồm tiền đơn thuốc" },
        ];
      },
    },
    table: {
      quick_view: true,
      soft_deletes: true,
      per_page: 25,
      default_sort: { column: "scheduled_at", direction: "desc" },
      customizable: {
        locked_columns: ["code", "patient.name"],
        default_hidden_columns: ["service.name", "is_first_visit"],
        default_density: "default",
      },
      csv_export: { filename: "lich-hen-phong-kham.csv", max_rows: 5000 },
      tabs: [
        { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
        { slug: "hom-nay", label: "Hôm nay", icon: "calendar", badge: true, badge_color: "info" },
        { slug: "cho-xac-nhan", label: "Chờ xác nhận", icon: "clock", badge: true, badge_color: "warning" },
        { slug: "dang-kham", label: "Đang khám", icon: "activity", badge: true, badge_color: "info" },
        { slug: "hoan-tat", label: "Hoàn tất", icon: "check", badge: true, badge_color: "success" },
      ],
      default_tab: "tat-ca",
      columns: [
        { type: "text", name: "code", label: "Mã lịch", mono: true, copyable: true, searchable: true, sortable: true },
        { type: "text", name: "patient.name", label: "Bệnh nhân", description: "room", searchable: true, sortable: true },
        { type: "text", name: "doctor.name", label: "Bác sĩ phụ trách", searchable: true, sortable: true, hide_below: "md" },
        { type: "text", name: "service.name", label: "Dịch vụ khám", searchable: true, limit: 24, hide_below: "lg" },
        { type: "date", name: "scheduled_at", label: "Giờ hẹn", format: "datetime", lunar: true, sortable: true },
        {
          type: "money",
          name: "fee",
          label: "Phí khám",
          currency: "VND",
          sortable: true,
          summaries: ["sum", "avg"],
          editable: { kind: "money", min: 0, max: 50_000_000 },
        },
        { type: "toggle", name: "is_first_visit", label: "Khám lần đầu", sortable: true, hide_below: "lg" },
        {
          type: "badge",
          name: "status",
          label: "Trạng thái",
          sortable: true,
          options: APPOINTMENT_STATUS_BADGES,
          editable: {
            kind: "select",
            required: true,
            options: [
              APPOINTMENT_STATUS_CHOICES[0]!,
              ...APPOINTMENT_STATUS_CHOICES.slice(1),
            ],
          },
        },
      ],
      filters: [
        { type: "select", name: "status", label: "Trạng thái", display: "chips", options: APPOINTMENT_STATUS_CHOICES },
        { type: "select", name: "specialty", label: "Chuyên khoa", options: SPECIALTY_CHOICES },
        { type: "select", name: "doctor_id", label: "Bác sĩ", searchable: true },
        { type: "ternary", name: "is_first_visit", label: "Khám lần đầu", true_label: "Lần đầu", false_label: "Tái khám" },
        { type: "date_range", name: "scheduled_at", label: "Ngày hẹn", presets: true },
      ],
      advanced_filters: [
        { name: "code", label: "Mã lịch", kind: "text" },
        { name: "patient.name", label: "Bệnh nhân", kind: "text" },
        { name: "status", label: "Trạng thái", kind: "select", options: [APPOINTMENT_STATUS_CHOICES[0]!, ...APPOINTMENT_STATUS_CHOICES.slice(1)] },
        { name: "fee", label: "Phí khám", kind: "money", currency: "VND" },
        { name: "scheduled_at", label: "Ngày hẹn", kind: "date" },
        { name: "is_first_visit", label: "Khám lần đầu", kind: "boolean" },
      ],
      actions: [
        { type: "view" },
        { type: "edit" },
        {
          type: "custom",
          name: "xac-nhan-lich",
          label: "Xác nhận lịch",
          icon: "check",
          color: "info",
          confirm: {
            kind: "confirm",
            title: "Xác nhận lịch hẹn với bệnh nhân?",
            description: "Lịch hẹn sẽ chuyển sang trạng thái Đã xác nhận để bàn lễ tân chuẩn bị hồ sơ.",
            confirm_label: "Xác nhận ngay",
          },
        },
        {
          type: "custom",
          name: "bat-dau-kham",
          label: "Gọi vào khám",
          icon: "activity",
          color: "info",
          fields: [
            {
              type: "text",
              name: "room",
              label: "Phòng khám tiếp nhận",
              required: true,
              default: "Phòng 101",
              max_length: 40,
            },
          ],
        },
        {
          type: "custom",
          name: "hoan-tat-kham",
          label: "Hoàn tất khám",
          icon: "check",
          color: "success",
          confirm: {
            kind: "confirm",
            title: "Đánh dấu hoàn tất buổi khám?",
            description: "Phí khám sẽ được ghi nhận vào doanh thu thực tế của phòng khám.",
            confirm_label: "Hoàn tất",
          },
        },
        {
          type: "custom",
          name: "huy-lich-hen",
          label: "Huỷ lịch hẹn",
          icon: "warning",
          color: "danger",
          confirm: {
            kind: "reason",
            title: "Huỷ lịch hẹn này?",
            description: "Vui lòng ghi rõ lý do huỷ lịch để bộ phận chăm sóc khách hàng sắp xếp lịch mới.",
            confirm_label: "Xác nhận huỷ",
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
          name: "xac-nhan-hang-loat",
          label: "Xác nhận lịch đã chọn",
          icon: "check",
          color: "info",
          confirm: {
            kind: "confirm",
            title: "Xác nhận toàn bộ lịch hẹn đang chọn?",
            confirm_label: "Xác nhận hàng loạt",
          },
        },
        { type: "bulk_delete" },
        { type: "bulk_restore" },
        { type: "bulk_force_delete" },
      ],
      empty_state: {
        title: "Chưa có lịch hẹn nào",
        description: "Tạo lịch hẹn đầu tiên để bắt đầu điều phối phòng khám.",
      },
    },
    headerActions: [
      {
        type: "custom",
        name: "xac-nhan-lich",
        label: "Xác nhận lịch",
        icon: "check",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Xác nhận lịch hẹn với bệnh nhân?",
          confirm_label: "Xác nhận ngay",
        },
      },
      {
        type: "custom",
        name: "hoan-tat-kham",
        label: "Hoàn tất khám",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Đánh dấu hoàn tất buổi khám?",
          confirm_label: "Hoàn tất",
        },
      },
      {
        type: "custom",
        name: "huy-lich-hen",
        label: "Huỷ lịch hẹn",
        icon: "warning",
        color: "danger",
        confirm: {
          kind: "reason",
          title: "Huỷ lịch hẹn này?",
          min_reason: 8,
          confirm_label: "Xác nhận huỷ",
        },
      },
    ],
    actions: {
      "xac-nhan-lich": ({ record, updateRecord }) => {
        if (record) updateRecord("lich-hen", record._key, { status: "da_xac_nhan" });
        return {
          notification: { status: "success", title: "Đã xác nhận lịch hẹn", body: "Bệnh nhân đã được giữ chỗ theo khung giờ." },
        };
      },
      "bat-dau-kham": ({ record, data, updateRecord }) => {
        const room = typeof data.room === "string" && data.room.trim() ? data.room.trim() : "Phòng 101";
        if (record) updateRecord("lich-hen", record._key, { status: "dang_kham", room });
        return {
          notification: { status: "info", title: `Đã mời bệnh nhân vào ${room}` },
        };
      },
      "hoan-tat-kham": ({ record, updateRecord }) => {
        if (record) updateRecord("lich-hen", record._key, { status: "hoan_tat" });
        return {
          notification: { status: "success", title: "Đã hoàn tất buổi khám" },
        };
      },
      "huy-lich-hen": ({ record, reason, updateRecord }) => {
        if (record) {
          updateRecord("lich-hen", record._key, {
            status: "da_huy",
            cancel_reason: reason ?? "Khách yêu cầu huỷ lịch.",
          });
        }
        return {
          notification: { status: "warning", title: "Đã huỷ lịch hẹn" },
        };
      },
      "xac-nhan-hang-loat": ({ records, updateRecord }) => {
        let count = 0;
        for (const rec of records ?? []) {
          if (rec.status === "cho_xac_nhan") {
            updateRecord("lich-hen", rec._key, { status: "da_xac_nhan" });
            count += 1;
          }
        }
        return {
          notification: { status: "success", title: `Đã xác nhận ${count} lịch hẹn` },
        };
      },
    },
    form: {
      columns: 2,
      sections: [],
      tabs: [
        {
          id: "thong-tin-lich",
          label: "Thông tin lịch khám",
          icon: "calendar",
          sections: [
            {
              title: "Bệnh nhân và chuyên khoa",
              columns: 2,
              fields: [
                {
                  type: "text",
                  name: "code",
                  label: "Mã lịch hẹn",
                  required: true,
                  mono: true,
                  default: "LH-2100",
                  max_length: 24,
                },
                {
                  type: "select",
                  name: "patient_id",
                  label: "Bệnh nhân",
                  required: true,
                  searchable: true,
                  placeholder: "Chọn hồ sơ bệnh nhân",
                },
                {
                  type: "select",
                  name: "specialty",
                  label: "Chuyên khoa",
                  required: true,
                  default: "noi_tong_quat",
                  options: SPECIALTY_CHOICES,
                  keep_on_create_another: true,
                },
                {
                  type: "select",
                  name: "doctor_id",
                  label: "Bác sĩ phụ trách",
                  required: true,
                  searchable: true,
                  options_from_server: true,
                  depends_on: ["specialty"],
                  keep_on_create_another: true,
                },
                {
                  type: "select",
                  name: "service_id",
                  label: "Dịch vụ khám",
                  required: true,
                  searchable: true,
                  options_from_server: true,
                  depends_on: ["specialty"],
                },
                {
                  type: "datetime",
                  name: "scheduled_at",
                  label: "Thời gian hẹn",
                  required: true,
                  lunar: true,
                },
                {
                  type: "radio",
                  name: "booking_channel",
                  label: "Kênh tiếp nhận",
                  required: true,
                  default: "dien_thoai",
                  buttons: true,
                  span: "full",
                  options: [
                    { value: "truc_tiep", label: "Tại quầy lễ tân", icon: "users", color: "info" },
                    { value: "dien_thoai", label: "Qua điện thoại", icon: "chat", color: "success" },
                    { value: "truc_tuyen", label: "Đặt trực tuyến", icon: "globe", color: "neutral" },
                  ],
                },
              ],
            },
          ],
        },
        {
          id: "tiep-nhan-chi-phi",
          label: "Tiếp nhận và chi phí",
          icon: "coins",
          sections: [
            {
              title: "Phòng khám, phí dự kiến và triệu chứng",
              columns: 2,
              fields: [
                {
                  type: "text",
                  name: "room",
                  label: "Phòng khám",
                  required: true,
                  default: "Phòng 101",
                  max_length: 40,
                  keep_on_create_another: true,
                },
                {
                  type: "money",
                  name: "fee",
                  label: "Phí khám dự kiến",
                  required: true,
                  currency: "VND",
                  min: 0,
                  max: 50_000_000,
                  default: 250_000,
                  in_words: true,
                },
                {
                  type: "select",
                  name: "status",
                  label: "Trạng thái",
                  required: true,
                  default: "cho_xac_nhan",
                  options: APPOINTMENT_STATUS_CHOICES,
                },
                {
                  type: "toggle",
                  name: "is_first_visit",
                  label: "Bệnh nhân đến khám lần đầu",
                  default: false,
                },
                {
                  type: "text",
                  name: "referral_note",
                  label: "Ghi chú tiếp đón khách mới",
                  span: "full",
                  max_length: 160,
                  placeholder: "Ví dụ: cần lập sổ khám mới tại quầy số 1",
                  visible_when: { field: "is_first_visit", op: "eq", value: true },
                },
                {
                  type: "textarea",
                  name: "cancel_reason",
                  label: "Lý do huỷ lịch",
                  span: "full",
                  rows: 2,
                  max_length: 240,
                  visible_when: { field: "status", op: "eq", value: "da_huy" },
                },
                {
                  type: "textarea",
                  name: "symptoms",
                  label: "Triệu chứng hoặc yêu cầu khám",
                  span: "full",
                  rows: 3,
                  max_length: 300,
                },
              ],
            },
          ],
        },
      ],
    },
    infolistEntryVisible: (entryName, record) => {
      if (entryName === "cancel_reason") return record.status === "da_huy";
      if (entryName === "referral_note") return typeof record.referral_note === "string" && record.referral_note.trim().length > 0;
      return true;
    },
    quickViewInfolist: {
      columns: 1,
      sections: [
        {
          title: "Tóm tắt lịch hẹn",
          columns: 1,
          entries: [
            { type: "text", name: "code", label: "Mã lịch hẹn", mono: true, copyable: true },
            { type: "badge", name: "status", label: "Trạng thái", options: APPOINTMENT_STATUS_BADGES },
            { type: "text", name: "patient.name", label: "Bệnh nhân" },
            { type: "text", name: "doctor.name", label: "Bác sĩ phụ trách" },
            { type: "text", name: "service.name", label: "Dịch vụ khám" },
            { type: "date", name: "scheduled_at", label: "Thời gian hẹn", format: "datetime", lunar: true },
            { type: "text", name: "room", label: "Phòng khám" },
            { type: "money", name: "fee", label: "Phí khám", currency: "VND" },
          ],
        },
      ],
    },
    infolist: {
      columns: 2,
      sections: [
        {
          title: "Thông tin buổi khám",
          columns: 2,
          entries: [
            { type: "text", name: "code", label: "Mã lịch hẹn", mono: true, copyable: true },
            { type: "badge", name: "status", label: "Trạng thái", options: APPOINTMENT_STATUS_BADGES },
            { type: "text", name: "patient.name", label: "Bệnh nhân" },
            { type: "text", name: "doctor.name", label: "Bác sĩ phụ trách" },
            { type: "text", name: "service.name", label: "Dịch vụ khám" },
            { type: "badge", name: "specialty", label: "Chuyên khoa", options: SPECIALTY_BADGES },
            { type: "date", name: "scheduled_at", label: "Thời gian hẹn", format: "datetime", lunar: true },
            { type: "text", name: "room", label: "Phòng khám" },
            { type: "text", name: "symptoms", label: "Triệu chứng ghi nhận", span: "full" },
          ],
        },
        {
          title: "Thanh toán và phân loại",
          aside: true,
          entries: [
            { type: "money", name: "fee", label: "Phí khám", currency: "VND", in_words: true },
            { type: "boolean", name: "is_first_visit", label: "Khám lần đầu", true_label: "Khách mới", false_label: "Tái khám" },
            { type: "text", name: "referral_note", label: "Ghi chú tiếp đón" },
            { type: "text", name: "cancel_reason", label: "Lý do huỷ" },
          ],
        },
      ],
    },
    relations: [
      {
        foreignKey: "appointment_id",
        hiddenOnEdit: true,
        schema: {
          name: "don-thuoc-cua-lich",
          kind: "has_many",
          title: "Đơn thuốc kê trong buổi khám",
          icon: "clipboard",
          resource: { slug: "don-thuoc", label: "Đơn thuốc", singular_label: "đơn thuốc" },
          can: { create: false, attach: false, detach: false },
          table: {
            columns: [
              { type: "text", name: "code", label: "Mã đơn", mono: true },
              { type: "date", name: "prescribed_at", label: "Thời điểm kê", format: "datetime" },
              { type: "number", name: "item_count", label: "Số khoản", suffix: "khoản" },
              { type: "money", name: "total_amount", label: "Tổng tiền thuốc", currency: "VND", summaries: ["sum"] },
              { type: "badge", name: "status", label: "Trạng thái", options: PRESCRIPTION_STATUS_BADGES },
            ],
          },
        },
      },
    ],
  },

  // 2. Bệnh nhân (68 rows, has_many relation to lich-hen & don-thuoc, masked phone, Fieldset, checkbox_list, tags)
  {
    slug: "benh-nhan",
    label: "Bệnh nhân",
    singularLabel: "bệnh nhân",
    icon: "users",
    titleField: "full_name",
    subtitleField: "code",
    recordTitle: (r) => `${String(r.code ?? "")} · ${String(r.full_name ?? "")}`,
    infolistEntryVisible: (entryName, record) => {
      if (entryName === "medical_notes") return typeof record.medical_notes === "string" && record.medical_notes.trim().length > 0;
      return true;
    },
    maskColumn: {
      phone: maskDemoPhone,
    },
    table: {
      per_page: 25,
      default_sort: { column: "code", direction: "asc" },
      csv_export: { filename: "ho-so-benh-nhan.csv", max_rows: 5000, can_export_unmasked: true },
      columns: [
        { type: "text", name: "code", label: "Mã hồ sơ", mono: true, copyable: true, searchable: true, sortable: true },
        { type: "text", name: "full_name", label: "Họ và tên", description: "address", searchable: true, sortable: true },
        { type: "text", name: "phone", label: "Điện thoại", masked: true, copyable: true, searchable: true },
        { type: "date", name: "birth_date", label: "Ngày sinh", format: "date", lunar: true, sortable: true, hide_below: "md" },
        {
          type: "badge",
          name: "blood_group",
          label: "Nhóm máu",
          sortable: true,
          hide_below: "lg",
          options: [
            { value: "O", label: "Nhóm O", color: "info" },
            { value: "A", label: "Nhóm A", color: "success" },
            { value: "B", label: "Nhóm B", color: "warning" },
            { value: "AB", label: "Nhóm AB", color: "neutral" },
          ],
        },
        { type: "toggle", name: "has_insurance", label: "Bảo hiểm y tế", sortable: true, hide_below: "md" },
        { type: "number", name: "visit_count", label: "Số lần khám", suffix: "lần", sortable: true, summaries: ["sum", "avg"] },
      ],
      filters: [
        {
          type: "select",
          name: "blood_group",
          label: "Nhóm máu",
          options: [
            { value: "O", label: "Nhóm O" },
            { value: "A", label: "Nhóm A" },
            { value: "B", label: "Nhóm B" },
            { value: "AB", label: "Nhóm AB" },
          ],
        },
        { type: "ternary", name: "has_insurance", label: "Bảo hiểm y tế", true_label: "Có thẻ", false_label: "Tự túc" },
      ],
      actions: [{ type: "view" }, { type: "edit" }, { type: "delete" }],
      bulk_actions: [{ type: "bulk_delete" }],
    },
    form: {
      columns: 2,
      sections: [
        {
          title: "Hồ sơ hành chính",
          columns: 2,
          fields: [],
          items: [
            {
              type: "fieldset",
              title: "Định danh bệnh nhân",
              columns: 2,
              fields: [
                { type: "text", name: "code", label: "Mã hồ sơ", required: true, mono: true, default: "BN-1099" },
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
              ],
            },
            {
              type: "fieldset",
              title: "Liên hệ",
              columns: 2,
              fields: [
                {
                  type: "text",
                  name: "phone",
                  label: "Số điện thoại",
                  required: true,
                  input: "tel",
                  vn_format: "phone",
                  placeholder: "0900 000 123",
                },
                {
                  type: "text",
                  name: "email",
                  label: "Thư điện tử",
                  input: "email",
                  placeholder: "benh.nhan@example.com",
                },
                { type: "text", name: "address", label: "Địa chỉ cư trú", span: "full", max_length: 200 },
              ],
            },
          ],
        },
        {
          title: "Thông tin y khoa",
          aside: true,
          fields: [
            {
              type: "select",
              name: "blood_group",
              label: "Nhóm máu",
              required: true,
              default: "O",
              options: [
                { value: "O", label: "Nhóm O" },
                { value: "A", label: "Nhóm A" },
                { value: "B", label: "Nhóm B" },
                { value: "AB", label: "Nhóm AB" },
              ],
            },
            { type: "toggle", name: "has_insurance", label: "Có thẻ bảo hiểm y tế", default: true },
            {
              type: "checkbox_list",
              name: "allergies",
              label: "Tiền sử dị ứng",
              options: [
                { value: "khong_di_ung", label: "Chưa ghi nhận dị ứng", description: "Bệnh nhân chưa từng phản ứng thuốc hay thức ăn" },
                { value: "phan_hoa", label: "Dị ứng phấn hoa và bụi mịn" },
                { value: "hai_san", label: "Dị ứng hải sản có vỏ" },
                { value: "thoi_tiet_lanh", label: "Viêm mũi dị ứng thời tiết lạnh" },
              ],
            },
            {
              type: "tags",
              name: "tags",
              label: "Nhãn theo dõi",
              suggestions: ["Khám định kỳ", "Ưu tiên sáng", "Theo dõi huyết áp", "Bệnh nhi"],
              max_items: 6,
            },
            { type: "textarea", name: "medical_notes", label: "Lưu ý bệnh nền", rows: 3, max_length: 300 },
          ],
        },
      ],
    },
    infolist: {
      columns: 2,
      sections: [
        {
          title: "Thông tin cá nhân",
          columns: 2,
          entries: [
            { type: "text", name: "code", label: "Mã hồ sơ", mono: true, copyable: true },
            { type: "text", name: "full_name", label: "Họ và tên" },
            { type: "text", name: "phone", label: "Số điện thoại", copyable: true },
            { type: "text", name: "email", label: "Thư điện tử", copyable: true },
            { type: "date", name: "birth_date", label: "Ngày sinh", format: "date", lunar: true },
            {
              type: "badge",
              name: "blood_group",
              label: "Nhóm máu",
              options: [
                { value: "O", label: "Nhóm O", color: "info" },
                { value: "A", label: "Nhóm A", color: "success" },
                { value: "B", label: "Nhóm B", color: "warning" },
                { value: "AB", label: "Nhóm AB", color: "neutral" },
              ],
            },
            { type: "text", name: "address", label: "Địa chỉ", span: "full" },
          ],
        },
        {
          title: "Theo dõi khám bệnh",
          aside: true,
          entries: [
            { type: "boolean", name: "has_insurance", label: "Thẻ bảo hiểm y tế" },
            { type: "number", name: "visit_count", label: "Tổng số lần khám", suffix: "lần" },
            { type: "text", name: "medical_notes", label: "Lưu ý bệnh nền", placeholder: "Chưa có lưu ý" },
          ],
        },
      ],
    },
    relations: [
      {
        foreignKey: "patient_id",
        schema: {
          name: "lich-su-hen",
          kind: "has_many",
          title: "Lịch sử đặt hẹn của bệnh nhân",
          icon: "calendar",
          resource: { slug: "lich-hen", label: "Lịch hẹn", singular_label: "lịch hẹn" },
          can: { create: true, attach: false, detach: false },
          table: {
            columns: [
              { type: "text", name: "code", label: "Mã lịch", mono: true, sortable: true },
              { type: "date", name: "scheduled_at", label: "Giờ hẹn", format: "datetime", sortable: true },
              { type: "text", name: "room", label: "Phòng" },
              { type: "money", name: "fee", label: "Phí khám", currency: "VND" },
              { type: "badge", name: "status", label: "Trạng thái", options: APPOINTMENT_STATUS_BADGES },
            ],
            actions: [{ type: "edit" }, { type: "delete" }],
          },
          form: {
            columns: 2,
            sections: [
              {
                fields: [
                  { type: "text", name: "code", label: "Mã lịch", required: true, mono: true, default: "LH-2150" },
                  { type: "select", name: "specialty", label: "Chuyên khoa", required: true, default: "noi_tong_quat", options: SPECIALTY_CHOICES },
                  { type: "select", name: "doctor_id", label: "Bác sĩ", required: true, options: [{ value: "1", label: "BS.CKI phụ trách" }] },
                  { type: "select", name: "service_id", label: "Dịch vụ", required: true, options: [{ value: "1", label: "Khám nội tổng quát tiêu chuẩn" }] },
                  { type: "datetime", name: "scheduled_at", label: "Thời gian hẹn", required: true },
                  { type: "money", name: "fee", label: "Phí khám", required: true, currency: "VND", default: 250_000 },
                ],
              },
            ],
          },
        },
      },
    ],
  },

  // 3. Bác sĩ (14 rows, ImageColumn + ImageEntry, JsonField + JsonEntry, belongs_to_many DichVu)
  {
    slug: "bac-si",
    label: "Bác sĩ",
    singularLabel: "bác sĩ",
    icon: "user",
    titleField: "full_name",
    subtitleField: "code",
    recordTitle: (r) => `${String(r.code ?? "")} · ${String(r.full_name ?? "")}`,
    belongsToMany: {
      service_ids: { resource: "dich-vu", titleField: "name" },
    },
    rowMedia: (record) => ({
      avatar: typeof record.avatar === "string" && record.avatar.startsWith("/") ? record.avatar : "/demo/media/avatar-1.svg",
    }),
    table: {
      per_page: 25,
      default_sort: { column: "code", direction: "asc" },
      customizable: {
        locked_columns: ["code", "full_name"],
        default_hidden_columns: ["phone"],
        default_density: "default",
      },
      columns: [
        { type: "image", name: "avatar", label: "Ảnh", rounded: "full" },
        { type: "text", name: "code", label: "Mã BS", mono: true, sortable: true, searchable: true },
        { type: "text", name: "full_name", label: "Bác sĩ", sortable: true, searchable: true },
        { type: "badge", name: "specialty", label: "Chuyên khoa", sortable: true, options: SPECIALTY_BADGES },
        { type: "text", name: "phone", label: "Điện thoại trực", copyable: true, hide_below: "md" },
        { type: "number", name: "experience_years", label: "Kinh nghiệm", suffix: "năm", sortable: true, hide_below: "lg" },
        { type: "money", name: "consultation_fee", label: "Phí khám chuẩn", currency: "VND", sortable: true },
        { type: "toggle", name: "active", label: "Nhận lịch", sortable: true },
      ],
      filters: [
        { type: "select", name: "specialty", label: "Chuyên khoa", options: SPECIALTY_CHOICES },
        { type: "ternary", name: "active", label: "Trạng thái trực", true_label: "Đang nhận lịch", false_label: "Tạm nghỉ" },
      ],
      actions: [{ type: "view" }, { type: "edit" }],
    },
    form: {
      columns: 2,
      sections: [
        {
          title: "Thông tin chuyên môn",
          columns: 2,
          fields: [
            { type: "text", name: "code", label: "Mã bác sĩ", required: true, mono: true },
            { type: "text", name: "full_name", label: "Học vị và họ tên", required: true },
            { type: "select", name: "specialty", label: "Chuyên khoa", required: true, options: SPECIALTY_CHOICES },
            { type: "number", name: "experience_years", label: "Số năm kinh nghiệm", required: true, min: 1, max: 50, suffix: "năm" },
            { type: "money", name: "consultation_fee", label: "Phí khám tiêu chuẩn", required: true, currency: "VND", min: 0 },
            { type: "toggle", name: "active", label: "Đang nhận lịch hẹn", default: true },
            { type: "text", name: "phone", label: "Điện thoại trực", required: true, input: "tel" },
            { type: "text", name: "email", label: "Thư điện tử", required: true, input: "email" },
            { type: "multi_select", name: "service_ids", label: "Dịch vụ đảm nhận", searchable: true, span: "full" },
            { type: "textarea", name: "bio", label: "Giới thiệu chuyên môn", span: "full", rows: 2 },
            { type: "json", name: "schedule_json", label: "Cấu hình khung giờ trực (JSON)", span: "full", rows: 6 },
          ],
        },
      ],
    },
    infolist: {
      columns: 2,
      sections: [
        {
          title: "Hồ sơ bác sĩ",
          columns: 2,
          entries: [
            { type: "image", name: "avatar", label: "Ảnh chân dung" },
            { type: "text", name: "code", label: "Mã bác sĩ", mono: true },
            { type: "text", name: "full_name", label: "Họ và tên" },
            { type: "badge", name: "specialty", label: "Chuyên khoa", options: SPECIALTY_BADGES },
            { type: "number", name: "experience_years", label: "Thâm niên", suffix: "năm" },
            { type: "money", name: "consultation_fee", label: "Phí khám tiêu chuẩn", currency: "VND" },
            { type: "text", name: "phone", label: "Điện thoại trực", copyable: true },
            { type: "text", name: "email", label: "Thư điện tử", copyable: true },
            { type: "boolean", name: "active", label: "Nhận lịch hẹn" },
            { type: "text", name: "bio", label: "Giới thiệu", span: "full" },
            { type: "json", name: "schedule_json", label: "Khung giờ trực (JSON)", span: "full" },
          ],
        },
      ],
    },
    relations: [
      {
        fieldOnParent: "service_ids",
        schema: {
          name: "dich-vu-phu-trach",
          kind: "belongs_to_many",
          title: "Dịch vụ chuyên khoa đảm nhận",
          icon: "layers",
          resource: { slug: "dich-vu", label: "Dịch vụ", singular_label: "dịch vụ" },
          can: { create: false, attach: true, detach: true },
          table: {
            columns: [
              { type: "text", name: "code", label: "Mã DV", mono: true },
              { type: "text", name: "name", label: "Tên dịch vụ", searchable: true },
              { type: "number", name: "duration_minutes", label: "Thời lượng", suffix: "phút" },
              { type: "money", name: "price", label: "Đơn giá", currency: "VND" },
            ],
          },
        },
      },
    ],
  },

  // 4. Dịch vụ (18 rows, reorderable drag-and-drop, CSV import & export, ImageColumn)
  {
    slug: "dich-vu",
    label: "Dịch vụ",
    singularLabel: "dịch vụ",
    icon: "layers",
    titleField: "name",
    subtitleField: "code",
    recordTitle: (r) => `${String(r.code ?? "")} · ${String(r.name ?? "")}`,
    rowMedia: (record) => ({
      thumbnail:
        typeof record.thumbnail === "string" && record.thumbnail.startsWith("/")
          ? record.thumbnail
          : "/demo/media/service-1.svg",
    }),
    table: {
      reorderable: true,
      per_page: 25,
      csv_export: { filename: "danh-muc-dich-vu.csv", max_rows: 1000 },
      csv_import: {
        max_rows: 500,
        max_kb: 512,
        columns: [
          { name: "code", label: "Mã dịch vụ", required: true },
          { name: "name", label: "Tên dịch vụ", required: true },
          { name: "specialty", label: "Chuyên khoa", required: true },
          { name: "duration_minutes", label: "Thời lượng (phút)", required: true },
          { name: "price", label: "Đơn giá (VND)", required: true },
        ],
      },
      columns: [
        { type: "image", name: "thumbnail", label: "Hình", rounded: "md" },
        { type: "text", name: "code", label: "Mã DV", mono: true, sortable: true, searchable: true },
        { type: "text", name: "name", label: "Tên dịch vụ", sortable: true, searchable: true },
        { type: "badge", name: "specialty", label: "Chuyên khoa", sortable: true, options: SPECIALTY_BADGES },
        {
          type: "number",
          name: "duration_minutes",
          label: "Thời lượng",
          suffix: "phút",
          sortable: true,
          summaries: ["avg", "min", "max"],
        },
        {
          type: "money",
          name: "price",
          label: "Đơn giá",
          currency: "VND",
          sortable: true,
          summaries: ["sum", "avg"],
          editable: { kind: "money", min: 0, max: 50_000_000 },
        },
        { type: "toggle", name: "active", label: "Áp dụng", sortable: true },
      ],
      filters: [
        { type: "select", name: "specialty", label: "Chuyên khoa", options: SPECIALTY_CHOICES },
        { type: "ternary", name: "active", label: "Đang áp dụng" },
      ],
      actions: [{ type: "edit" }, { type: "delete" }],
    },
    form: {
      columns: 2,
      sections: [
        {
          title: "Chi tiết dịch vụ khám",
          columns: 2,
          fields: [
            { type: "text", name: "code", label: "Mã dịch vụ", required: true, mono: true, default: "DV-025" },
            { type: "text", name: "name", label: "Tên dịch vụ", required: true, max_length: 140 },
            { type: "select", name: "specialty", label: "Chuyên khoa", required: true, default: "noi_tong_quat", options: SPECIALTY_CHOICES },
            { type: "number", name: "duration_minutes", label: "Thời lượng", required: true, min: 5, max: 240, step: 5, default: 30, suffix: "phút" },
            { type: "money", name: "price", label: "Đơn giá", required: true, currency: "VND", min: 0, default: 300_000, in_words: true },
            { type: "toggle", name: "active", label: "Đang cung cấp", default: true },
            { type: "textarea", name: "description", label: "Mô tả quy trình", span: "full", rows: 3 },
          ],
        },
      ],
    },
  },

  // 5. Đơn thuốc (45 rows, RepeaterField recalculating total_amount, FileUploadField, download TextEntry link)
  {
    slug: "don-thuoc",
    label: "Đơn thuốc",
    singularLabel: "đơn thuốc",
    icon: "clipboard",
    titleField: "code",
    subtitleField: "patient.name",
    belongsTo: {
      "patient.name": { resource: "benh-nhan", foreignKey: "patient_id", titleField: "full_name" },
      "doctor.name": { resource: "bac-si", foreignKey: "doctor_id", titleField: "full_name" },
      appointment_id: { resource: "lich-hen", titleField: "code" },
      patient_id: { resource: "benh-nhan", titleField: "full_name" },
      doctor_id: { resource: "bac-si", titleField: "full_name" },
    },
    rowUrls: (record, basePath) => ({
      code: `${basePath}/don-thuoc/${encodeURIComponent(record._key)}`,
      guide_download: "/demo/media/tai-lieu-mau.txt",
    }),
    canRecord: (record) => ({
      update: record.status !== "da_huy",
      delete: record.status !== "da_cap_phat",
      view: true,
      actions: {
        "cap-phat-thuoc": record.status === "cho_cap_phat",
      },
    }),
    beforeSave: (data) => {
      const items = Array.isArray(data.items) ? (data.items as RepeaterItem[]) : [];
      const total = items.reduce(
        (sum, it) => sum + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0),
        0,
      );
      return {
        ...data,
        item_count: items.length,
        total_amount: total,
      };
    },
    table: {
      per_page: 25,
      default_sort: { column: "prescribed_at", direction: "desc" },
      columns: [
        { type: "text", name: "code", label: "Mã đơn", mono: true, link: "page", searchable: true, sortable: true },
        { type: "text", name: "patient.name", label: "Bệnh nhân", searchable: true, sortable: true },
        { type: "text", name: "doctor.name", label: "Bác sĩ kê đơn", searchable: true, hide_below: "md" },
        { type: "date", name: "prescribed_at", label: "Ngày kê", format: "datetime", sortable: true },
        { type: "number", name: "item_count", label: "Số khoản", suffix: "khoản", sortable: true },
        {
          type: "money",
          name: "total_amount",
          label: "Tổng tiền thuốc",
          currency: "VND",
          sortable: true,
          summaries: ["sum", "avg"],
        },
        { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: PRESCRIPTION_STATUS_BADGES },
      ],
      filters: [
        {
          type: "select",
          name: "status",
          label: "Trạng thái cấp phát",
          display: "chips",
          options: PRESCRIPTION_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
        },
      ],
      actions: [
        { type: "view" },
        { type: "edit" },
        {
          type: "custom",
          name: "cap-phat-thuoc",
          label: "Xác nhận cấp phát",
          icon: "check",
          color: "success",
          confirm: {
            kind: "confirm",
            title: "Xác nhận đã cấp phát đủ thuốc cho bệnh nhân?",
            confirm_label: "Đã giao thuốc",
          },
        },
        { type: "delete" },
      ],
    },
    actions: {
      "cap-phat-thuoc": ({ record, updateRecord }) => {
        if (record) updateRecord("don-thuoc", record._key, { status: "da_cap_phat" });
        return {
          notification: { status: "success", title: "Đã xác nhận cấp phát đơn thuốc" },
        };
      },
    },
    form: {
      columns: 2,
      sections: [
        {
          title: "Thông tin đơn thuốc",
          columns: 2,
          fields: [
            { type: "text", name: "code", label: "Mã đơn thuốc", required: true, mono: true, default: "DT-3099" },
            { type: "select", name: "patient_id", label: "Bệnh nhân", required: true, searchable: true },
            { type: "select", name: "doctor_id", label: "Bác sĩ kê đơn", required: true, searchable: true },
            { type: "datetime", name: "prescribed_at", label: "Thời điểm kê đơn", required: true },
            {
              type: "select",
              name: "status",
              label: "Trạng thái",
              required: true,
              default: "cho_cap_phat",
              options: PRESCRIPTION_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
            },
            { type: "text", name: "diagnosis", label: "Chẩn đoán lâm sàng", required: true, max_length: 200 },
            {
              type: "repeater",
              name: "items",
              label: "Danh mục thuốc kê đơn",
              span: "full",
              required: true,
              min_items: 1,
              max_items: 15,
              columns: 4,
              reorderable: true,
              collapsible: true,
              cloneable: true,
              item_key: "item_id",
              item_label: "medicine_name",
              add_label: "Thêm khoản thuốc",
              fields: [
                { type: "text", name: "medicine_name", label: "Tên thuốc", required: true, span: 2 },
                { type: "number", name: "quantity", label: "Số lượng", required: true, min: 1, max: 100, default: 1 },
                { type: "money", name: "unit_price", label: "Đơn giá", required: true, currency: "VND", min: 0, default: 50_000 },
                { type: "text", name: "dosage", label: "Liều dùng và cách uống", required: true, span: "full" },
              ],
            },
            {
              type: "file_upload",
              name: "attachment",
              label: "Ảnh phiếu xét nghiệm đính kèm",
              span: "full",
              image: true,
              max_kb: 2048,
              accept: ["image/png", "image/jpeg", "image/webp"],
            },
            { type: "textarea", name: "notes", label: "Lời dặn của bác sĩ", span: "full", rows: 2 },
          ],
        },
      ],
    },
    infolistEntryVisible: (entryName, record) => {
      if (entryName === "notes") return typeof record.notes === "string" && record.notes.trim().length > 0;
      return true;
    },
    infolist: {
      columns: 2,
      sections: [
        {
          title: "Chi tiết đơn thuốc",
          columns: 2,
          entries: [
            { type: "text", name: "code", label: "Mã đơn thuốc", mono: true, copyable: true },
            { type: "badge", name: "status", label: "Trạng thái", options: PRESCRIPTION_STATUS_BADGES },
            { type: "text", name: "patient.name", label: "Bệnh nhân" },
            { type: "text", name: "doctor.name", label: "Bác sĩ kê đơn" },
            { type: "date", name: "prescribed_at", label: "Thời điểm kê", format: "datetime" },
            { type: "number", name: "item_count", label: "Số khoản thuốc", suffix: "khoản" },
            { type: "money", name: "total_amount", label: "Tổng cộng tiền thuốc", currency: "VND", in_words: true },
            {
              type: "text",
              name: "guide_download",
              label: "Tờ hướng dẫn dùng thuốc",
              link: "download",
              placeholder: "Tải tờ hướng dẫn mẫu",
            },
            { type: "text", name: "diagnosis", label: "Chẩn đoán", span: "full" },
            { type: "text", name: "notes", label: "Lời dặn", span: "full" },
          ],
        },
      ],
    },
  },
];
