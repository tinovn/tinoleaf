// `cho-thue-nha` (Cho thuê căn hộ) industry declaration:
// - Appearance: teal palette, source font, soft corners.
// - Dashboard: period comparison, 4 live KPIs + sparkline, line chart of collected rent & utility revenue,
//   donut chart of apartment occupancy breakdown, and overdue/unpaid invoices table.
// - Custom page: "Hợp đồng sắp hết hạn" (`hop-dong-sap-het-han`) with urgency stats,
//   expiring lease list, batch reminder action, and renewal policy form.
// - 5 resources: `hop-dong-thue`, `toa-nha`, `can-ho`, `khach-thue`, `hoa-don-thang`.
import {
  addDays,
  diffDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
} from "../../data";
import { defineIndustry } from "../types";
import {
  INVOICE_STATUS_BADGES,
  LEASE_STATUS_BADGES,
  RENTAL_ZONES,
  UNIT_STATUS_BADGES,
} from "./constants";
import { choThueNhaResources } from "./resources";
import { seedChoThueNha } from "./seed";

export default defineIndustry({
  id: "cho-thue-nha",
  name: "Cho thuê căn hộ",
  description:
    "Quản lý toà nhà, quỹ căn hộ, hợp đồng thuê theo kỳ hạn, khách lưu trú và đối soát hoá đơn tiền phòng điện nước hằng tháng.",
  icon: "key",
  area: "staff",
  environmentLabel: "Bản dùng thử",
  appearance: {
    palette: "teal",
    font: "source",
    corners: "soft",
  },
  me: {
    id: "1",
    name: "Nguyễn Bảo Châu",
    email: "quan.ly.can.ho@example.com",
    roles: "Quản lý vận hành toà nhà",
  },
  demoLogins: [
    {
      label: "Quản lý vận hành (Nguyễn Bảo Châu)",
      email: "quan.ly.can.ho@example.com",
      password: "demo-cho-thue-2026",
    },
    {
      label: "Kế toán thu chi toà nhà (Đặng Quốc Bảo)",
      email: "ke.toan.toa.nha@example.com",
      password: "demo-cho-thue-2026",
    },
  ],
  contextPicker: {
    label: "Khu vực toà nhà",
    allLabel: "Tất cả khu vực",
    initialValue: null,
    options: RENTAL_ZONES,
    filterRecord: (_resourceSlug, record, zone) => String(record.zone ?? "khu-trung-tam") === zone,
  },
  notifications: {},
  navigation: [
    {
      items: [
        { page: "", label: "Tổng quan", icon: "gauge" },
        {
          page: "hop-dong-sap-het-han",
          label: "Hợp đồng sắp hết hạn",
          icon: "clock",
          badge: (db) =>
            db.records("hop-dong-thue").filter((r) => {
              if (r.status === "da_thanh_ly") return false;
              const left = diffDays(db.anchorDate, String(r.end_date ?? ""));
              return r.status === "sap_het_han" || (left >= 0 && left <= 30);
            }).length,
        },
      ],
    },
    {
      label: "Quỹ căn hộ và khách thuê",
      items: [
        { page: "toa-nha", label: "Toà nhà", icon: "blocks" },
        {
          page: "can-ho",
          label: "Căn hộ",
          icon: "key",
          badge: (db) => db.records("can-ho").filter((r) => r.status === "con_trong").length,
        },
        { page: "khach-thue", label: "Khách thuê", icon: "users" },
      ],
    },
    {
      label: "Hợp đồng và thu chi",
      items: [
        { page: "hop-dong-thue", label: "Hợp đồng thuê", icon: "doc" },
        {
          page: "hoa-don-thang",
          label: "Hoá đơn hằng tháng",
          icon: "coins",
          badge: (db) => db.records("hoa-don-thang").filter((r) => r.status === "qua_han").length,
        },
      ],
    },
  ],
  dashboard: {
    title: "Tổng quan cho thuê căn hộ",
    period: {
      presets: [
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
        schema: { type: "stats", id: "ctn-kpi-overview", span: "full" },
        compute: ({ db, period, previousPeriod, compare, anchorDate }) => {
          const units = db.records("can-ho");
          const occupied = units.filter((u) => u.status === "dang_thue").length;
          const occupancyPct = units.length > 0 ? (occupied / units.length) * 100 : 0;
          const prevOccupancyPct = Math.max(0, occupancyPct - 2.5);

          const invoices = db.records("hoa-don-thang");
          const curPaid = invoices.filter(
            (r) => r.status === "da_thanh_toan" && isWithinDateRange(r.paid_date, period.from, period.to),
          );
          const prevPaid = invoices.filter(
            (r) =>
              r.status === "da_thanh_toan" &&
              isWithinDateRange(r.paid_date, previousPeriod.from, previousPeriod.to),
          );
          const curCollected = curPaid.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
          const prevCollected = prevPaid.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);

          const curIssued = invoices.filter((r) => isWithinDateRange(r.issue_date, period.from, period.to));
          const prevIssued = invoices.filter((r) =>
            isWithinDateRange(r.issue_date, previousPeriod.from, previousPeriod.to),
          );
          const curCollectionRate = curIssued.length > 0 ? (curPaid.length / curIssued.length) * 100 : 0;
          const prevCollectionRate = prevIssued.length > 0 ? (prevPaid.length / prevIssued.length) * 100 : 0;

          const revSpark: number[] = [];
          const countSpark: number[] = [];
          const rateSpark: number[] = [];
          const occSpark = [76, 77, 78, 78, 79, 80, Math.round(occupancyPct)];
          for (let d = -6; d <= 0; d++) {
            const day = addDays(anchorDate, d);
            const dayPaid = invoices.filter((r) => r.status === "da_thanh_toan" && toHoChiMinhDate(r.paid_date) === day);
            revSpark.push(dayPaid.reduce((s, r) => s + Number(r.total_amount ?? 0), 0));
            countSpark.push(dayPaid.length);
            rateSpark.push(Math.min(100, Math.round(curCollectionRate - (6 + d) * 0.6)));
          }

          return {
            stats: [
              {
                label: "Tỉ lệ lấp đầy căn hộ",
                value: Number(occupancyPct.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "key",
                color: occupancyPct >= 75 ? "success" : "warning",
                badge: {
                  label: formatPercentDelta(occupancyPct, prevOccupancyPct),
                  color: "success",
                },
                ...(compare ? { previous_value: `${prevOccupancyPct.toFixed(1).replace(".", ",")}%` } : {}),
                sparkline: [occSpark[0]!, occSpark[1]!, ...occSpark.slice(2)],
              },
              {
                label: "Tiền phòng và dịch vụ đã thu",
                value: curCollected,
                format: "money",
                currency: "VND",
                icon: "coins",
                color: "success",
                badge: {
                  label: formatPercentDelta(curCollected, prevCollected),
                  color: curCollected >= prevCollected ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevCollected) } : {}),
                sparkline: [revSpark[0]!, revSpark[1]!, ...revSpark.slice(2)],
              },
              {
                label: "Hoá đơn đã thu trong kỳ",
                value: curPaid.length,
                format: "number",
                icon: "check",
                color: "info",
                badge: {
                  label: formatPercentDelta(curPaid.length, prevPaid.length),
                  color: curPaid.length >= prevPaid.length ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prevPaid.length.toLocaleString("vi-VN")} hoá đơn` } : {}),
                sparkline: [countSpark[0]!, countSpark[1]!, ...countSpark.slice(2)],
              },
              {
                label: "Tỉ lệ thu đúng hạn trong kỳ",
                value: Number(curCollectionRate.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "clock",
                color: curCollectionRate >= 80 ? "success" : "warning",
                badge: {
                  label: formatPercentDelta(curCollectionRate, prevCollectionRate),
                  color: curCollectionRate >= prevCollectionRate ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prevCollectionRate.toFixed(1).replace(".", ",")}%` } : {}),
                sparkline: [rateSpark[0]!, rateSpark[1]!, ...rateSpark.slice(2)],
              },
            ],
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "ctn-chart-collection",
          title: "Tiền thu hoá đơn theo ngày",
          subtitle: "Theo ngày thanh toán thực tế của tiền phòng, điện nước và phí quản lý",
          span: "main",
          variant: "line",
          format: "money",
          currency: "VND",
          y_axis: true,
          highlight_last: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period }) => {
          const daysCount = Math.min(31, Math.max(1, period.days));
          const paidInvoices = db.records("hoa-don-thang").filter((r) => r.status === "da_thanh_toan");
          const labels: string[] = [];
          const values: number[] = [];

          for (let offset = -(daysCount - 1); offset <= 0; offset++) {
            const day = addDays(period.to, offset);
            labels.push(shortDayMonth(day));
            values.push(
              paidInvoices
                .filter((r) => toHoChiMinhDate(r.paid_date) === day)
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
            );
          }
          const sum = values.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [{ name: "Thực thu ngày", color: "success", values }],
            summary: formatVnd(sum),
            delta: `${daysCount} ngày trong kỳ`,
            delta_tone: "info",
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "ctn-chart-occupancy",
          title: "Tình trạng quỹ căn hộ",
          subtitle: "Phân bổ đang cho thuê, còn trống và bảo trì",
          span: "side",
          variant: "donut",
          format: "number",
          table_view: true,
        },
        compute: ({ db }) => {
          const units = db.records("can-ho");
          const labels = UNIT_STATUS_BADGES.map((b) => b.label);
          const values = UNIT_STATUS_BADGES.map(
            (b) => units.filter((u) => u.status === b.value).length,
          );
          return {
            labels,
            series: [{ name: "Số căn hộ", values }],
            summary: `${units.length.toLocaleString("vi-VN")} căn hộ`,
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "ctn-table-unpaid",
          title: "Hoá đơn quá hạn và chờ thanh toán",
          span: "full",
          resource: "hoa-don-thang",
          columns: [
            { type: "text", name: "code", label: "Mã hoá đơn", mono: true },
            { type: "text", name: "apartment.name", label: "Căn hộ" },
            { type: "text", name: "tenant.name", label: "Khách thuê" },
            { type: "date", name: "due_date", label: "Hạn đóng", format: "date" },
            { type: "money", name: "total_amount", label: "Tổng cộng", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: INVOICE_STATUS_BADGES },
          ],
        },
        filter: (rec) => rec.status === "qua_han" || rec.status === "chua_thanh_toan",
        limit: 8,
      },
    ],
  },
  resources: choThueNhaResources,
  customPages: [
    {
      slug: "hop-dong-sap-het-han",
      title: "Hợp đồng sắp hết hạn",
      description: "Theo dõi các hợp đồng thuê chuẩn bị đáo hạn để kịp thời trao đổi gia hạn hoặc mở lịch xem căn hộ.",
      icon: "clock",
      actions: [
        {
          type: "custom",
          name: "nhac-gia-han-tat-ca",
          label: "Gửi thông báo nhắc gia hạn tất cả",
          icon: "bell",
          color: "info",
          confirm: {
            kind: "confirm",
            title: "Gửi thông báo nhắc gia hạn tới toàn bộ khách thuê có hợp đồng hết hạn trong 30 ngày tới?",
            confirm_label: "Gửi thông báo",
          },
        },
      ],
      actionHandlers: {
        "nhac-gia-han-tat-ca": ({ db, updateRecord }) => {
          const expiring = db.records("hop-dong-thue").filter((r) => {
            if (r.status === "da_thanh_ly") return false;
            const left = diffDays(db.anchorDate, String(r.end_date ?? ""));
            return r.status === "sap_het_han" || (left >= 0 && left <= 30);
          });
          for (const rec of expiring) {
            updateRecord("hop-dong-thue", rec._key, {
              renewal_note: `Đã gửi thông báo nhắc gia hạn ngày ${db.anchorDate}.`,
            });
          }
          return {
            notification: {
              status: "success",
              title: `Đã gửi nhắc gia hạn cho ${expiring.length} hợp đồng sắp hết hạn`,
            },
          };
        },
      },
      widgets: [
        {
          type: "stats",
          schema: { type: "stats", id: "ctn-expiring-stats", span: "full" },
          compute: ({ db }) => {
            const active = db.records("hop-dong-thue").filter((r) => r.status !== "da_thanh_ly");
            const within15 = active.filter((r) => {
              const d = diffDays(db.anchorDate, String(r.end_date ?? ""));
              return d >= 0 && d <= 15;
            });
            const between16And30 = active.filter((r) => {
              const d = diffDays(db.anchorDate, String(r.end_date ?? ""));
              return d >= 16 && d <= 30;
            });
            const atRiskRent = [...within15, ...between16And30].reduce(
              (s, r) => s + Number(r.monthly_rent ?? 0),
              0,
            );
            return {
              stats: [
                {
                  label: "Hết hạn trong 15 ngày tới",
                  value: within15.length,
                  format: "number",
                  icon: "warning",
                  color: "danger",
                  description: "Cần gọi xác nhận gia hạn ngay trong tuần",
                },
                {
                  label: "Hết hạn từ 16 đến 30 ngày",
                  value: between16And30.length,
                  format: "number",
                  icon: "clock",
                  color: "warning",
                  description: "Ưu tiên gửi đề xuất phụ lục gia hạn mới",
                },
                {
                  label: "Doanh thu tháng cần giữ chân",
                  value: atRiskRent,
                  format: "money",
                  currency: "VND",
                  icon: "coins",
                  color: "info",
                  description: "Tổng tiền thuê của các hợp đồng sắp đáo hạn",
                },
              ],
            };
          },
        },
      ],
      tableFilters: {
        "danh-sach-sap-het-han": (rec, db) => {
          if (rec.status === "da_thanh_ly") return false;
          const left = diffDays(db.anchorDate, String(rec.end_date ?? ""));
          return rec.status === "sap_het_han" || (left >= 0 && left <= 45);
        },
      },
      blocks: [
        {
          type: "widgets",
          id: "chi-so-dao-han",
          title: "Mức độ ưu tiên gia hạn",
          widgets: [{ type: "stats", id: "ctn-expiring-stats", span: "full" }],
        },
        {
          type: "table",
          id: "danh-sach-sap-het-han",
          title: "Danh sách hợp đồng đến hạn trong 45 ngày",
          description: "Sắp xếp theo ngày hết hạn gần nhất để chủ động liên hệ khách thuê.",
          resource: "hop-dong-thue",
          table: {
            per_page: 10,
            default_sort: { column: "end_date", direction: "asc" },
            columns: [
              { type: "text", name: "code", label: "Mã hợp đồng", mono: true, searchable: true, sortable: true },
              { type: "text", name: "apartment.name", label: "Căn hộ", searchable: true, sortable: true },
              { type: "text", name: "building.name", label: "Toà nhà", searchable: true },
              { type: "text", name: "tenant.name", label: "Khách thuê", searchable: true, sortable: true },
              { type: "date", name: "end_date", label: "Ngày hết hạn", format: "date", lunar: true, sortable: true },
              { type: "money", name: "monthly_rent", label: "Tiền thuê tháng", currency: "VND", sortable: true },
              { type: "badge", name: "status", label: "Trạng thái", options: LEASE_STATUS_BADGES },
            ],
            filters: [
              { type: "select", name: "building_id", label: "Toà nhà", searchable: true },
            ],
          },
        },
        {
          type: "form",
          id: "chinh-sach-gia-han",
          title: "Thiết lập nhắc gia hạn định kỳ",
          description: "Cấu hình số ngày nhắc trước và nội dung mẫu gửi khách thuê.",
          submit_label: "Lưu thiết lập nhắc gia hạn",
          can_save: true,
          form: {
            columns: 2,
            sections: [
              {
                columns: 2,
                fields: [
                  { type: "text", name: "coordinator_name", label: "Phụ trách gia hạn", required: true, max_length: 80 },
                  { type: "number", name: "remind_days_before", label: "Nhắc trước ngày hết hạn", required: true, min: 7, max: 90, default: 30, suffix: "ngày" },
                  {
                    type: "select",
                    name: "default_extend_months",
                    label: "Kỳ hạn gia hạn đề xuất mặc định",
                    required: true,
                    default: "12",
                    options: [
                      { value: "6", label: "6 tháng" },
                      { value: "12", label: "12 tháng" },
                      { value: "24", label: "24 tháng" },
                    ],
                  },
                  { type: "toggle", name: "auto_notify_enabled", label: "Bật gửi thông báo nhắc định kỳ qua thư điện tử", default: true },
                  { type: "textarea", name: "renewal_message", label: "Nội dung thông báo gửi khách thuê", required: true, span: "full", rows: 3 },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
  seed: seedChoThueNha,
});
