// `kho-hang` (Kho hàng) industry declaration:
// - Palette `slate`, font `plex`, corners `soft`.
// - Dashboard: 4 uniform live inventory KPIs (all with sparkline + delta + previous_value),
//   Line chart strictly aligned to the active dashboard period, Bar chart of inventory value by category,
//   and low-stock replenishment table.
// - Custom operational page "Hàng sắp hết" (`hang-sap-het`) with uniform stat descriptions,
//   low-stock table, quick purchase-receipt draft generator, and alert configuration form.
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  workHoursIso,
} from "../../data";
import { defineIndustry, type DemoPeriodWindow } from "../types";
import { khoHangResources } from "./resources";
import {
  CATEGORY_BADGES,
  CATEGORY_CHOICES,
  STOCK_STATUS_BADGES,
  STOCK_STATUS_CHOICES,
} from "./resources/shared";
import { seedKhoHang, WAREHOUSE_CATEGORIES, WAREHOUSE_SITES } from "./seed";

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
  id: "kho-hang",
  name: "Kho hàng",
  description:
    "Kiểm soát tồn kho theo vị trí kệ, lập phiếu nhập xuất cập nhật tồn trực tiếp, kiểm kê chênh lệch và cảnh báo hàng sắp hết.",
  icon: "cube",
  area: "staff",
  environmentLabel: "Bản dùng thử",
  appearance: {
    palette: "slate",
    font: "plex",
    corners: "soft",
  },
  me: {
    id: "1",
    name: "Phạm Đức Thịnh",
    email: "truong.kho.van.hanh@example.com",
    roles: "Trưởng bộ phận kho vận",
  },
  demoLogins: [
    {
      label: "Trưởng bộ phận kho vận (Phạm Đức Thịnh)",
      email: "truong.kho.van.hanh@example.com",
      password: "demo-kho-hang-2026",
    },
    {
      label: "Thủ kho kiểm đếm (Đặng Quốc Bảo)",
      email: "thu.kho.kiem.dem@example.com",
      password: "demo-kho-hang-2026",
    },
  ],
  contextPicker: {
    label: "Kho làm việc",
    allLabel: "Tất cả kho hàng",
    initialValue: null,
    options: WAREHOUSE_SITES,
    filterRecord: (resourceSlug, record, warehouse) => {
      if (resourceSlug === "nha-cung-cap") return true;
      return String(record.warehouse ?? "kho-bac") === warehouse;
    },
  },
  notifications: {},
  navigation: [
    {
      items: [
        { page: "", label: "Tổng quan", icon: "gauge" },
        {
          page: "hang-sap-het",
          label: "Hàng sắp hết",
          icon: "warning",
          badge: (db) =>
            db
              .records("hang-hoa")
              .filter((r) => Number(r.stock_qty ?? 0) <= Number(r.min_stock ?? 0)).length,
        },
      ],
    },
    {
      label: "Xuất nhập và tồn kho",
      items: [
        { page: "hang-hoa", label: "Hàng hoá", icon: "cube" },
        {
          page: "phieu-nhap",
          label: "Phiếu nhập",
          icon: "inbox",
          badge: (db) =>
            db.records("phieu-nhap").filter((r) => r.status === "cho_kiem_dem").length,
        },
        {
          page: "phieu-xuat",
          label: "Phiếu xuất",
          icon: "send",
          badge: (db) =>
            db
              .records("phieu-xuat")
              .filter((r) => r.status === "cho_soan_hang" || r.status === "dang_soan_hang").length,
        },
      ],
    },
    {
      label: "Đối chiếu và đối tác",
      items: [
        {
          page: "kiem-ke",
          label: "Kiểm kê",
          icon: "clipboard",
          badge: (db) =>
            db.records("kiem-ke").filter((r) => r.status === "cho_duyet_chenh_lech").length,
        },
        { page: "nha-cung-cap", label: "Nhà cung cấp", icon: "users" },
      ],
    },
  ],
  dashboard: {
    title: "Tổng quan vận hành kho",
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
        schema: { type: "stats", id: "kh-kpi-overview", span: "full" },
        compute: ({ db, period, previousPeriod, compare, anchorDate }) => {
          const goods = db.records("hang-hoa");
          const inbounds = db.records("phieu-nhap").filter((r) => r.status === "da_nhap_kho");
          const outbounds = db.records("phieu-xuat").filter((r) => r.status === "da_xuat_kho");

          const totalInventoryVal = goods.reduce(
            (sum, r) => sum + Number(r.stock_qty ?? 0) * Number(r.unit_cost ?? 0),
            0,
          );

          const curInList = inbounds.filter((r) => isWithinDateRange(r.received_at, period.from, period.to));
          const prevInList = inbounds.filter((r) =>
            isWithinDateRange(r.received_at, previousPeriod.from, previousPeriod.to),
          );
          const curOutList = outbounds.filter((r) => isWithinDateRange(r.dispatched_at, period.from, period.to));
          const prevOutList = outbounds.filter((r) =>
            isWithinDateRange(r.dispatched_at, previousPeriod.from, previousPeriod.to),
          );

          const curIn = curInList.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
          const prevIn = prevInList.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
          const curOut = curOutList.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
          const prevOut = prevOutList.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);

          const curSlips = curInList.length + curOutList.length;
          const prevSlips = prevInList.length + prevOutList.length;

          // Approximate inventory value at period start by backing out net in/out over the period
          const prevInventoryVal = Math.max(0, totalInventoryVal - (curIn - curOut));

          // Uniform 6-window sparklines across last 30 days
          const inSpark: number[] = [];
          const outSpark: number[] = [];
          const slipsSpark: number[] = [];
          const valSpark: number[] = [];
          let runningInv = prevInventoryVal;
          for (let w = 5; w >= 0; w--) {
            const toDay = addDays(anchorDate, -w * 5);
            const fromDay = addDays(toDay, -4);
            const wInList = inbounds.filter((r) => isWithinDateRange(r.received_at, fromDay, toDay));
            const wOutList = outbounds.filter((r) => isWithinDateRange(r.dispatched_at, fromDay, toDay));
            const wIn = wInList.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
            const wOut = wOutList.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
            runningInv = Math.max(0, runningInv + (wIn - wOut));
            inSpark.push(wIn);
            outSpark.push(wOut);
            slipsSpark.push(wInList.length + wOutList.length);
            valSpark.push(runningInv);
          }

          return {
            stats: [
              {
                label: "Tổng giá trị tồn kho",
                value: totalInventoryVal,
                format: "money",
                currency: "VND",
                icon: "cube",
                color: "info",
                badge: {
                  label: formatPercentDelta(totalInventoryVal, prevInventoryVal),
                  color: totalInventoryVal >= prevInventoryVal ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevInventoryVal) } : {}),
                sparkline: [valSpark[0]!, valSpark[1]!, ...valSpark.slice(2)],
              },
              {
                label: "Giá trị nhập kho trong kỳ",
                value: curIn,
                format: "money",
                currency: "VND",
                icon: "inbox",
                color: "success",
                badge: {
                  label: formatPercentDelta(curIn, prevIn),
                  color: curIn >= prevIn ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevIn) } : {}),
                sparkline: [inSpark[0]!, inSpark[1]!, ...inSpark.slice(2)],
              },
              {
                label: "Giá trị xuất kho trong kỳ",
                value: curOut,
                format: "money",
                currency: "VND",
                icon: "send",
                color: "warning",
                badge: {
                  label: formatPercentDelta(curOut, prevOut),
                  color: curOut >= prevOut ? "info" : "neutral",
                },
                ...(compare ? { previous_value: formatVnd(prevOut) } : {}),
                sparkline: [outSpark[0]!, outSpark[1]!, ...outSpark.slice(2)],
              },
              {
                label: "Phiếu xuất nhập hoàn tất",
                value: curSlips,
                format: "number",
                icon: "clipboard",
                color: "success",
                badge: {
                  label: formatPercentDelta(curSlips, prevSlips),
                  color: curSlips >= prevSlips ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prevSlips.toLocaleString("vi-VN")} phiếu` } : {}),
                sparkline: [slipsSpark[0]!, slipsSpark[1]!, ...slipsSpark.slice(2)],
              },
            ],
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "kh-chart-in-out",
          title: "Nhập và xuất kho theo kỳ",
          subtitle: "Đối chiếu lưu chuyển giá trị nhập và xuất trong kỳ đang xem",
          span: "main",
          variant: "line",
          format: "money",
          currency: "VND",
          y_axis: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period }) => {
          const inbounds = db
            .records("phieu-nhap")
            .filter((r) => r.status === "da_nhap_kho" && isWithinDateRange(r.received_at, period.from, period.to));
          const outbounds = db
            .records("phieu-xuat")
            .filter((r) => r.status === "da_xuat_kho" && isWithinDateRange(r.dispatched_at, period.from, period.to));

          const buckets = buildPeriodBuckets(period);
          const labels = buckets.map((b) => b.label);
          const inValues = buckets.map((b) =>
            inbounds
              .filter((r) => isWithinDateRange(r.received_at, b.from, b.to))
              .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
          );
          const outValues = buckets.map((b) =>
            outbounds
              .filter((r) => isWithinDateRange(r.dispatched_at, b.from, b.to))
              .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
          );

          const totalIn = inValues.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [
              { name: "Giá trị nhập kho", color: "info", values: inValues },
              { name: "Giá trị xuất kho", color: "warning", values: outValues },
            ],
            summary: formatVnd(totalIn),
            delta: periodBadgeLabel(period),
            delta_tone: "info",
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "kh-chart-category-value",
          title: "Tồn kho theo nhóm vật tư",
          subtitle: "Phân bổ vốn lưu kho tại thời điểm hiện tại",
          span: "side",
          variant: "bar",
          format: "money",
          currency: "VND",
          y_axis: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db }) => {
          const goods = db.records("hang-hoa");
          const shortLabels: Record<string, string> = {
            vat_tu_dien: "Điện",
            linh_kien_co_khi: "Cơ khí",
            bao_bi_dong_goi: "Bao bì",
            phu_kien_lap_rap: "Lắp ráp",
            thiet_bi_an_toan: "Bảo hộ",
          };
          const labels = WAREHOUSE_CATEGORIES.map((c) => shortLabels[c.value] ?? c.label);
          const values = WAREHOUSE_CATEGORIES.map((c) =>
            goods
              .filter((r) => r.category === c.value)
              .reduce((s, r) => s + Number(r.stock_qty ?? 0) * Number(r.unit_cost ?? 0), 0),
          );
          const total = values.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [{ name: "Giá trị tồn kho", color: "info", values }],
            summary: formatVnd(total),
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "kh-table-low-stock",
          title: "Hàng hoá dưới mức tối thiểu cần bổ sung",
          span: "full",
          resource: "hang-hoa",
          columns: [
            { type: "text", name: "code", label: "Mã hàng", mono: true },
            { type: "text", name: "name", label: "Tên hàng hoá", limit: 34 },
            { type: "text", name: "supplier.name", label: "Nhà cung cấp", limit: 24 },
            { type: "number", name: "stock_qty", label: "Tồn kho" },
            { type: "number", name: "min_stock", label: "Mức tối thiểu" },
            { type: "badge", name: "stock_status", label: "Mức tồn", options: STOCK_STATUS_BADGES },
          ],
        },
        filter: (rec) => Number(rec.stock_qty ?? 0) <= Number(rec.min_stock ?? 0),
        sort: { column: "stock_qty", direction: "asc" },
        limit: 8,
      },
    ],
  },
  resources: khoHangResources,
  customPages: [
    {
      slug: "hang-sap-het",
      title: "Hàng sắp hết",
      description: "Rà soát các mặt hàng đã hết tồn hoặc chạm mức tối thiểu, ước tính ngân sách nhập bù và tạo nhanh phiếu nhập đề xuất.",
      icon: "warning",
      actions: [
        {
          type: "custom",
          name: "tao-phieu-nhap-bu",
          label: "Lập phiếu nhập đề xuất nhanh",
          icon: "inbox",
          color: "info",
          confirm: {
            kind: "confirm",
            title: "Tạo bản nháp phiếu nhập kho cho tối đa 3 mặt hàng thiếu tồn nhất?",
            description: "Phiếu mới sẽ xuất hiện ở mục Phiếu nhập ở trạng thái Chờ kiểm đếm.",
            confirm_label: "Tạo phiếu đề xuất",
          },
        },
      ],
      actionHandlers: {
        "tao-phieu-nhap-bu": ({ db, createRecord }) => {
          const lowItems = [...db.records("hang-hoa")]
            .filter((r) => Number(r.stock_qty ?? 0) <= Number(r.min_stock ?? 0))
            .sort((a, b) => Number(a.stock_qty ?? 0) - Number(b.stock_qty ?? 0))
            .slice(0, 3);
          if (lowItems.length === 0) {
            return {
              notification: { status: "info", title: "Hiện không có mặt hàng nào dưới định mức tối thiểu" },
            };
          }
          const primarySupplier = String(lowItems[0]!.supplier_id ?? "1");
          const lines = lowItems.map((it, idx) => {
            const needQty = Math.max(10, Number(it.max_stock ?? 40) - Number(it.stock_qty ?? 0));
            return {
              item_id: `bu-${idx + 1}`,
              product_id: it._key,
              product_name: String(it.name),
              quantity: needQty,
              unit_cost: Number(it.unit_cost ?? 100_000),
            };
          });
          const totalQty = lines.reduce((s, l) => s + l.quantity, 0);
          const totalAmount = lines.reduce((s, l) => s + l.quantity * l.unit_cost, 0);
          const nextNum = db.records("phieu-nhap", { includeTrashed: true, ignoreContext: true }).length + 2001;
          const created = createRecord("phieu-nhap", {
            code: `PN-${nextNum}`,
            supplier_id: primarySupplier,
            warehouse: db.contextValue ?? "kho-bac",
            received_at: workHoursIso(db.anchorDate, 0, 14, 0),
            received_by: "Phạm Đức Thịnh",
            items: lines,
            total_qty: totalQty,
            total_amount: totalAmount,
            status: "cho_kiem_dem",
            notes: "Phiếu nhập đề xuất tạo tự động từ màn hình Hàng sắp hết.",
          });
          return {
            notification: {
              status: "success",
              title: `Đã tạo phiếu nhập đề xuất ${String(created.code)} (${lines.length} mặt hàng)`,
            },
          };
        },
      },
      widgets: [
        {
          type: "stats",
          schema: { type: "stats", id: "kh-low-stock-stats", span: "full" },
          compute: ({ db }) => {
            const goods = db.records("hang-hoa");
            const outOfStock = goods.filter((r) => Number(r.stock_qty ?? 0) <= 0);
            const lowOnly = goods.filter(
              (r) => Number(r.stock_qty ?? 0) > 0 && Number(r.stock_qty ?? 0) <= Number(r.min_stock ?? 0),
            );
            const needAll = [...outOfStock, ...lowOnly];
            const estimatedBudget = needAll.reduce((sum, r) => {
              const target = Math.max(Number(r.min_stock ?? 10), Number(r.max_stock ?? 40));
              const deficit = Math.max(0, target - Number(r.stock_qty ?? 0));
              return sum + deficit * Number(r.unit_cost ?? 0);
            }, 0);
            return {
              stats: [
                {
                  label: "Mặt hàng đã hết tồn",
                  value: outOfStock.length,
                  format: "number",
                  description: "Cần đặt hàng khẩn cấp trong ngày",
                  icon: "flag",
                  color: outOfStock.length > 0 ? "danger" : "success",
                },
                {
                  label: "Mặt hàng chạm mức tối thiểu",
                  value: lowOnly.length,
                  format: "number",
                  description: "Đang dưới ngưỡng tồn an toàn",
                  icon: "warning",
                  color: lowOnly.length > 0 ? "warning" : "success",
                },
                {
                  label: "Dự toán ngân sách nhập bù",
                  value: estimatedBudget,
                  format: "money",
                  currency: "VND",
                  description: "Tính theo đơn giá vốn lên mức tối đa",
                  icon: "coins",
                  color: "info",
                },
              ],
            };
          },
        },
      ],
      tableFilters: {
        "bang-hang-sap-het": (rec) => Number(rec.stock_qty ?? 0) <= Number(rec.min_stock ?? 0),
      },
      blocks: [
        {
          type: "widgets",
          id: "chi-so-canh-bao-ton",
          title: "Tổng hợp cảnh báo thiếu hụt tồn kho",
          widgets: [{ type: "stats", id: "kh-low-stock-stats", span: "full" }],
        },
        {
          type: "table",
          id: "bang-hang-sap-het",
          title: "Danh sách hàng hoá cần nhập bổ sung",
          description: "Sắp xếp từ mặt hàng hết tồn để bộ phận mua hàng xử lý trước.",
          resource: "hang-hoa",
          table: {
            per_page: 10,
            default_sort: { column: "stock_qty", direction: "asc" },
            columns: [
              { type: "text", name: "code", label: "Mã hàng", mono: true, searchable: true, sortable: true },
              { type: "text", name: "name", label: "Tên hàng hoá", limit: 30, searchable: true, sortable: true },
              { type: "badge", name: "category", label: "Nhóm", options: CATEGORY_BADGES },
              { type: "text", name: "supplier.name", label: "Nhà cung cấp", limit: 22, searchable: true },
              { type: "number", name: "stock_qty", label: "Tồn kho", sortable: true },
              { type: "number", name: "min_stock", label: "Tối thiểu", sortable: true },
              { type: "badge", name: "stock_status", label: "Trạng thái", options: STOCK_STATUS_BADGES },
            ],
            filters: [
              { type: "select", name: "stock_status", label: "Mức tồn", display: "chips", options: STOCK_STATUS_CHOICES },
              { type: "select", name: "category", label: "Nhóm vật tư", options: CATEGORY_CHOICES },
            ],
          },
        },
        {
          type: "form",
          id: "cau-hinh-canh-bao",
          title: "Quy tắc cảnh báo và bổ sung định mức",
          description: "Thiết lập người phụ trách mua hàng và số ngày dự phòng đặt bổ sung.",
          submit_label: "Lưu cấu hình cảnh báo",
          can_save: true,
          form: {
            columns: 2,
            sections: [
              {
                columns: 2,
                fields: [
                  { type: "text", name: "purchasing_owner", label: "Người phụ trách mua hàng", required: true, max_length: 80 },
                  { type: "number", name: "safety_lead_days", label: "Số ngày dự phòng giao hàng", required: true, min: 1, max: 30, suffix: "ngày" },
                  { type: "toggle", name: "auto_alert_enabled", label: "Gửi cảnh báo tự động khi chạm mức tối thiểu", default: true },
                  { type: "textarea", name: "reorder_note", label: "Ghi chú ưu tiên đặt hàng", required: true, span: "full", rows: 3 },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
  seed: seedKhoHang,
});
