// `gara` (Gara ô tô) industry declaration:
// - Appearance: amber palette, plex font, soft corners.
// - Dashboard: period comparison, 4 live KPIs + sparklines, area_hero daily repair revenue chart,
//   bar revenue breakdown by service group, and live in-workshop repair queue table.
// - Custom page: "Xe đang sửa" (`xe-dang-sua`) with live bay counts, in-workshop queue table,
//   low-stock spare parts table, and daily workshop bay log form.
// - 5 resources: `phieu-sua-chua`, `xe-khach`, `phu-tung`, `tho-sua`, `lich-hen-gara`.
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
} from "../../data";
import { defineIndustry } from "../types";
import {
  GARAGE_WORKSHOPS,
  PART_CATEGORY_BADGES,
  REPAIR_STATUS_BADGES,
  REPAIR_STATUS_CHOICES,
  SERVICE_GROUP_BADGES,
  STOCK_STATUS_BADGES,
} from "./constants";
import { garaResources } from "./resources";
import { seedGara } from "./seed";

export default defineIndustry({
  id: "gara",
  name: "Gara ô tô",
  description:
    "Điều phối phiếu sửa chữa theo cầu nâng, hồ sơ xe của khách, tồn kho phụ tùng, đội ngũ thợ kỹ thuật và lịch hẹn bảo dưỡng.",
  icon: "gear",
  area: "staff",
  environmentLabel: "Bản dùng thử",
  appearance: {
    palette: "amber",
    font: "plex",
    corners: "soft",
  },
  me: {
    id: "1",
    name: "Hoàng Văn Hùng",
    email: "co.van.dich.vu.gara@example.com",
    roles: "Quản đốc xưởng dịch vụ",
  },
  demoLogins: [
    {
      label: "Quản đốc xưởng (Hoàng Văn Hùng)",
      email: "co.van.dich.vu.gara@example.com",
      password: "demo-gara-2026",
    },
    {
      label: "Thủ kho phụ tùng (Bùi Minh Khoa)",
      email: "kho.phu.tung.gara@example.com",
      password: "demo-gara-2026",
    },
  ],
  contextPicker: {
    label: "Xưởng dịch vụ",
    allLabel: "Tất cả xưởng",
    initialValue: null,
    options: GARAGE_WORKSHOPS,
    filterRecord: (resourceSlug, record, workshop) => {
      if (resourceSlug === "phu-tung") return true;
      return String(record.workshop ?? "xuong-bac") === workshop;
    },
  },
  notifications: {},
  navigation: [
    {
      items: [
        { page: "", label: "Tổng quan", icon: "gauge" },
        {
          page: "xe-dang-sua",
          label: "Xe đang sửa",
          icon: "gear",
          badge: (db) =>
            db
              .records("phieu-sua-chua")
              .filter(
                (r) =>
                  r.status === "tiep_nhan" ||
                  r.status === "chan_doan" ||
                  r.status === "dang_sua" ||
                  r.status === "cho_giao",
              ).length,
        },
      ],
    },
    {
      label: "Tiếp nhận và sửa chữa",
      items: [
        {
          page: "phieu-sua-chua",
          label: "Phiếu sửa chữa",
          icon: "clipboard",
          badge: (db) => db.records("phieu-sua-chua").filter((r) => r.status === "dang_sua").length,
        },
        { page: "xe-khach", label: "Xe của khách", icon: "cube" },
        {
          page: "lich-hen-gara",
          label: "Lịch hẹn",
          icon: "calendar",
          badge: (db) => db.records("lich-hen-gara").filter((r) => r.status === "cho_tiep_nhan").length,
        },
      ],
    },
    {
      label: "Kho vật tư và kỹ thuật",
      items: [
        {
          page: "phu-tung",
          label: "Phụ tùng",
          icon: "layers",
          badge: (db) =>
            db.records("phu-tung").filter((r) => Number(r.stock_qty ?? 0) <= Number(r.min_stock ?? 0)).length,
        },
        { page: "tho-sua", label: "Thợ", icon: "user" },
      ],
    },
  ],
  dashboard: {
    title: "Tổng quan gara ô tô",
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
        schema: { type: "stats", id: "gara-kpi-overview", span: "full" },
        compute: ({ db, period, previousPeriod, compare, anchorDate }) => {
          const orders = db.records("phieu-sua-chua");
          const curInPeriod = orders.filter(
            (r) => r.status !== "da_huy" && isWithinDateRange(r.received_at, period.from, period.to),
          );
          const prevInPeriod = orders.filter(
            (r) => r.status !== "da_huy" && isWithinDateRange(r.received_at, previousPeriod.from, previousPeriod.to),
          );
          const curDone = curInPeriod.filter((r) => r.status === "da_ban_giao");
          const prevDone = prevInPeriod.filter((r) => r.status === "da_ban_giao");

          const curRev = curDone.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
          const prevRev = prevDone.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
          const curAvg = curDone.length > 0 ? Math.round(curRev / curDone.length) : 0;
          const prevAvg = prevDone.length > 0 ? Math.round(prevRev / prevDone.length) : 0;

          const revSpark: number[] = [];
          const doneSpark: number[] = [];
          const avgSpark: number[] = [];
          const intakeSpark: number[] = [];
          for (let d = -6; d <= 0; d++) {
            const day = addDays(anchorDate, d);
            const dayAll = orders.filter((r) => r.status !== "da_huy" && toHoChiMinhDate(r.received_at) === day);
            const dayDone = dayAll.filter((r) => r.status === "da_ban_giao");
            const dayRev = dayDone.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
            intakeSpark.push(dayAll.length);
            doneSpark.push(dayDone.length);
            revSpark.push(dayRev);
            avgSpark.push(dayDone.length > 0 ? Math.round(dayRev / dayDone.length) : curAvg);
          }

          return {
            stats: [
              {
                label: "Doanh thu sửa chữa trong kỳ",
                value: curRev,
                format: "money",
                currency: "VND",
                icon: "coins",
                color: "success",
                badge: {
                  label: formatPercentDelta(curRev, prevRev),
                  color: curRev >= prevRev ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevRev) } : {}),
                sparkline: [revSpark[0]!, revSpark[1]!, ...revSpark.slice(2)],
              },
              {
                label: "Phiếu đã bàn giao trong kỳ",
                value: curDone.length,
                format: "number",
                icon: "check",
                color: "info",
                badge: {
                  label: formatPercentDelta(curDone.length, prevDone.length),
                  color: curDone.length >= prevDone.length ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prevDone.length.toLocaleString("vi-VN")} phiếu` } : {}),
                sparkline: [doneSpark[0]!, doneSpark[1]!, ...doneSpark.slice(2)],
              },
              {
                label: "Giá trị bình quân mỗi phiếu",
                value: curAvg,
                format: "money",
                currency: "VND",
                icon: "bars",
                color: "warning",
                badge: {
                  label: formatPercentDelta(curAvg, prevAvg),
                  color: curAvg >= prevAvg ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevAvg) } : {}),
                sparkline: [avgSpark[0]!, avgSpark[1]!, ...avgSpark.slice(2)],
              },
              {
                label: "Lượt tiếp nhận xưởng trong kỳ",
                value: curInPeriod.length,
                format: "number",
                icon: "gear",
                color: "info",
                badge: {
                  label: formatPercentDelta(curInPeriod.length, prevInPeriod.length),
                  color: curInPeriod.length >= prevInPeriod.length ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prevInPeriod.length.toLocaleString("vi-VN")} lượt` } : {}),
                sparkline: [intakeSpark[0]!, intakeSpark[1]!, ...intakeSpark.slice(2)],
              },
            ],
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "gara-chart-revenue",
          title: "Doanh thu xưởng theo ngày",
          subtitle: "Tổng hợp từ các phiếu sửa chữa đã bàn giao xe cho khách",
          span: "main",
          variant: "area_hero",
          format: "money",
          currency: "VND",
          y_axis: true,
          highlight_last: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period }) => {
          const daysCount = Math.min(31, Math.max(1, period.days));
          const doneOrders = db.records("phieu-sua-chua").filter((r) => r.status === "da_ban_giao");
          const labels: string[] = [];
          const values: number[] = [];

          for (let offset = -(daysCount - 1); offset <= 0; offset++) {
            const day = addDays(period.to, offset);
            labels.push(shortDayMonth(day));
            values.push(
              doneOrders
                .filter((r) => toHoChiMinhDate(r.received_at) === day)
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
            );
          }
          const sum = values.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [{ name: "Doanh thu xưởng", color: "warning", values }],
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
          id: "gara-chart-service-groups",
          title: "Doanh thu theo nhóm việc",
          subtitle: "Bảo dưỡng, máy gầm, điện lạnh và đồng sơn",
          span: "side",
          variant: "bar",
          format: "money",
          currency: "VND",
          y_axis: true,
          table_view: true,
        },
        compute: ({ db, period }) => {
          const orders = db
            .records("phieu-sua-chua")
            .filter((r) => r.status !== "da_huy" && isWithinDateRange(r.received_at, period.from, period.to));
          const shortGroupLabels: Record<string, string> = {
            bao_duong: "Bảo dưỡng",
            may_gam: "Máy gầm",
            dien_lanh: "Điện lạnh",
            dong_son: "Đồng sơn",
          };
          const labels = SERVICE_GROUP_BADGES.map((b) => shortGroupLabels[b.value] ?? b.label);
          const values = SERVICE_GROUP_BADGES.map((b) =>
            orders
              .filter((r) => r.service_group === b.value)
              .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
          );
          const total = values.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [{ name: "Doanh thu nhóm", color: "info", values }],
            summary: formatVnd(total),
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "gara-table-active-bays",
          title: "Xe đang sửa chữa trên các cầu nâng",
          span: "full",
          resource: "phieu-sua-chua",
          columns: [
            { type: "text", name: "code", label: "Mã phiếu", mono: true },
            { type: "text", name: "vehicle.plate", label: "Biển số mẫu", mono: true },
            { type: "text", name: "mechanic.name", label: "Thợ phụ trách" },
            { type: "text", name: "bay_name", label: "Cầu nâng" },
            { type: "date", name: "promised_at", label: "Hẹn giao", format: "datetime" },
            { type: "money", name: "total_amount", label: "Chi phí", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: REPAIR_STATUS_BADGES },
          ],
        },
        filter: (rec) =>
          rec.status === "tiep_nhan" || rec.status === "chan_doan" || rec.status === "dang_sua" || rec.status === "cho_giao",
        sort: { column: "promised_at", direction: "asc" },
        limit: 8,
      },
    ],
  },
  resources: garaResources,
  customPages: [
    {
      slug: "xe-dang-sua",
      title: "Xe đang sửa",
      description: "Theo dõi tiến độ sửa chữa theo từng cầu nâng, kiểm tra phụ tùng sắp hết và ghi sổ điều phối ca xưởng.",
      icon: "gear",
      actions: [
        {
          type: "custom",
          name: "nghiem-thu-xe-dang-sua",
          label: "Chuyển xe đang sửa sang chờ bàn giao",
          icon: "check",
          color: "success",
          confirm: {
            kind: "confirm",
            title: "Đánh dấu hoàn tất kỹ thuật cho các xe đang sửa đã nghiệm thu?",
            confirm_label: "Chuyển chờ giao xe",
          },
        },
      ],
      actionHandlers: {
        "nghiem-thu-xe-dang-sua": ({ db, updateRecord }) => {
          const repairing = db.records("phieu-sua-chua").filter((r) => r.status === "dang_sua");
          for (const rec of repairing) {
            updateRecord("phieu-sua-chua", rec._key, { status: "cho_giao" });
          }
          return {
            notification: {
              status: "success",
              title: `Đã chuyển ${repairing.length} xe sang trạng thái chờ bàn giao`,
            },
          };
        },
      },
      widgets: [
        {
          type: "stats",
          schema: { type: "stats", id: "gara-bay-stats", span: "full" },
          compute: ({ db }) => {
            const orders = db.records("phieu-sua-chua");
            const diagnosing = orders.filter((r) => r.status === "tiep_nhan" || r.status === "chan_doan").length;
            const repairing = orders.filter((r) => r.status === "dang_sua").length;
            const ready = orders.filter((r) => r.status === "cho_giao").length;
            return {
              stats: [
                {
                  label: "Đang tiếp nhận và chẩn đoán",
                  value: diagnosing,
                  format: "number",
                  icon: "clock",
                  color: "info",
                  description: "Đang kiểm tra lỗi và lập dự toán",
                },
                {
                  label: "Đang sửa trên cầu nâng",
                  value: repairing,
                  format: "number",
                  icon: "gear",
                  color: "warning",
                  description: "Đang thay phụ tùng và căn chỉnh kỹ thuật",
                },
                {
                  label: "Sẵn sàng bàn giao khách",
                  value: ready,
                  format: "number",
                  icon: "check",
                  color: "success",
                  description: "Đã nghiệm thu chạy thử, chờ chủ xe nhận",
                },
              ],
            };
          },
        },
      ],
      tableFilters: {
        "hang-cho-xuong": (rec) =>
          rec.status === "tiep_nhan" || rec.status === "chan_doan" || rec.status === "dang_sua" || rec.status === "cho_giao",
        "phu-tung-can-nhap": (rec) => Number(rec.stock_qty ?? 0) <= Number(rec.min_stock ?? 0),
      },
      blocks: [
        {
          type: "widgets",
          id: "chi-so-cau-nang",
          title: "Trạng thái xưởng dịch vụ hiện tại",
          widgets: [{ type: "stats", id: "gara-bay-stats", span: "full" }],
        },
        {
          type: "table",
          id: "hang-cho-xuong",
          title: "Danh sách xe đang sửa trong xưởng",
          description: "Lọc theo công đoạn xử lý và thợ kỹ thuật đang phụ trách từng cầu nâng.",
          resource: "phieu-sua-chua",
          table: {
            per_page: 10,
            columns: [
              { type: "text", name: "code", label: "Mã phiếu", mono: true, searchable: true, sortable: true },
              { type: "text", name: "vehicle.plate", label: "Biển số mẫu", mono: true, searchable: true, sortable: true },
              { type: "text", name: "mechanic.name", label: "Thợ phụ trách", searchable: true },
              { type: "text", name: "bay_name", label: "Cầu nâng" },
              { type: "date", name: "promised_at", label: "Hẹn giao", format: "datetime", sortable: true },
              { type: "money", name: "total_amount", label: "Tổng chi phí", currency: "VND" },
              { type: "badge", name: "status", label: "Trạng thái", options: REPAIR_STATUS_BADGES },
            ],
            filters: [
              {
                type: "select",
                name: "status",
                label: "Công đoạn",
                display: "chips",
                options: REPAIR_STATUS_CHOICES.filter((c) => c.value !== "da_ban_giao" && c.value !== "da_huy"),
              },
            ],
          },
        },
        {
          type: "table",
          id: "phu-tung-can-nhap",
          title: "Phụ tùng cần đặt bổ sung kho",
          description: "Các mã vật tư có tồn kho bằng hoặc thấp hơn định mức tối thiểu.",
          resource: "phu-tung",
          table: {
            per_page: 10,
            columns: [
              { type: "text", name: "code", label: "Mã phụ tùng", mono: true, searchable: true },
              { type: "text", name: "name", label: "Tên phụ tùng", searchable: true },
              { type: "badge", name: "category", label: "Nhóm hàng", options: PART_CATEGORY_BADGES },
              { type: "number", name: "stock_qty", label: "Tồn hiện tại", sortable: true },
              { type: "number", name: "min_stock", label: "Định mức" },
              { type: "badge", name: "stock_status", label: "Tình trạng", options: STOCK_STATUS_BADGES },
            ],
          },
        },
        {
          type: "form",
          id: "nhat-ky-xuong",
          title: "Sổ điều phối cầu nâng trong ngày",
          description: "Ghi nhận tình trạng cầu nâng và ưu tiên bàn giao cho ca kỹ thuật.",
          submit_label: "Lưu sổ điều phối xưởng",
          can_save: true,
          form: {
            columns: 2,
            sections: [
              {
                columns: 2,
                fields: [
                  { type: "text", name: "supervisor_name", label: "Quản đốc trực ca", required: true, max_length: 80 },
                  { type: "number", name: "active_bays", label: "Số cầu nâng đang hoạt động", required: true, min: 1, max: 12, default: 6, suffix: "cầu" },
                  {
                    type: "select",
                    name: "workshop_load",
                    label: "Mức tải xưởng hiện tại",
                    required: true,
                    default: "cao_diem",
                    options: [
                      { value: "on_dinh", label: "Công suất ổn định" },
                      { value: "cao_diem", label: "Đông xe khung giờ cao điểm" },
                      { value: "can_dieu_phoi", label: "Cần điều phối thêm thợ máy gầm" },
                    ],
                  },
                  { type: "toggle", name: "test_drive_ready", label: "Tổ kiểm tra chạy thử đang sẵn sàng", default: true },
                  { type: "textarea", name: "shift_note", label: "Ghi chú điều phối xưởng", required: true, span: "full", rows: 3 },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
  seed: seedGara,
});
