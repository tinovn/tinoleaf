// `van-chuyen` (Vận chuyển) industry declaration:
// - Palette `ocean`, font `inter`, corners `soft`.
// - Dashboard: 4 uniform live logistics KPIs (all with sparkline + delta + previous_value),
//   Bar chart strictly aligned to the active dashboard period, Donut chart of status distribution,
//   and chronologically sorted today dispatch table.
// - Custom operational page "Điều phối hôm nay" (`dieu-phoi-hom-nay`) with uniform stat descriptions,
//   batch pickup confirmation action, ascending active dispatch table, and shift instruction form.
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
} from "../../data";
import { defineIndustry, type DemoPeriodWindow } from "../types";
import { vanChuyenResources } from "./resources";
import { SHIPMENT_STATUS_BADGES, SHIPMENT_STATUS_CHOICES } from "./resources/shared";
import { LOGISTICS_HUBS, seedVanChuyen } from "./seed";

function periodBadgeLabel(period: DemoPeriodWindow): string {
  if (period.days <= 1) return "Hôm nay";
  return `${period.days} ngày trong kỳ`;
}

function buildPeriodBuckets(period: DemoPeriodWindow): Array<{ label: string; from: string; to: string }> {
  const days = Math.max(1, period.days);
  const step = days <= 10 ? 1 : days <= 35 ? 3 : 10;
  const buckets: Array<{ label: string; from: string; to: string }> = [];
  for (let offset = 0; offset < days; offset += step) {
    const from = addDays(period.from, offset);
    const endOffset = Math.min(days - 1, offset + step - 1);
    const to = addDays(period.from, endOffset);
    buckets.push({ label: shortDayMonth(from), from, to });
  }
  return buckets;
}

export default defineIndustry({
  id: "van-chuyen",
  name: "Vận chuyển",
  description:
    "Điều phối vận đơn theo tuyến, quản lý đội tài xế và lịch bảo trì xe, cùng quy trình đối soát tiền thu hộ minh bạch.",
  icon: "send",
  area: "staff",
  environmentLabel: "Bản dùng thử",
  appearance: {
    palette: "ocean",
    font: "inter",
    corners: "soft",
  },
  me: {
    id: "1",
    name: "Trần Quốc Vinh",
    email: "dieu.phoi.van.chuyen@example.com",
    roles: "Trưởng trung tâm điều phối",
  },
  demoLogins: [
    {
      label: "Trưởng trung tâm điều phối (Trần Quốc Vinh)",
      email: "dieu.phoi.van.chuyen@example.com",
      password: "demo-van-chuyen-2026",
    },
    {
      label: "Kế toán đối soát thu hộ (Bùi Ngọc Bích)",
      email: "ke.toan.thu.ho@example.com",
      password: "demo-van-chuyen-2026",
    },
  ],
  contextPicker: {
    label: "Trung tâm trung chuyển",
    allLabel: "Toàn mạng lưới vận chuyển",
    initialValue: null,
    options: LOGISTICS_HUBS,
    filterRecord: (_resourceSlug, record, hub) => String(record.hub ?? "tram-hcm") === hub,
  },
  notifications: {},
  navigation: [
    {
      items: [
        { page: "", label: "Tổng quan", icon: "gauge" },
        {
          page: "dieu-phoi-hom-nay",
          label: "Điều phối hôm nay",
          icon: "clock",
          badge: (db) =>
            db
              .records("van-don")
              .filter(
                (r) =>
                  toHoChiMinhDate(r.pickup_at) === db.anchorDate &&
                  (r.status === "cho_lay_hang" || r.status === "dang_giao"),
              ).length,
        },
      ],
    },
    {
      label: "Giao nhận và thu hộ",
      items: [
        {
          page: "van-don",
          label: "Vận đơn",
          icon: "send",
          badge: (db) => db.records("van-don").filter((r) => r.status === "cho_lay_hang").length,
        },
        {
          page: "doi-soat-thu-ho",
          label: "Đối soát tiền thu hộ",
          icon: "coins",
          badge: (db) => db.records("doi-soat-thu-ho").filter((r) => r.status === "cho_doi_soat").length,
        },
      ],
    },
    {
      label: "Đội xe và tuyến đường",
      items: [
        { page: "tai-xe", label: "Tài xế", icon: "user" },
        { page: "xe", label: "Xe", icon: "cube" },
        { page: "tuyen", label: "Tuyến", icon: "flow" },
      ],
    },
  ],
  dashboard: {
    title: "Tổng quan điều phối vận chuyển",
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
        schema: { type: "stats", id: "vc-kpi-overview", span: "full" },
        compute: ({ db, period, previousPeriod, compare, anchorDate }) => {
          const all = db.records("van-don");
          const cur = all.filter((r) => isWithinDateRange(r.pickup_at, period.from, period.to));
          const prev = all.filter((r) => isWithinDateRange(r.pickup_at, previousPeriod.from, previousPeriod.to));

          const curDelivered = cur.filter((r) => r.status === "da_giao");
          const prevDelivered = prev.filter((r) => r.status === "da_giao");

          const curRate = cur.length > 0 ? (curDelivered.length / cur.length) * 100 : 0;
          const prevRate = prev.length > 0 ? (prevDelivered.length / prev.length) * 100 : 0;

          const curFreight = cur
            .filter((r) => r.status !== "hoan_hang")
            .reduce((s, r) => s + Number(r.shipping_fee ?? 0), 0);
          const prevFreight = prev
            .filter((r) => r.status !== "hoan_hang")
            .reduce((s, r) => s + Number(r.shipping_fee ?? 0), 0);

          const curCod = curDelivered.reduce((s, r) => s + Number(r.cod_amount ?? 0), 0);
          const prevCod = prevDelivered.reduce((s, r) => s + Number(r.cod_amount ?? 0), 0);

          // Uniform 6-window sparklines across last 30 days
          const volSpark: number[] = [];
          const rateSpark: number[] = [];
          const freightSpark: number[] = [];
          const codSpark: number[] = [];
          for (let w = 5; w >= 0; w--) {
            const toDay = addDays(anchorDate, -w * 5);
            const fromDay = addDays(toDay, -4);
            const win = all.filter((r) => isWithinDateRange(r.pickup_at, fromDay, toDay));
            const winDel = win.filter((r) => r.status === "da_giao");
            volSpark.push(win.length);
            rateSpark.push(win.length > 0 ? Math.round((winDel.length / win.length) * 100) : 0);
            freightSpark.push(win.reduce((s, r) => s + Number(r.shipping_fee ?? 0), 0));
            codSpark.push(winDel.reduce((s, r) => s + Number(r.cod_amount ?? 0), 0));
          }

          return {
            stats: [
              {
                label: "Tổng vận đơn trong kỳ",
                value: cur.length,
                format: "number",
                icon: "send",
                color: "info",
                badge: {
                  label: formatPercentDelta(cur.length, prev.length),
                  color: cur.length >= prev.length ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prev.length.toLocaleString("vi-VN")} đơn` } : {}),
                sparkline: [volSpark[0]!, volSpark[1]!, ...volSpark.slice(2)],
              },
              {
                label: "Tỉ lệ giao thành công",
                value: Number(curRate.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "check",
                color: curRate >= 75 ? "success" : "warning",
                badge: {
                  label: formatPercentDelta(curRate, prevRate),
                  color: curRate >= prevRate ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prevRate.toFixed(1).replace(".", ",")}%` } : {}),
                sparkline: [rateSpark[0]!, rateSpark[1]!, ...rateSpark.slice(2)],
              },
              {
                label: "Tổng cước phí vận chuyển",
                value: curFreight,
                format: "money",
                currency: "VND",
                icon: "card",
                color: "success",
                badge: {
                  label: formatPercentDelta(curFreight, prevFreight),
                  color: curFreight >= prevFreight ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevFreight) } : {}),
                sparkline: [freightSpark[0]!, freightSpark[1]!, ...freightSpark.slice(2)],
              },
              {
                label: "Tiền thu hộ đã giao",
                value: curCod,
                format: "money",
                currency: "VND",
                icon: "coins",
                color: "warning",
                badge: {
                  label: formatPercentDelta(curCod, prevCod),
                  color: curCod >= prevCod ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevCod) } : {}),
                sparkline: [codSpark[0]!, codSpark[1]!, ...codSpark.slice(2)],
              },
            ],
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "vc-chart-daily-volume",
          title: "Sản lượng vận đơn theo kỳ",
          subtitle: "Số lượng vận đơn phát sinh toàn mạng lưới trong kỳ đang xem",
          span: "main",
          variant: "bar",
          format: "number",
          y_axis: true,
          highlight_last: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period }) => {
          const inPeriod = db
            .records("van-don")
            .filter((r) => isWithinDateRange(r.pickup_at, period.from, period.to));
          const buckets = buildPeriodBuckets(period);
          const labels = buckets.map((b) => b.label);
          const values = buckets.map(
            (b) => inPeriod.filter((r) => isWithinDateRange(r.pickup_at, b.from, b.to)).length,
          );
          const total = values.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [{ name: "Số vận đơn", color: "info", values }],
            summary: `${total.toLocaleString("vi-VN")} vận đơn`,
            delta: periodBadgeLabel(period),
            delta_tone: "info",
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "vc-chart-status-breakdown",
          title: "Phân bổ trạng thái giao",
          subtitle: "Tỉ trọng hoàn tất và sự cố trong kỳ",
          span: "side",
          variant: "donut",
          format: "number",
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period }) => {
          const inPeriod = db
            .records("van-don")
            .filter((r) => isWithinDateRange(r.pickup_at, period.from, period.to));
          const labels = SHIPMENT_STATUS_BADGES.map((b) => b.label);
          const values = SHIPMENT_STATUS_BADGES.map(
            (b) => inPeriod.filter((r) => r.status === b.value).length,
          );
          return {
            labels,
            series: [{ name: "Số vận đơn", values }],
            summary: `${inPeriod.length.toLocaleString("vi-VN")} đơn`,
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "vc-table-active-dispatch",
          title: "Vận đơn điều phối hôm nay",
          span: "full",
          resource: "van-don",
          columns: [
            { type: "text", name: "code", label: "Mã vận đơn", mono: true },
            { type: "text", name: "recipient_name", label: "Người nhận" },
            { type: "text", name: "route.name", label: "Tuyến", limit: 28 },
            { type: "date", name: "pickup_at", label: "Giờ lấy hàng", format: "datetime" },
            { type: "money", name: "cod_amount", label: "Tiền thu hộ", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: SHIPMENT_STATUS_BADGES },
          ],
        },
        filter: (rec, db) => toHoChiMinhDate(rec.pickup_at) === db.anchorDate,
        sort: { column: "pickup_at", direction: "asc" },
        limit: 8,
      },
    ],
  },
  resources: vanChuyenResources,
  customPages: [
    {
      slug: "dieu-phoi-hom-nay",
      title: "Điều phối hôm nay",
      description: "Điều phối vận đơn xuất bến trong ngày, xác nhận lấy hàng đồng loạt và gửi lệnh ưu tiên cho các tuyến cao điểm.",
      icon: "clock",
      actions: [
        {
          type: "custom",
          name: "xac-nhan-lay-hang-hom-nay",
          label: "Xác nhận lấy hàng toàn bộ đơn chờ hôm nay",
          icon: "check",
          color: "info",
          confirm: {
            kind: "confirm",
            title: "Chuyển toàn bộ vận đơn đang chờ lấy hàng hôm nay sang Đã lấy hàng?",
            confirm_label: "Xác nhận ngay",
          },
        },
      ],
      actionHandlers: {
        "xac-nhan-lay-hang-hom-nay": ({ db, updateRecord }) => {
          const waiting = db
            .records("van-don")
            .filter((r) => toHoChiMinhDate(r.pickup_at) === db.anchorDate && r.status === "cho_lay_hang");
          for (const rec of waiting) {
            updateRecord("van-don", rec._key, { status: "da_lay_hang" });
          }
          return {
            notification: {
              status: "success",
              title: `Đã xác nhận lấy hàng cho ${waiting.length} vận đơn hôm nay`,
            },
          };
        },
      },
      widgets: [
        {
          type: "stats",
          schema: { type: "stats", id: "vc-dispatch-stats", span: "full" },
          compute: ({ db }) => {
            const todayList = db
              .records("van-don")
              .filter((r) => toHoChiMinhDate(r.pickup_at) === db.anchorDate);
            const waitingPickup = todayList.filter((r) => r.status === "cho_lay_hang").length;
            const onRoute = db.records("van-don").filter((r) => r.status === "dang_giao").length;
            const todayCod = todayList.reduce((s, r) => s + Number(r.cod_amount ?? 0), 0);
            return {
              stats: [
                {
                  label: "Vận đơn chờ lấy hôm nay",
                  value: waitingPickup,
                  format: "number",
                  description: "Cần tài xế qua điểm gửi lấy kiện trong ca chiều",
                  icon: "inbox",
                  color: waitingPickup > 0 ? "warning" : "success",
                },
                {
                  label: "Vận đơn đang chạy trên tuyến",
                  value: onRoute,
                  format: "number",
                  description: "Đang được tài xế giao trực tiếp tới người nhận",
                  icon: "send",
                  color: "info",
                },
                {
                  label: "Tiền thu hộ dự kiến hôm nay",
                  value: todayCod,
                  format: "money",
                  currency: "VND",
                  description: "Tổng tiền thu hộ của các vận đơn phát sinh trong ngày",
                  icon: "coins",
                  color: "success",
                },
              ],
            };
          },
        },
      ],
      tableFilters: {
        "van-don-dieu-phoi-ngay": (rec, db) =>
          toHoChiMinhDate(rec.pickup_at) === db.anchorDate || rec.status === "dang_giao",
      },
      blocks: [
        {
          type: "widgets",
          id: "chi-so-dieu-phoi-ngay",
          title: "Nhịp điều phối trực tiếp hôm nay",
          widgets: [{ type: "stats", id: "vc-dispatch-stats", span: "full" }],
        },
        {
          type: "table",
          id: "van-don-dieu-phoi-ngay",
          title: "Danh sách vận đơn điều phối trong ngày",
          description: "Xếp theo giờ lấy hàng tăng dần để giám sát tiến độ toàn tuyến.",
          resource: "van-don",
          table: {
            per_page: 10,
            default_sort: { column: "pickup_at", direction: "asc" },
            columns: [
              { type: "text", name: "code", label: "Mã vận đơn", mono: true, searchable: true, sortable: true },
              { type: "text", name: "recipient_name", label: "Người nhận", searchable: true, sortable: true },
              { type: "text", name: "route.name", label: "Tuyến", limit: 24, searchable: true },
              { type: "date", name: "pickup_at", label: "Giờ lấy", format: "datetime", sortable: true },
              { type: "money", name: "cod_amount", label: "Thu hộ", currency: "VND", sortable: true },
              { type: "badge", name: "status", label: "Trạng thái", options: SHIPMENT_STATUS_BADGES },
            ],
            filters: [
              { type: "select", name: "status", label: "Trạng thái", display: "chips", options: SHIPMENT_STATUS_CHOICES },
              { type: "select", name: "route_id", label: "Tuyến vận chuyển", searchable: true },
            ],
          },
        },
        {
          type: "form",
          id: "lenh-dieu-phoi-ca",
          title: "Lệnh điều phối và ghi chú ca trực",
          description: "Ghi nhận tuyến cao điểm và lưu ý bàn giao cho điều phối viên ca tiếp theo.",
          submit_label: "Lưu lệnh điều phối",
          can_save: true,
          form: {
            columns: 2,
            sections: [
              {
                columns: 2,
                fields: [
                  { type: "text", name: "dispatcher_name", label: "Điều phối viên trực ca", required: true, max_length: 80 },
                  { type: "text", name: "priority_route", label: "Tuyến ưu tiên cao điểm", required: true, max_length: 120 },
                  { type: "toggle", name: "peak_alert", label: "Bật cảnh báo cao điểm giao hàng cuối ngày", default: false },
                  { type: "textarea", name: "dispatch_note", label: "Nội dung lệnh điều phối", required: true, span: "full", rows: 3 },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
  seed: seedVanChuyen,
});
