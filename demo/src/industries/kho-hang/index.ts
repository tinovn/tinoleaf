// `kho-hang` (Kho hàng) industry declaration:
// - Palette `slate`, font `plex`, corners `soft`.
// - Dashboard: 4 live inventory KPIs, Line chart comparing daily inbound vs outbound value,
//   Bar chart of current inventory value by warehouse category, and table of items below minimum stock.
// - Custom operational page "Hàng sắp hết" (`hang-sap-het`) with replenishment cost estimation,
//   low-stock table, quick purchase-receipt draft generator, and alert configuration form.
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
  workHoursIso,
} from "../../data";
import { defineIndustry } from "../types";
import { khoHangResources } from "./resources";
import {
  CATEGORY_BADGES,
  CATEGORY_CHOICES,
  STOCK_STATUS_BADGES,
  STOCK_STATUS_CHOICES,
} from "./resources/shared";
import { seedKhoHang, WAREHOUSE_CATEGORIES, WAREHOUSE_SITES } from "./seed";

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
          const belowMinCount = goods.filter(
            (r) => Number(r.stock_qty ?? 0) <= Number(r.min_stock ?? 0),
          ).length;

          const curIn = inbounds
            .filter((r) => isWithinDateRange(r.received_at, period.from, period.to))
            .reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
          const prevIn = inbounds
            .filter((r) => isWithinDateRange(r.received_at, previousPeriod.from, previousPeriod.to))
            .reduce((s, r) => s + Number(r.total_amount ?? 0), 0);

          const curOut = outbounds
            .filter((r) => isWithinDateRange(r.dispatched_at, period.from, period.to))
            .reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
          const prevOut = outbounds
            .filter((r) => isWithinDateRange(r.dispatched_at, previousPeriod.from, previousPeriod.to))
            .reduce((s, r) => s + Number(r.total_amount ?? 0), 0);

          const inSpark: number[] = [];
          const outSpark: number[] = [];
          for (let d = -6; d <= 0; d++) {
            const day = addDays(anchorDate, d);
            inSpark.push(
              inbounds
                .filter((r) => toHoChiMinhDate(r.received_at) === day)
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
            );
            outSpark.push(
              outbounds
                .filter((r) => toHoChiMinhDate(r.dispatched_at) === day)
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
            );
          }

          return {
            stats: [
              {
                label: "Tổng giá trị tồn kho hiện tại",
                value: totalInventoryVal,
                format: "money",
                currency: "VND",
                icon: "cube",
                color: "info",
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
                label: "Mặt hàng dưới mức tối thiểu",
                value: belowMinCount,
                format: "number",
                icon: "warning",
                color: belowMinCount > 0 ? "danger" : "success",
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
          title: "Lưu chuyển giá trị nhập và xuất kho theo ngày",
          subtitle: "Theo dõi cân đối lượng hàng nhập vào và xuất ra trong ngày",
          span: "main",
          variant: "line",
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
          const inbounds = db.records("phieu-nhap").filter((r) => r.status === "da_nhap_kho");
          const outbounds = db.records("phieu-xuat").filter((r) => r.status === "da_xuat_kho");

          const labels: string[] = [];
          const inValues: number[] = [];
          const outValues: number[] = [];

          for (let offset = -(daysCount - 1); offset <= 0; offset++) {
            const day = addDays(anchorDate, offset);
            labels.push(shortDayMonth(day));
            inValues.push(
              inbounds
                .filter((r) => toHoChiMinhDate(r.received_at) === day)
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
            );
            outValues.push(
              outbounds
                .filter((r) => toHoChiMinhDate(r.dispatched_at) === day)
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
            );
          }

          const totalIn = inValues.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [
              { name: "Giá trị nhập kho", color: "info", values: inValues },
              { name: "Giá trị xuất kho", color: "warning", values: outValues },
            ],
            summary: formatVnd(totalIn),
            delta: `${daysCount} ngày gần nhất`,
            delta_tone: "info",
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "kh-chart-category-value",
          title: "Giá trị tồn kho theo nhóm vật tư",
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
          const labels = WAREHOUSE_CATEGORIES.map((c) => c.label);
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
            { type: "text", name: "name", label: "Tên hàng hoá" },
            { type: "text", name: "supplier.name", label: "Nhà cung cấp" },
            { type: "number", name: "stock_qty", label: "Tồn thực tế" },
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
                { label: "Mặt hàng đã hết tồn", value: outOfStock.length, format: "number", icon: "flag", color: outOfStock.length > 0 ? "danger" : "success" },
                { label: "Mặt hàng chạm mức tối thiểu", value: lowOnly.length, format: "number", icon: "warning", color: lowOnly.length > 0 ? "warning" : "success" },
                { label: "Dự toán ngân sách nhập bù", value: estimatedBudget, format: "money", currency: "VND", icon: "coins", color: "info" },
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
              { type: "text", name: "name", label: "Tên hàng hoá", searchable: true, sortable: true },
              { type: "badge", name: "category", label: "Nhóm vật tư", options: CATEGORY_BADGES },
              { type: "text", name: "supplier.name", label: "Nhà cung cấp", searchable: true },
              { type: "number", name: "stock_qty", label: "Tồn thực tế", sortable: true },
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
