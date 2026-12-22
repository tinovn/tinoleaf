// `ban-hang` (Cửa hàng bán lẻ) industry declaration:
// - Palette `leaf`, font `inter`, corners `round`.
// - Dashboard: 4 live retail KPIs with sparklines, Grouped Bar chart comparing counter vs online revenue,
//   Donut breakdown of revenue by product category, and table of pending orders needing processing.
// - Custom operational page "Bán hàng hôm nay" (`ban-hang-hom-nay`) with today's live KPIs, hourly bar chart,
//   today's order stream, and shift cash closing form.
import type { RepeaterItem } from "@renderer/schema";
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
} from "../../data";
import { defineIndustry } from "../types";
import { banHangResources } from "./resources";
import { CHANNEL_BADGES, CHANNEL_CHOICES, ORDER_STATUS_BADGES, ORDER_STATUS_CHOICES } from "./resources/shared";
import { RETAIL_STORES, seedBanHang } from "./seed";

function isRevenueOrder(status: unknown): boolean {
  return status === "hoan_tat" || status === "dang_giao";
}

export default defineIndustry({
  id: "ban-hang",
  name: "Cửa hàng bán lẻ",
  description:
    "Theo dõi đơn hàng tại quầy và trực tuyến, tồn sản phẩm, phân hạng khách hàng thân thiết và chương trình khuyến mãi.",
  icon: "tag",
  area: "staff",
  environmentLabel: "Bản dùng thử",
  appearance: {
    palette: "leaf",
    font: "inter",
    corners: "round",
  },
  me: {
    id: "1",
    name: "Nguyễn Phương Thảo",
    email: "quan.ly.ban.hang@example.com",
    roles: "Quản lý chuỗi cửa hàng",
  },
  demoLogins: [
    {
      label: "Quản lý chuỗi cửa hàng (Nguyễn Phương Thảo)",
      email: "quan.ly.ban.hang@example.com",
      password: "demo-ban-hang-2026",
    },
    {
      label: "Trưởng ca thu ngân (Lê Hoàng Nam)",
      email: "thu.ngan.truong@example.com",
      password: "demo-ban-hang-2026",
    },
  ],
  contextPicker: {
    label: "Chi nhánh cửa hàng",
    allLabel: "Toàn hệ thống cửa hàng",
    initialValue: null,
    options: RETAIL_STORES,
    filterRecord: (resourceSlug, record, store) => {
      if (resourceSlug === "don-hang" || resourceSlug === "khach-hang") {
        return String(record.store ?? "cua-hang-q1") === store;
      }
      return true;
    },
  },
  notifications: {},
  navigation: [
    {
      items: [
        { page: "", label: "Tổng quan", icon: "gauge" },
        {
          page: "ban-hang-hom-nay",
          label: "Bán hàng hôm nay",
          icon: "clock",
          badge: (db) =>
            db
              .records("don-hang")
              .filter(
                (r) =>
                  toHoChiMinhDate(r.ordered_at) === db.anchorDate &&
                  (r.status === "cho_xac_nhan" || r.status === "dang_dong_goi"),
              ).length,
        },
      ],
    },
    {
      label: "Bán hàng và khách hàng",
      items: [
        {
          page: "don-hang",
          label: "Đơn hàng",
          icon: "clipboard",
          badge: (db) => db.records("don-hang").filter((r) => r.status === "cho_xac_nhan").length,
        },
        { page: "khach-hang", label: "Khách hàng", icon: "users" },
        {
          page: "khuyen-mai",
          label: "Khuyến mãi",
          icon: "tag",
          badge: (db) => db.records("khuyen-mai").filter((r) => r.status === "dang_chay").length,
        },
      ],
    },
    {
      label: "Danh mục hàng hoá",
      items: [
        { page: "san-pham", label: "Sản phẩm", icon: "cube" },
        { page: "danh-muc", label: "Danh mục", icon: "layers" },
      ],
    },
  ],
  dashboard: {
    title: "Tổng quan bán lẻ",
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
        schema: { type: "stats", id: "bh-kpi-overview", span: "full" },
        compute: ({ db, period, previousPeriod, compare, anchorDate }) => {
          const allOrders = db.records("don-hang");
          const curOrders = allOrders.filter((r) => isWithinDateRange(r.ordered_at, period.from, period.to));
          const prevOrders = allOrders.filter((r) =>
            isWithinDateRange(r.ordered_at, previousPeriod.from, previousPeriod.to),
          );

          const curValid = curOrders.filter((r) => isRevenueOrder(r.status));
          const prevValid = prevOrders.filter((r) => isRevenueOrder(r.status));

          const curRevenue = curValid.reduce((sum, r) => sum + Number(r.total_amount ?? 0), 0);
          const prevRevenue = prevValid.reduce((sum, r) => sum + Number(r.total_amount ?? 0), 0);

          const curAvg = curValid.length > 0 ? Math.round(curRevenue / curValid.length) : 0;
          const prevAvg = prevValid.length > 0 ? Math.round(prevRevenue / prevValid.length) : 0;

          const curPromoRate =
            curOrders.length > 0
              ? (curOrders.filter((r) => Number(r.discount_amount ?? 0) > 0).length / curOrders.length) * 100
              : 0;
          const prevPromoRate =
            prevOrders.length > 0
              ? (prevOrders.filter((r) => Number(r.discount_amount ?? 0) > 0).length / prevOrders.length) * 100
              : 0;

          const revSpark: number[] = [];
          const countSpark: number[] = [];
          for (let d = -6; d <= 0; d++) {
            const day = addDays(anchorDate, d);
            const dayValid = allOrders.filter(
              (r) => toHoChiMinhDate(r.ordered_at) === day && isRevenueOrder(r.status),
            );
            revSpark.push(dayValid.reduce((s, r) => s + Number(r.total_amount ?? 0), 0));
            countSpark.push(dayValid.length);
          }

          return {
            stats: [
              {
                label: "Doanh thu ròng trong kỳ",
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
                label: "Đơn hàng thành công",
                value: curValid.length,
                format: "number",
                icon: "clipboard",
                color: "info",
                badge: {
                  label: formatPercentDelta(curValid.length, prevValid.length),
                  color: curValid.length >= prevValid.length ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prevValid.length.toLocaleString("vi-VN")} đơn` } : {}),
                sparkline: [countSpark[0]!, countSpark[1]!, ...countSpark.slice(2)],
              },
              {
                label: "Giá trị đơn trung bình",
                value: curAvg,
                format: "money",
                currency: "VND",
                icon: "card",
                color: "info",
                ...(compare ? { previous_value: formatVnd(prevAvg) } : {}),
              },
              {
                label: "Tỉ lệ đơn dùng khuyến mãi",
                value: Number(curPromoRate.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "tag",
                color: "warning",
                ...(compare ? { previous_value: `${prevPromoRate.toFixed(1).replace(".", ",")}%` } : {}),
              },
            ],
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "bh-chart-channel-revenue",
          title: "Doanh thu theo kênh bán tại quầy và trực tuyến",
          subtitle: "So sánh doanh thu ròng hằng ngày giữa bán tại quầy và đơn đặt từ xa",
          span: "main",
          variant: "grouped_bar",
          format: "money",
          currency: "VND",
          y_axis: true,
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
          const validOrders = db.records("don-hang").filter((r) => isRevenueOrder(r.status));

          const labels: string[] = [];
          const counterValues: number[] = [];
          const onlineValues: number[] = [];

          for (let offset = -(daysCount - 1); offset <= 0; offset++) {
            const day = addDays(anchorDate, offset);
            labels.push(shortDayMonth(day));
            const dayOrders = validOrders.filter((r) => toHoChiMinhDate(r.ordered_at) === day);
            counterValues.push(
              dayOrders
                .filter((r) => r.channel === "tai_quay")
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
            );
            onlineValues.push(
              dayOrders
                .filter((r) => r.channel !== "tai_quay")
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
            );
          }

          const total =
            counterValues.reduce((a, b) => a + b, 0) + onlineValues.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [
              { name: "Tại quầy", color: "success", values: counterValues },
              { name: "Trực tuyến và điện thoại", color: "info", values: onlineValues },
            ],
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
          id: "bh-chart-category-share",
          title: "Cơ cấu doanh thu theo danh mục",
          subtitle: "Tổng tiền hàng theo nhóm sản phẩm trong kỳ đang xem",
          span: "side",
          variant: "donut",
          format: "money",
          currency: "VND",
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period }) => {
          const categories = db.records("danh-muc");
          const orders = db
            .records("don-hang")
            .filter((r) => isRevenueOrder(r.status) && isWithinDateRange(r.ordered_at, period.from, period.to));

          const totalsByCat = new Map<string, number>();
          for (const ord of orders) {
            const items = Array.isArray(ord.items) ? (ord.items as RepeaterItem[]) : [];
            for (const it of items) {
              const catKey = String(it.category_id ?? "1");
              const lineTotal = Number(it.quantity ?? 0) * Number(it.unit_price ?? 0);
              totalsByCat.set(catKey, (totalsByCat.get(catKey) ?? 0) + lineTotal);
            }
          }

          const labels = categories.map((c) => String(c.name));
          const values = categories.map((c) => totalsByCat.get(c._key) ?? 0);
          const grandTotal = values.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [{ name: "Doanh thu nhóm hàng", values }],
            summary: formatVnd(grandTotal),
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "bh-table-pending-orders",
          title: "Đơn hàng chờ xác nhận và đóng gói",
          span: "full",
          resource: "don-hang",
          columns: [
            { type: "text", name: "code", label: "Mã đơn hàng", mono: true },
            { type: "text", name: "customer.name", label: "Khách hàng" },
            { type: "badge", name: "channel", label: "Kênh bán", options: CHANNEL_BADGES },
            { type: "date", name: "ordered_at", label: "Thời điểm đặt", format: "datetime" },
            { type: "money", name: "total_amount", label: "Thành tiền", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: ORDER_STATUS_BADGES },
          ],
        },
        filter: (rec) => rec.status === "cho_xac_nhan" || rec.status === "dang_dong_goi",
        limit: 8,
      },
    ],
  },
  resources: banHangResources,
  customPages: [
    {
      slug: "ban-hang-hom-nay",
      title: "Bán hàng hôm nay",
      description: "Theo dõi doanh thu trực tiếp theo khung giờ, xử lý nhanh đơn phát sinh và đối soát quỹ tiền mặt cuối ca.",
      icon: "clock",
      actions: [
        {
          type: "custom",
          name: "xac-nhan-don-hom-nay",
          label: "Xác nhận tất cả đơn chờ hôm nay",
          icon: "check",
          color: "success",
          confirm: {
            kind: "confirm",
            title: "Chuyển toàn bộ đơn chờ xác nhận trong ngày sang đóng gói?",
            confirm_label: "Xác nhận ngay",
          },
        },
      ],
      actionHandlers: {
        "xac-nhan-don-hom-nay": ({ db, updateRecord }) => {
          const waiting = db
            .records("don-hang")
            .filter((r) => toHoChiMinhDate(r.ordered_at) === db.anchorDate && r.status === "cho_xac_nhan");
          for (const rec of waiting) {
            updateRecord("don-hang", rec._key, { status: "dang_dong_goi" });
          }
          return {
            notification: {
              status: "success",
              title: `Đã xác nhận ${waiting.length} đơn hàng phát sinh hôm nay`,
            },
          };
        },
      },
      widgets: [
        {
          type: "stats",
          schema: { type: "stats", id: "bh-today-stats", span: "full" },
          compute: ({ db }) => {
            const todayOrders = db
              .records("don-hang")
              .filter((r) => toHoChiMinhDate(r.ordered_at) === db.anchorDate);
            const todayRevenue = todayOrders
              .filter((r) => isRevenueOrder(r.status))
              .reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
            const counterCount = todayOrders.filter((r) => r.channel === "tai_quay").length;
            const waitingOnline = todayOrders.filter(
              (r) => r.channel !== "tai_quay" && (r.status === "cho_xac_nhan" || r.status === "dang_dong_goi"),
            ).length;
            return {
              stats: [
                { label: "Doanh thu hôm nay", value: todayRevenue, format: "money", currency: "VND", icon: "coins", color: "success" },
                { label: "Đơn bán tại quầy hôm nay", value: counterCount, format: "number", icon: "card", color: "info" },
                { label: "Đơn từ xa chờ xử lý", value: waitingOnline, format: "number", icon: "clock", color: waitingOnline > 0 ? "warning" : "success" },
              ],
            };
          },
        },
      ],
      tableFilters: {
        "don-hang-trong-ngay": (rec, db) => toHoChiMinhDate(rec.ordered_at) === db.anchorDate,
      },
      blocks: [
        {
          type: "widgets",
          id: "chi-so-ban-hang-hom-nay",
          title: "Tình hình bán hàng trực tiếp trong ngày",
          widgets: [{ type: "stats", id: "bh-today-stats", span: "full" }],
        },
        {
          type: "table",
          id: "don-hang-trong-ngay",
          title: "Đơn hàng phát sinh hôm nay",
          description: "Lọc theo kênh bán hoặc trạng thái để ưu tiên đóng gói kịp giờ giao.",
          resource: "don-hang",
          table: {
            per_page: 10,
            columns: [
              { type: "text", name: "code", label: "Mã đơn hàng", mono: true, searchable: true, sortable: true },
              { type: "text", name: "customer.name", label: "Khách hàng", searchable: true, sortable: true },
              { type: "badge", name: "channel", label: "Kênh bán", options: CHANNEL_BADGES },
              { type: "date", name: "ordered_at", label: "Giờ đặt", format: "datetime", sortable: true },
              { type: "money", name: "total_amount", label: "Thành tiền", currency: "VND", sortable: true },
              { type: "badge", name: "status", label: "Trạng thái", options: ORDER_STATUS_BADGES },
            ],
            filters: [
              { type: "select", name: "status", label: "Trạng thái", display: "chips", options: ORDER_STATUS_CHOICES },
              { type: "select", name: "channel", label: "Kênh bán", options: CHANNEL_CHOICES },
            ],
          },
        },
        {
          type: "form",
          id: "chot-quy-cuoi-ca",
          title: "Sổ kiểm quỹ cuối ca thu ngân",
          description: "Đối chiếu tiền mặt thực kiểm tại ngăn kéo và các khoản chuyển khoản trong ca.",
          submit_label: "Lưu biên bản chốt ca",
          can_save: true,
          form: {
            columns: 2,
            sections: [
              {
                columns: 2,
                fields: [
                  { type: "text", name: "cashier_name", label: "Nhân viên thu ngân", required: true, max_length: 80 },
                  { type: "toggle", name: "transfer_reconciled", label: "Đã khớp toàn bộ giao dịch chuyển khoản", default: true },
                  { type: "money", name: "opening_cash", label: "Tiền quỹ đầu ca", required: true, currency: "VND", min: 0 },
                  { type: "money", name: "counted_cash", label: "Tiền mặt thực kiểm cuối ca", required: true, currency: "VND", min: 0, in_words: true },
                  { type: "textarea", name: "shift_note", label: "Ghi chú bàn giao ca", required: true, span: "full", rows: 3 },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
  seed: seedBanHang,
});
