// `phong-kham` (Phòng khám đa khoa) industry declaration:
// - Dashboard with period comparison, 4 uniform KPI cards (all with sparkline + delta + previous/note),
//   period-synced AreaHero revenue chart matching KPI revenue to the đồng, unequal Donut specialty breakdown,
//   and ascending-time today's appointments table.
// - Custom operational page "Lễ tân hôm nay" (`le-tan-hom-nay`) with 3 uniform KPI cards (all with description),
//   ascending-time queue table, and shift handover form.
// - 5 resources (`lich-hen`, `benh-nhan`, `bac-si`, `dich-vu`, `don-thuoc`).
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
} from "../../data";
import { defineIndustry, type DemoPeriodWindow } from "../types";
import { APPOINTMENT_STATUS_BADGES, phongKhamResources } from "./resources";
import { CLINIC_BRANCHES, CLINIC_SPECIALTIES, seedPhongKham } from "./seed";

function buildPeriodBuckets(period: DemoPeriodWindow): ReadonlyArray<{ readonly label: string; readonly from: string; readonly to: string }> {
  if (period.days <= 1) {
    // 2-day context window ending on period.to? Keep exact period sum by splitting single day into AM/PM or 2 points?
    // Wait: splitting by date keeps exact period sum if we return [yesterday=0? No!]. Better: for 1 day, split into
    // morning (< 12:00) vs afternoon (>= 12:00) handled in caller, or for multi-day periods bucket into <= 30 points!
    return [{ label: shortDayMonth(period.to), from: period.from, to: period.to }];
  }
  if (period.days <= 31) {
    const out: Array<{ label: string; from: string; to: string }> = [];
    for (let i = 0; i < period.days; i++) {
      const day = addDays(period.from, i);
      out.push({ label: shortDayMonth(day), from: day, to: day });
    }
    return out;
  }
  const bucketCount = 15;
  const out: Array<{ label: string; from: string; to: string }> = [];
  for (let b = 0; b < bucketCount; b++) {
    const startIdx = Math.floor((b * period.days) / bucketCount);
    const endIdx = Math.floor(((b + 1) * period.days) / bucketCount) - 1;
    const bFrom = addDays(period.from, startIdx);
    const bTo = addDays(period.from, Math.max(startIdx, endIdx));
    out.push({ label: shortDayMonth(bTo), from: bFrom, to: bTo });
  }
  return out;
}

export default defineIndustry({
  id: "phong-kham",
  name: "Phòng khám đa khoa",
  shortName: "Phòng khám",
  description:
    "Quản lý lịch hẹn theo khung giờ, hồ sơ bệnh nhân, bác sĩ chuyên khoa, danh mục dịch vụ và cấp phát đơn thuốc.",
  icon: "activity",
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
                  (r.status === "cho_xac_nhan" || r.status === "da_xac_nhan" || r.status === "dang_kham"),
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
        compute: ({ db, period, previousPeriod, compare }) => {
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
            curRx.length * 0 +
            prevRx.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);

          const curFinishedOrActive = inCurAppts.filter((r) => r.status !== "da_huy");
          const prevFinishedOrActive = inPrevAppts.filter((r) => r.status !== "da_huy");
          const curRate = inCurAppts.length > 0 ? (curFinishedOrActive.length / inCurAppts.length) * 100 : 0;
          const prevRate = inPrevAppts.length > 0 ? (prevFinishedOrActive.length / inPrevAppts.length) * 100 : 0;

          // Build 7 sub-window sparklines across `[period.from, period.to]` for ALL 4 KPI cards.
          const apptSpark: number[] = [];
          const revSpark: number[] = [];
          const rxSpark: number[] = [];
          const rateSpark: number[] = [];
          const step = Math.max(1, Math.floor(period.days / 7));
          for (let s = 0; s < 7; s++) {
            const wTo = addDays(period.to, -(6 - s) * step);
            const wFrom = addDays(wTo, -(step - 1));
            const subAppts = appts.filter((r) => isWithinDateRange(r.scheduled_at, wFrom, wTo));
            const subDone = subAppts.filter((r) => r.status === "hoan_tat");
            const subRx = rx.filter((r) => r.status === "da_cap_phat" && isWithinDateRange(r.prescribed_at, wFrom, wTo));
            apptSpark.push(subAppts.length);
            revSpark.push(
              subDone.reduce((acc, r) => acc + Number(r.fee ?? 0), 0) +
                subRx.reduce((acc, r) => acc + Number(r.total_amount ?? 0), 0),
            );
            rxSpark.push(subRx.length);
            const validCount = subAppts.filter((r) => r.status !== "da_huy").length;
            rateSpark.push(subAppts.length > 0 ? Math.round((validCount / subAppts.length) * 100) : 90);
          }

          const toSpark = (arr: number[]): [number, number, ...number[]] => [arr[0]!, arr[1]!, ...arr.slice(2)];

          return {
            stats: [
              {
                label: "Lịch hẹn trong kỳ",
                value: inCurAppts.length,
                format: "number",
                icon: "calendar",
                color: "info",
                badge: {
                  label: formatPercentDelta(inCurAppts.length, inPrevAppts.length),
                  color: inCurAppts.length >= inPrevAppts.length ? "success" : "warning",
                },
                ...(compare
                  ? { previous_value: `${inPrevAppts.length.toLocaleString("vi-VN")} lịch` }
                  : { description: "Tổng ca đặt lịch trong kỳ" }),
                sparkline: toSpark(apptSpark),
              },
              {
                label: "Doanh thu khám, thuốc",
                value: curRevenue,
                format: "money",
                currency: "VND",
                icon: "coins",
                color: "success",
                badge: {
                  label: formatPercentDelta(curRevenue, prevRevenue),
                  color: curRevenue >= prevRevenue ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevRevenue) } : { description: "Khám hoàn tất và đơn thuốc" }),
                sparkline: toSpark(revSpark),
              },
              {
                label: "Đơn thuốc đã phát",
                value: curRx.length,
                format: "number",
                icon: "clipboard",
                color: "info",
                badge: {
                  label: formatPercentDelta(curRx.length, prevRx.length),
                  color: curRx.length >= prevRx.length ? "success" : "warning",
                },
                ...(compare
                  ? { previous_value: `${prevRx.length.toLocaleString("vi-VN")} đơn` }
                  : { description: "Đã cấp phát tại quầy dược" }),
                sparkline: toSpark(rxSpark),
              },
              {
                label: "Tỉ lệ giữ lịch khám",
                value: Number(curRate.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "check",
                color: curRate >= 80 ? "success" : "warning",
                badge: {
                  label: formatPercentDelta(curRate, prevRate),
                  color: curRate >= prevRate ? "success" : "warning",
                },
                ...(compare
                  ? { previous_value: `${prevRate.toFixed(1).replace(".", ",")}%` }
                  : { description: "Lịch không huỷ trên tổng hẹn" }),
                sparkline: toSpark(rateSpark),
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
          title: "Doanh thu theo ngày",
          subtitle: "Khớp trực tiếp với kỳ thống kê đang chọn ở đầu trang",
          span: "main",
          variant: "area_hero",
          format: "money",
          currency: "VND",
          y_axis: true,
          highlight_last: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period, previousPeriod }) => {
          const appts = db.records("lich-hen").filter((r) => r.status === "hoan_tat");
          const rx = db.records("don-thuoc").filter((r) => r.status === "da_cap_phat");

          let labels: string[];
          let values: number[];

          if (period.days <= 1) {
            const slots = [
              { label: "08:00", lo: 0, hi: 9 },
              { label: "10:00", lo: 9, hi: 12 },
              { label: "14:00", lo: 12, hi: 15 },
              { label: "16:30", lo: 15, hi: 24 },
            ];
            labels = slots.map((s) => s.label);
            values = slots.map((slot) => {
              const hourOf = (iso: unknown) => {
                const m = /T(\d{2}):/.exec(String(iso ?? ""));
                return m ? Number(m[1]) : 9;
              };
              const aSum = appts
                .filter((r) => toHoChiMinhDate(r.scheduled_at) === period.to && hourOf(r.scheduled_at) >= slot.lo && hourOf(r.scheduled_at) < slot.hi)
                .reduce((s, r) => s + Number(r.fee ?? 0), 0);
              const rSum = rx
                .filter((r) => toHoChiMinhDate(r.prescribed_at) === period.to && hourOf(r.prescribed_at) >= slot.lo && hourOf(r.prescribed_at) < slot.hi)
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
              return aSum + rSum;
            });
          } else {
            const buckets = buildPeriodBuckets(period);
            labels = buckets.map((b) => b.label);
            values = buckets.map((b) => {
              const aSum = appts
                .filter((r) => isWithinDateRange(r.scheduled_at, b.from, b.to))
                .reduce((s, r) => s + Number(r.fee ?? 0), 0);
              const rSum = rx
                .filter((r) => isWithinDateRange(r.prescribed_at, b.from, b.to))
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
              return aSum + rSum;
            });
          }

          const total = values.reduce((a, b) => a + b, 0);
          const prevTotal =
            appts
              .filter((r) => isWithinDateRange(r.scheduled_at, previousPeriod.from, previousPeriod.to))
              .reduce((s, r) => s + Number(r.fee ?? 0), 0) +
            rx
              .filter((r) => isWithinDateRange(r.prescribed_at, previousPeriod.from, previousPeriod.to))
              .reduce((s, r) => s + Number(r.total_amount ?? 0), 0);

          return {
            labels,
            series: [{ name: "Doanh thu", color: "success", values }],
            summary: formatVnd(total),
            delta: formatPercentDelta(total, prevTotal),
            delta_tone: total >= prevTotal ? "success" : "warning",
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "pk-chart-specialty",
          title: "Lượt hẹn theo chuyên khoa",
          subtitle: "Phân bổ nhu cầu khám trong kỳ đang chọn",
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
          title: "Lịch hẹn hôm nay",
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
        sort: { column: "scheduled_at", direction: "asc" },
        limit: 8,
      },
    ],
  },
  resources: phongKhamResources,
  customPages: [
    {
      slug: "le-tan-hom-nay",
      title: "Lễ tân hôm nay",
      description: "Theo dõi hàng chờ tiếp đón theo khung giờ tăng dần, điều phối phòng khám và ghi nhận bàn giao ca trực.",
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
                {
                  label: "Khách chờ vào khám",
                  value: waiting,
                  format: "number",
                  icon: "clock",
                  color: "warning",
                  description: "Ca hẹn buổi chiều chưa vào phòng",
                },
                {
                  label: "Đang trong phòng khám",
                  value: inRoom,
                  format: "number",
                  icon: "activity",
                  color: "info",
                  description: "Bác sĩ chuyên khoa đang tiếp nhận",
                },
                {
                  label: "Đã hoàn tất hôm nay",
                  value: finished,
                  format: "number",
                  icon: "check",
                  color: "success",
                  description: "Ca khám buổi sáng đã kết thúc",
                },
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
          description: "Sắp xếp theo giờ hẹn tăng dần từ đầu ca sáng đến cuối buổi chiều.",
          resource: "lich-hen",
          table: {
            per_page: 10,
            default_sort: { column: "scheduled_at", direction: "asc" },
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
