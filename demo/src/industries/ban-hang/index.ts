// `ban-hang` (Cửa hàng bán lẻ) industry declaration:
// - Palette `leaf`, font `inter`, corners `round`.
// - Dashboard: 4 uniform live retail KPIs (all with sparkline + delta + previous_value),
//   Grouped Bar chart strictly aligned to the active dashboard period, Donut breakdown by category,
//   and chronologically sorted pending orders table.
// - Custom page "Bán hàng hôm nay" (`ban-hang-hom-nay`) with uniform stat descriptions, ascending today stream,
//   and shift cash closing form.
import type { RepeaterItem } from "@renderer/schema";
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
} from "../../data";
import { defineIndustry, type DemoPeriodWindow } from "../types";
import { banHangResources } from "./resources";
import { CHANNEL_BADGES, CHANNEL_CHOICES, ORDER_STATUS_BADGES, ORDER_STATUS_CHOICES } from "./resources/shared";
import { RETAIL_STORES, seedBanHang } from "./seed";

function isRevenueOrder(status: unknown): boolean {
  return status === "hoan_tat" || status === "dang_giao";
}

function periodBadgeLabel(period: DemoPeriodWindow): string {
  if (period.days <= 1) return "Hôm nay";
  return `${period.days} ngày trong kỳ`;
}

function buildPeriodBuckets(period: DemoPeriodWindow): Array<{ label: string; from: string; to: string }> {
  const days = Math.max(1, period.days);
  const step = days <= 10 ? 1 : days <= 35 ? 5 : 14;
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
  id: "ban-hang",
  name: "Cửa hàng bán lẻ",
  shortName: "Bán hàng",
  description:
    "Theo dõi đơn hàng tại quầy và trực tuyến, tồn sản phẩm, phân hạng khách hàng thân thiết và chương trình khuyến mãi.",
  icon: "tag",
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

          // Build uniform 6-window sparklines across the active period (or last 6x5d windows)
          const revSpark: number[] = [];
          const countSpark: number[] = [];
          const avgSpark: number[] = [];
          const promoSpark: number[] = [];
          for (let w = 5; w >= 0; w--) {
            const toDay = addDays(anchorDate, -w * 5);
            const fromDay = addDays(toDay, -4);
            const winAll = allOrders.filter((r) => isWithinDateRange(r.ordered_at, fromDay, toDay));
            const winValid = winAll.filter((r) => isRevenueOrder(r.status));
            const winRev = winValid.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
            revSpark.push(winRev);
            countSpark.push(winValid.length);
            avgSpark.push(winValid.length > 0 ? Math.round(winRev / winValid.length) : 0);
            promoSpark.push(
              winAll.length > 0
                ? Math.round((winAll.filter((r) => Number(r.discount_amount ?? 0) > 0).length / winAll.length) * 100)
                : 0,
            );
          }

          return {
            stats: [
              {
                label: "Doanh thu ròng",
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
                badge: {
                  label: formatPercentDelta(curAvg, prevAvg),
                  color: curAvg >= prevAvg ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevAvg) } : {}),
                sparkline: [avgSpark[0]!, avgSpark[1]!, ...avgSpark.slice(2)],
              },
              {
                label: "Tỉ lệ dùng khuyến mãi",
                value: Number(curPromoRate.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "tag",
                color: "warning",
                badge: {
                  label: formatPercentDelta(curPromoRate, prevPromoRate),
                  color: curPromoRate >= prevPromoRate ? "info" : "neutral",
                },
                ...(compare ? { previous_value: `${prevPromoRate.toFixed(1).replace(".", ",")}%` } : {}),
                sparkline: [promoSpark[0]!, promoSpark[1]!, ...promoSpark.slice(2)],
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
          title: "Doanh thu theo kênh bán",
          subtitle: "So sánh bán tại quầy và đơn đặt từ xa trong kỳ đang xem",
          span: "main",
          variant: "grouped_bar",
          format: "money",
          currency: "VND",
          y_axis: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period }) => {
          const validOrders = db
            .records("don-hang")
            .filter((r) => isRevenueOrder(r.status) && isWithinDateRange(r.ordered_at, period.from, period.to));
          const buckets = buildPeriodBuckets(period);

          const labels = buckets.map((b) => b.label);
          const counterValues = buckets.map((b) =>
            validOrders
              .filter((r) => r.channel === "tai_quay" && isWithinDateRange(r.ordered_at, b.from, b.to))
              .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
          );
          const onlineValues = buckets.map((b) =>
            validOrders
              .filter((r) => r.channel !== "tai_quay" && isWithinDateRange(r.ordered_at, b.from, b.to))
              .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
          );

          const total =
            counterValues.reduce((a, b) => a + b, 0) + onlineValues.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [
              { name: "Tại quầy", color: "success", values: counterValues },
              { name: "Trực tuyến và điện thoại", color: "info", values: onlineValues },
            ],
            summary: formatVnd(total),
            delta: periodBadgeLabel(period),
            delta_tone: "info",
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "bh-chart-category-share",
          title: "Doanh thu theo danh mục",
          subtitle: "Phân bổ tiền hàng theo nhóm sản phẩm",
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
            const orderNet = Number(ord.total_amount ?? 0);
            const rawByCat = new Map<string, number>();
            let rawSum = 0;
            for (const it of items) {
              const catKey = String(it.category_id ?? "1");
              const lineVal = Number(it.quantity ?? 0) * Number(it.unit_price ?? 0);
              rawByCat.set(catKey, (rawByCat.get(catKey) ?? 0) + lineVal);
              rawSum += lineVal;
            }
            if (rawSum <= 0 || rawByCat.size === 0) continue;
            // Allocate order's exact net total_amount across its categories so donut total === KPI Doanh thu ròng
            let allocated = 0;
            let largestCat = "";
            let largestVal = -1;
            const entries = Array.from(rawByCat.entries());
            for (const [catKey, val] of entries) {
              const share = Math.round((orderNet * val) / rawSum);
              totalsByCat.set(catKey, (totalsByCat.get(catKey) ?? 0) + share);
              allocated += share;
              if (val > largestVal) {
                largestVal = val;
                largestCat = catKey;
              }
            }
            if (largestCat && allocated !== orderNet) {
              totalsByCat.set(largestCat, (totalsByCat.get(largestCat) ?? 0) + (orderNet - allocated));
            }
          }

          const labels = categories.map((c) => String(c.name));
          const values = categories.map((c) => totalsByCat.get(c._key) ?? 0);
          const grandTotal = values.reduce((a, b) => a + b, 0);
          const compactTotal =
            grandTotal >= 1_000_000
              ? `${(grandTotal / 1_000_000).toFixed(1).replace(".", ",")} tr`
              : formatVnd(grandTotal);
          return {
            labels,
            series: [{ name: "Doanh thu ròng", values }],
            summary: compactTotal,
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "bh-table-today-orders",
          title: "Đơn hàng phát sinh hôm nay",
          span: "full",
          resource: "don-hang",
          columns: [
            { type: "text", name: "code", label: "Mã đơn", mono: true },
            { type: "text", name: "customer.name", label: "Khách hàng" },
            { type: "badge", name: "channel", label: "Kênh bán", options: CHANNEL_BADGES },
            { type: "date", name: "ordered_at", label: "Giờ đặt", format: "datetime" },
            { type: "money", name: "total_amount", label: "Thành tiền", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: ORDER_STATUS_BADGES },
          ],
        },
        filter: (rec, db) => toHoChiMinhDate(rec.ordered_at) === db.anchorDate,
        sort: { column: "ordered_at", direction: "asc" },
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
                {
                  label: "Doanh thu hôm nay",
                  value: todayRevenue,
                  format: "money",
                  currency: "VND",
                  description: "Cộng từ các đơn hoàn tất và đang giao",
                  icon: "coins",
                  color: "success",
                },
                {
                  label: "Đơn bán tại quầy hôm nay",
                  value: counterCount,
                  format: "number",
                  description: "Đã xuất hoá đơn trực tiếp tại quầy",
                  icon: "card",
                  color: "info",
                },
                {
                  label: "Đơn từ xa chờ xử lý",
                  value: waitingOnline,
                  format: "number",
                  description: "Cần xác nhận và đóng gói trong ca chiều",
                  icon: "clock",
                  color: waitingOnline > 0 ? "warning" : "success",
                },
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
          description: "Xếp theo giờ tăng dần để xử lý theo đúng thứ tự tiếp nhận.",
          resource: "don-hang",
          table: {
            per_page: 10,
            default_sort: { column: "ordered_at", direction: "asc" },
            columns: [
              { type: "text", name: "code", label: "Mã đơn", mono: true, searchable: true, sortable: true },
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
