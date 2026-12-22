// `phong-kham` (Phòng khám đa khoa) industry declaration:
// - Dashboard with period comparison, 4 live KPIs + sparklines, AreaHero revenue chart, Donut specialty breakdown,
//   and upcoming appointments table.
// - Custom operational page "Lễ tân hôm nay" (`le-tan-hom-nay`) with live today stats, today's queue table, and
//   shift handover form.
// - 5 resources (`lich-hen`, `benh-nhan`, `bac-si`, `dich-vu`, `don-thuoc`).
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
} from "../../data";
import { defineIndustry } from "../types";
import { APPOINTMENT_STATUS_BADGES, phongKhamResources } from "./resources";
import { CLINIC_BRANCHES, CLINIC_SPECIALTIES, seedPhongKham } from "./seed";

export default defineIndustry({
  id: "phong-kham",
  name: "Phòng khám đa khoa",
  description:
    "Quản lý lịch hẹn theo khung giờ, hồ sơ bệnh nhân, bác sĩ chuyên khoa, danh mục dịch vụ và cấp phát đơn thuốc.",
  icon: "activity",
  area: "staff",
  environmentLabel: "Bản dùng thử",
  appearance: {
    palette: "teal",
    font: "nunito",
    corners: "round",
  },
  me: {
    id: "1",
    name: "BS. Trần Minh Khoa",
    email: "quan.ly.phong.kham@example.com",
    roles: "Điều hành phòng khám",
  },
  demoLogins: [
    {
      label: "Điều hành phòng khám (BS. Trần Minh Khoa)",
      email: "quan.ly.phong.kham@example.com",
      password: "demo-phong-kham-2026",
    },
    {
      label: "Trưởng quầy lễ tân (Nguyễn Minh Anh)",
      email: "le.tan.truong@example.com",
      password: "demo-phong-kham-2026",
    },
  ],
  contextPicker: {
    label: "Cơ sở khám",
    allLabel: "Tất cả cơ sở",
    initialValue: null,
    options: CLINIC_BRANCHES,
    filterRecord: (resourceSlug, record, branch) => {
      if (resourceSlug === "dich-vu") return true;
      return String(record.branch ?? "co-so-1") === branch;
    },
  },
  notifications: {},
  navigation: [
    {
      items: [
        { page: "", label: "Tổng quan", icon: "gauge" },
        {
          page: "le-tan-hom-nay",
          label: "Lễ tân hôm nay",
          icon: "clock",
          badge: (db) =>
            db
              .records("lich-hen")
              .filter(
                (r) =>
                  toHoChiMinhDate(r.scheduled_at) === db.anchorDate &&
                  (r.status === "cho_xac_nhan" || r.status === "dang_kham"),
              ).length,
        },
      ],
    },
    {
      label: "Tiếp đón và khám bệnh",
      items: [
        {
          page: "lich-hen",
          label: "Lịch hẹn",
          icon: "calendar",
          badge: (db) => db.records("lich-hen").filter((r) => r.status === "cho_xac_nhan").length,
        },
        { page: "benh-nhan", label: "Bệnh nhân", icon: "users" },
        {
          page: "don-thuoc",
          label: "Đơn thuốc",
          icon: "clipboard",
          badge: (db) => db.records("don-thuoc").filter((r) => r.status === "cho_cap_phat").length,
        },
      ],
    },
    {
      label: "Chuyên môn và danh mục",
      items: [
        { page: "bac-si", label: "Bác sĩ", icon: "user" },
        { page: "dich-vu", label: "Dịch vụ", icon: "layers" },
      ],
    },
  ],
  dashboard: {
    title: "Tổng quan phòng khám",
    period: {
      presets: [
        { value: "today", label: "Hôm nay" },
        { value: "7d", label: "7 ngày" },
        { value: "30d", label: "30 ngày" },
        { value: "quarter", label: "90 ngày" },
      ],
      default_period: "30d",
      allow_custom: true,
      allow_compare: true,
      default_compare: true,
      max_days: 365,
    },
    widgets: [
      {
        type: "stats",
        schema: { type: "stats", id: "pk-kpi-overview", span: "full" },
        compute: ({ db, period, previousPeriod, compare, anchorDate }) => {
          const appts = db.records("lich-hen");
          const rx = db.records("don-thuoc");

          const inCurAppts = appts.filter((r) => isWithinDateRange(r.scheduled_at, period.from, period.to));
          const inPrevAppts = appts.filter((r) =>
            isWithinDateRange(r.scheduled_at, previousPeriod.from, previousPeriod.to),
          );

          const curCompleted = inCurAppts.filter((r) => r.status === "hoan_tat");
          const prevCompleted = inPrevAppts.filter((r) => r.status === "hoan_tat");

          const curRx = rx.filter(
            (r) => r.status === "da_cap_phat" && isWithinDateRange(r.prescribed_at, period.from, period.to),
          );
          const prevRx = rx.filter(
            (r) =>
              r.status === "da_cap_phat" && isWithinDateRange(r.prescribed_at, previousPeriod.from, previousPeriod.to),
          );

          const curRevenue =
            curCompleted.reduce((s, r) => s + Number(r.fee ?? 0), 0) +
            curRx.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
          const prevRevenue =
            prevCompleted.reduce((s, r) => s + Number(r.fee ?? 0), 0) +
            prevRx.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);

          const curRate = inCurAppts.length > 0 ? (curCompleted.length / inCurAppts.length) * 100 : 0;
          const prevRate = inPrevAppts.length > 0 ? (prevCompleted.length / inPrevAppts.length) * 100 : 0;

          // Build 7-point daily trend sparklines ending on anchorDate.
          const apptSpark: number[] = [];
          const revSpark: number[] = [];
          for (let d = -6; d <= 0; d++) {
            const day = addDays(anchorDate, d);
            const dayAppts = appts.filter((r) => toHoChiMinhDate(r.scheduled_at) === day);
            apptSpark.push(dayAppts.length);
            const dayRev =
              dayAppts
                .filter((r) => r.status === "hoan_tat")
                .reduce((s, r) => s + Number(r.fee ?? 0), 0) +
              rx
                .filter((r) => r.status === "da_cap_phat" && toHoChiMinhDate(r.prescribed_at) === day)
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
            revSpark.push(dayRev);
          }

          return {
            stats: [
              {
                label: "Tổng lịch hẹn trong kỳ",
                value: inCurAppts.length,
                format: "number",
                icon: "calendar",
                color: "info",
                badge: {
                  label: formatPercentDelta(inCurAppts.length, inPrevAppts.length),
                  color: inCurAppts.length >= inPrevAppts.length ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${inPrevAppts.length.toLocaleString("vi-VN")} lịch` } : {}),
                sparkline: [apptSpark[0]!, apptSpark[1]!, ...apptSpark.slice(2)],
              },
              {
                label: "Doanh thu khám và thuốc",
                value: curRevenue,
                format: "money",
                currency: "VND",
                icon: "coins",
                color: "success",
                badge: {
                  label: formatPercentDelta(curRevenue, prevRevenue),
                  color: curRevenue >= prevRevenue ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevRevenue) } : {}),
                sparkline: [revSpark[0]!, revSpark[1]!, ...revSpark.slice(2)],
              },
              {
                label: "Đơn thuốc đã cấp phát",
                value: curRx.length,
                format: "number",
                icon: "clipboard",
                color: "info",
                ...(compare ? { previous_value: `${prevRx.length.toLocaleString("vi-VN")} đơn` } : {}),
              },
              {
                label: "Tỉ lệ hoàn tất lịch khám",
                value: Number(curRate.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "check",
                color: curRate >= 70 ? "success" : "warning",
                ...(compare ? { previous_value: `${prevRate.toFixed(1).replace(".", ",")}%` } : {}),
              },
            ],
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "pk-chart-revenue",
          title: "Doanh thu khám và đơn thuốc theo ngày",
          subtitle: "Cộng trực tiếp từ các buổi khám hoàn tất và đơn thuốc đã cấp phát",
          span: "main",
          variant: "area_hero",
          format: "money",
          currency: "VND",
          y_axis: true,
          highlight_last: true,
          table_view: true,
          csv_download: true,
          ranges: [
            { key: "7d", label: "7 ngày" },
            { key: "14d", label: "14 ngày" },
            { key: "30d", label: "30 ngày" },
          ],
          default_range: "14d",
        },
        compute: ({ db, range, anchorDate }) => {
          const daysCount = range === "7d" ? 7 : range === "30d" ? 30 : 14;
          const appts = db.records("lich-hen").filter((r) => r.status === "hoan_tat");
          const rx = db.records("don-thuoc").filter((r) => r.status === "da_cap_phat");

          const labels: string[] = [];
          const values: number[] = [];
          for (let offset = -(daysCount - 1); offset <= 0; offset++) {
            const day = addDays(anchorDate, offset);
            labels.push(shortDayMonth(day));
            const daySum =
              appts
                .filter((r) => toHoChiMinhDate(r.scheduled_at) === day)
                .reduce((s, r) => s + Number(r.fee ?? 0), 0) +
              rx
                .filter((r) => toHoChiMinhDate(r.prescribed_at) === day)
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
            values.push(daySum);
          }
          const total = values.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [{ name: "Doanh thu ngày", color: "success", values }],
            summary: formatVnd(total),
            delta: `${daysCount} ngày gần nhất`,
            delta_tone: "info",
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "pk-chart-specialty",
          title: "Lượt hẹn theo chuyên khoa",
          subtitle: "Phân bổ nhu cầu khám trong kỳ đang xem",
          span: "side",
          variant: "donut",
          format: "number",
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period }) => {
          const appts = db
            .records("lich-hen")
            .filter((r) => isWithinDateRange(r.scheduled_at, period.from, period.to));
          const labels = CLINIC_SPECIALTIES.map((s) => s.label);
          const values = CLINIC_SPECIALTIES.map(
            (s) => appts.filter((r) => r.specialty === s.value).length,
          );
          return {
            labels,
            series: [{ name: "Số lịch hẹn", values }],
            summary: `${appts.length.toLocaleString("vi-VN")} lịch`,
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "pk-table-today",
          title: "Lịch hẹn cần tiếp đón hôm nay",
          span: "full",
          resource: "lich-hen",
          columns: [
            { type: "text", name: "code", label: "Mã lịch", mono: true },
            { type: "text", name: "patient.name", label: "Bệnh nhân" },
            { type: "text", name: "doctor.name", label: "Bác sĩ" },
            { type: "date", name: "scheduled_at", label: "Giờ hẹn", format: "datetime" },
            { type: "text", name: "room", label: "Phòng" },
            { type: "badge", name: "status", label: "Trạng thái", options: APPOINTMENT_STATUS_BADGES },
          ],
        },
        filter: (rec, db) => toHoChiMinhDate(rec.scheduled_at) === db.anchorDate,
        limit: 8,
      },
    ],
  },
  resources: phongKhamResources,
  customPages: [
    {
      slug: "le-tan-hom-nay",
      title: "Lễ tân hôm nay",
      description: "Theo dõi hàng chờ tiếp đón trong ngày, điều phối phòng khám và ghi nhận bàn giao ca trực.",
      icon: "clock",
      actions: [
        {
          type: "custom",
          name: "xac-nhan-tat-ca-hom-nay",
          label: "Xác nhận tất cả lịch chờ hôm nay",
          icon: "check",
          color: "info",
          confirm: {
            kind: "confirm",
            title: "Xác nhận toàn bộ lịch hẹn đang chờ của ngày hôm nay?",
            confirm_label: "Xác nhận ngay",
          },
        },
      ],
      actionHandlers: {
        "xac-nhan-tat-ca-hom-nay": ({ db, updateRecord }) => {
          const waiting = db
            .records("lich-hen")
            .filter((r) => toHoChiMinhDate(r.scheduled_at) === db.anchorDate && r.status === "cho_xac_nhan");
          for (const rec of waiting) {
            updateRecord("lich-hen", rec._key, { status: "da_xac_nhan" });
          }
          return {
            notification: {
              status: "success",
              title: `Đã xác nhận ${waiting.length} lịch hẹn của hôm nay`,
            },
          };
        },
      },
      widgets: [
        {
          type: "stats",
          schema: { type: "stats", id: "pk-reception-stats", span: "full" },
          compute: ({ db }) => {
            const todayAppts = db
              .records("lich-hen")
              .filter((r) => toHoChiMinhDate(r.scheduled_at) === db.anchorDate);
            const waiting = todayAppts.filter((r) => r.status === "cho_xac_nhan" || r.status === "da_xac_nhan").length;
            const inRoom = todayAppts.filter((r) => r.status === "dang_kham").length;
            const finished = todayAppts.filter((r) => r.status === "hoan_tat").length;
            return {
              stats: [
                { label: "Khách chờ vào khám", value: waiting, format: "number", icon: "clock", color: "warning" },
                { label: "Đang trong phòng khám", value: inRoom, format: "number", icon: "activity", color: "info" },
                { label: "Đã hoàn tất hôm nay", value: finished, format: "number", icon: "check", color: "success" },
              ],
            };
          },
        },
      ],
      tableFilters: {
        "hang-cho-hom-nay": (rec, db) => toHoChiMinhDate(rec.scheduled_at) === db.anchorDate,
      },
      blocks: [
        {
          type: "widgets",
          id: "chi-so-quay-le-tan",
          title: "Tình hình tiếp đón trực tiếp",
          widgets: [{ type: "stats", id: "pk-reception-stats", span: "full" }],
        },
        {
          type: "table",
          id: "hang-cho-hom-nay",
          title: "Danh sách lịch hẹn trong ngày",
          description: "Tìm nhanh bệnh nhân vừa đến quầy và lọc theo trạng thái khám.",
          resource: "lich-hen",
          table: {
            per_page: 10,
            columns: [
              { type: "text", name: "code", label: "Mã lịch", mono: true, searchable: true, sortable: true },
              { type: "text", name: "patient.name", label: "Bệnh nhân", searchable: true, sortable: true },
              { type: "text", name: "doctor.name", label: "Bác sĩ", searchable: true },
              { type: "date", name: "scheduled_at", label: "Giờ hẹn", format: "datetime", sortable: true },
              { type: "text", name: "room", label: "Phòng" },
              { type: "badge", name: "status", label: "Trạng thái", options: APPOINTMENT_STATUS_BADGES },
            ],
            filters: [
              {
                type: "select",
                name: "status",
                label: "Trạng thái",
                display: "chips",
                options: APPOINTMENT_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
              },
            ],
          },
        },
        {
          type: "form",
          id: "ban-giao-ca",
          title: "Sổ bàn giao quầy lễ tân",
          description: "Ghi chú nhanh cho nhân sự ca trực kế tiếp.",
          submit_label: "Lưu bàn giao ca",
          can_save: true,
          form: {
            columns: 2,
            sections: [
              {
                columns: 2,
                fields: [
                  { type: "text", name: "handover_staff", label: "Nhân sự trực quầy", required: true, max_length: 80 },
                  {
                    type: "select",
                    name: "priority_level",
                    label: "Mức độ lưu ý",
                    required: true,
                    default: "binh_thuong",
                    options: [
                      { value: "binh_thuong", label: "Vận hành bình thường" },
                      { value: "dong_khach", label: "Đông khách khung giờ cao điểm" },
                      { value: "can_chu_y", label: "Có hồ sơ cần theo dõi sát" },
                    ],
                  },
                  { type: "toggle", name: "desk_open", label: "Đang mở quầy tiếp đón trực tiếp", default: true },
                  { type: "textarea", name: "shift_note", label: "Nội dung bàn giao", required: true, span: "full", rows: 3 },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
  seed: seedPhongKham,
});
