// `nha-hang` (Nhà hàng) industry declaration.
// Palette: lotus, Font: source, Corners: round.
// Dashboard uses 2-series line chart (lunch vs dinner shift revenue) + donut (menu category count/revenue) + today's reservations table.
// Custom page: `ca-phuc-vu` ("Ca phục vụ").
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
} from "../../data";
import { defineIndustry } from "../types";
import { banResource } from "./resource-ban";
import { datBanResource } from "./resource-dat-ban";
import { hoaDonResource } from "./resource-hoa-don";
import { monAnResource } from "./resource-mon-an";
import { nguyenLieuResource } from "./resource-nguyen-lieu";
import { seedNhaHang } from "./seed";
import {
  DISH_CATEGORIES,
  RESERVATION_STATUS_BADGES,
  RESTAURANT_ZONES,
  SHIFT_CHOICES,
  TABLE_STATUS_BADGES,
  ZONE_CHOICES,
} from "./shared";

export default defineIndustry({
  id: "nha-hang",
  name: "Nhà hàng",
  description:
    "Điều phối đặt bàn theo ca trưa tối, theo dõi sơ đồ bàn phục vụ, thực đơn món ăn, hoá đơn thanh toán và tồn kho nguyên liệu bếp.",
  icon: "crown",
  area: "staff",
  environmentLabel: "Bản dùng thử",
  appearance: {
    palette: "lotus",
    font: "source",
    corners: "round",
  },
  me: {
    id: "1",
    name: "Trần Quốc Bảo",
    email: "quan.ly.nha.hang@example.com",
    roles: "Quản lý sảnh và bếp",
  },
  demoLogins: [
    {
      label: "Quản lý nhà hàng (Trần Quốc Bảo)",
      email: "quan.ly.nha.hang@example.com",
      password: "demo-nha-hang-2026",
    },
    {
      label: "Thu ngân trưởng (Lê Ngọc Bích)",
      email: "thu.ngan.ca.toi@example.com",
      password: "demo-nha-hang-2026",
    },
  ],
  contextPicker: {
    label: "Khu vực phục vụ",
    allLabel: "Toàn bộ nhà hàng",
    initialValue: null,
    options: RESTAURANT_ZONES,
    filterRecord: (resourceSlug, record, zone) => {
      if (resourceSlug === "mon-an" || resourceSlug === "nguyen-lieu") return true;
      return String(record.zone ?? "tang-tret") === zone;
    },
  },
  notifications: {},
  navigation: [
    {
      items: [
        { page: "", label: "Tổng quan", icon: "gauge" },
        {
          page: "ca-phuc-vu",
          label: "Ca phục vụ",
          icon: "clock",
          badge: (db) => db.records("ban").filter((r) => r.status === "dang_phuc_vu").length,
        },
      ],
    },
    {
      label: "Sảnh và tiếp đón",
      items: [
        {
          page: "dat-ban",
          label: "Đặt bàn",
          icon: "calendar",
          badge: (db) => db.records("dat-ban").filter((r) => r.status === "cho_xac_nhan").length,
        },
        { page: "ban", label: "Bàn", icon: "grid" },
        {
          page: "hoa-don",
          label: "Hoá đơn",
          icon: "clipboard",
          badge: (db) => db.records("hoa-don").filter((r) => r.status === "cho_thanh_toan").length,
        },
      ],
    },
    {
      label: "Thực đơn và kho bếp",
      items: [
        { page: "mon-an", label: "Món", icon: "layers" },
        {
          page: "nguyen-lieu",
          label: "Nguyên liệu",
          icon: "cube",
          badge: (db) =>
            db.records("nguyen-lieu").filter((r) => r.status === "sap_het" || r.status === "het_hang").length,
        },
      ],
    },
  ],
  dashboard: {
    title: "Tổng quan vận hành nhà hàng",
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
        schema: { type: "stats", id: "nh-kpi-overview", span: "full" },
        compute: ({ db, period, previousPeriod, compare, anchorDate }) => {
          const bills = db.records("hoa-don").filter((r) => r.status === "da_thanh_toan");
          const curBills = bills.filter((r) => isWithinDateRange(r.opened_at, period.from, period.to));
          const prevBills = bills.filter((r) => isWithinDateRange(r.opened_at, previousPeriod.from, previousPeriod.to));

          const curRev = curBills.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
          const prevRev = prevBills.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);

          const curGuests = curBills.reduce((s, r) => s + Number(r.guest_count ?? 0), 0);
          const prevGuests = prevBills.reduce((s, r) => s + Number(r.guest_count ?? 0), 0);

          const curAvgBill = curBills.length > 0 ? Math.round(curRev / curBills.length) : 0;
          const prevAvgBill = prevBills.length > 0 ? Math.round(prevRev / prevBills.length) : 0;

          const lowStock = db
            .records("nguyen-lieu")
            .filter((r) => r.status === "sap_het" || r.status === "het_hang").length;

          const revSpark: number[] = [];
          const guestSpark: number[] = [];
          for (let d = -6; d <= 0; d++) {
            const day = addDays(anchorDate, d);
            const dayBills = bills.filter((r) => toHoChiMinhDate(r.opened_at) === day);
            revSpark.push(dayBills.reduce((s, r) => s + Number(r.total_amount ?? 0), 0));
            guestSpark.push(dayBills.reduce((s, r) => s + Number(r.guest_count ?? 0), 0));
          }

          return {
            stats: [
              {
                label: "Doanh thu hoá đơn trong kỳ",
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
                label: "Lượt khách phục vụ",
                value: curGuests,
                format: "number",
                icon: "users",
                color: "info",
                badge: {
                  label: formatPercentDelta(curGuests, prevGuests),
                  color: curGuests >= prevGuests ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prevGuests.toLocaleString("vi-VN")} khách` } : {}),
                sparkline: [guestSpark[0]!, guestSpark[1]!, ...guestSpark.slice(2)],
              },
              {
                label: "Giá trị trung bình mỗi bàn",
                value: curAvgBill,
                format: "money",
                currency: "VND",
                icon: "clipboard",
                color: "info",
                ...(compare ? { previous_value: formatVnd(prevAvgBill) } : {}),
              },
              {
                label: "Nguyên liệu cần nhập gấp",
                value: lowStock,
                format: "number",
                icon: "warning",
                color: lowStock > 0 ? "danger" : "success",
              },
            ],
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "nh-chart-shift-revenue",
          title: "Doanh thu ca trưa và ca tối theo ngày",
          subtitle: "Theo dõi nhịp tiêu thụ giữa hai khung giờ phục vụ chính của nhà hàng",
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
          const days = range === "7d" ? 7 : range === "30d" ? 30 : 14;
          const bills = db.records("hoa-don").filter((r) => r.status === "da_thanh_toan");
          const labels: string[] = [];
          const lunch: number[] = [];
          const dinner: number[] = [];
          for (let offset = -(days - 1); offset <= 0; offset++) {
            const day = addDays(anchorDate, offset);
            labels.push(shortDayMonth(day));
            const dayBills = bills.filter((r) => toHoChiMinhDate(r.opened_at) === day);
            lunch.push(dayBills.filter((b) => b.shift === "trua").reduce((s, b) => s + Number(b.total_amount ?? 0), 0));
            dinner.push(dayBills.filter((b) => b.shift === "toi").reduce((s, b) => s + Number(b.total_amount ?? 0), 0));
          }
          const sumAll = lunch.reduce((a, b) => a + b, 0) + dinner.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [
              { name: "Ca trưa", color: "warning", values: lunch },
              { name: "Ca tối", color: "info", values: dinner },
            ],
            summary: formatVnd(sumAll),
            delta: `${days} ngày gần nhất`,
            delta_tone: "info",
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "nh-chart-menu-mix",
          title: "Cơ cấu món trong thực đơn",
          subtitle: "Phân bổ số món đang mở phục vụ theo từng nhóm thực đơn",
          span: "side",
          variant: "donut",
          format: "number",
          table_view: true,
          csv_download: true,
        },
        compute: ({ db }) => {
          const dishes = db.records("mon-an").filter((d) => Boolean(d.available));
          const labels = DISH_CATEGORIES.map((c) => c.label);
          const values = DISH_CATEGORIES.map((c) => dishes.filter((d) => d.category === c.value).length);
          return {
            labels,
            series: [{ name: "Số món đang phục vụ", values }],
            summary: `${dishes.length.toLocaleString("vi-VN")} món`,
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "nh-table-today-reservations",
          title: "Đặt bàn cần đón tiếp hôm nay",
          span: "full",
          resource: "dat-ban",
          columns: [
            { type: "text", name: "code", label: "Mã đặt bàn", mono: true },
            { type: "text", name: "guest_name", label: "Khách đặt" },
            { type: "text", name: "table.name", label: "Bàn bố trí" },
            { type: "date", name: "reserved_at", label: "Giờ hẹn", format: "datetime" },
            { type: "number", name: "party_size", label: "Số khách", suffix: "khách" },
            { type: "badge", name: "status", label: "Trạng thái", options: RESERVATION_STATUS_BADGES },
          ],
        },
        filter: (rec, db) => toHoChiMinhDate(rec.reserved_at) === db.anchorDate,
        limit: 8,
      },
    ],
  },
  resources: [datBanResource, banResource, monAnResource, hoaDonResource, nguyenLieuResource],
  customPages: [
    {
      slug: "ca-phuc-vu",
      title: "Ca phục vụ",
      description: "Theo dõi nhanh tình trạng toàn bộ bàn ăn trong ca, bàn cần dọn và sổ điều phối giữa sảnh với bếp.",
      icon: "clock",
      actions: [
        {
          type: "custom",
          name: "hoan-tat-don-ban-trong",
          label: "Xác nhận dọn xong tất cả bàn",
          icon: "check",
          color: "success",
          confirm: {
            kind: "confirm",
            title: "Chuyển toàn bộ bàn đang ở trạng thái Cần dọn về Bàn trống sẵn sàng?",
            confirm_label: "Hoàn tất dọn bàn",
          },
        },
      ],
      actionHandlers: {
        "hoan-tat-don-ban-trong": ({ db, updateRecord }) => {
          const dirty = db.records("ban").filter((b) => b.status === "can_don");
          for (const b of dirty) {
            updateRecord("ban", b._key, { status: "trong" });
          }
          return {
            notification: {
              status: "success",
              title: `Đã đưa ${dirty.length} bàn về trạng thái sẵn sàng đón khách`,
            },
          };
        },
      },
      widgets: [
        {
          type: "stats",
          schema: { type: "stats", id: "nh-shift-live-stats", span: "full" },
          compute: ({ db }) => {
            const tables = db.records("ban");
            const serving = tables.filter((t) => t.status === "dang_phuc_vu").length;
            const available = tables.filter((t) => t.status === "trong").length;
            const toClean = tables.filter((t) => t.status === "can_don").length;
            const pendingBills = db.records("hoa-don").filter((b) => b.status === "cho_thanh_toan").length;
            return {
              stats: [
                { label: "Bàn đang phục vụ", value: serving, format: "number", icon: "crown", color: "info" },
                { label: "Bàn trống sẵn sàng", value: available, format: "number", icon: "check", color: "success" },
                { label: "Bàn cần dọn gấp", value: toClean, format: "number", icon: "warning", color: "danger" },
                { label: "Hoá đơn chờ thanh toán", value: pendingBills, format: "number", icon: "coins", color: "warning" },
              ],
            };
          },
        },
      ],
      blocks: [
        {
          type: "widgets",
          id: "chi-so-ca-phuc-vu",
          title: "Trạng thái sảnh hiện tại",
          widgets: [{ type: "stats", id: "nh-shift-live-stats", span: "full" }],
        },
        {
          type: "table",
          id: "so-do-ban-trong-ca",
          title: "Danh sách trạng thái bàn trong ca",
          description: "Lọc theo khu vực hoặc tình trạng để điều phối khách vào bàn nhanh chóng.",
          resource: "ban",
          table: {
            per_page: 10,
            columns: [
              { type: "text", name: "code", label: "Mã bàn", mono: true, searchable: true },
              { type: "text", name: "name", label: "Tên bàn", searchable: true, sortable: true },
              { type: "number", name: "seats", label: "Số ghế", suffix: "ghế", sortable: true },
              { type: "money", name: "min_spend", label: "Chi tiêu tối thiểu", currency: "VND" },
              { type: "badge", name: "status", label: "Trạng thái", options: TABLE_STATUS_BADGES },
            ],
            filters: [
              { type: "select", name: "zone", label: "Khu vực", options: ZONE_CHOICES },
              {
                type: "select",
                name: "status",
                label: "Trạng thái",
                display: "chips",
                options: TABLE_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
              },
            ],
          },
        },
        {
          type: "form",
          id: "dieu-phoi-ca-bep",
          title: "Sổ điều phối ca sảnh và bếp",
          description: "Cập nhật nhịp ra món và ghi chú các bàn tiệc lớn cho ca phục vụ hiện tại.",
          submit_label: "Lưu thông tin ca",
          can_save: true,
          form: {
            columns: 2,
            sections: [
              {
                columns: 2,
                fields: [
                  { type: "text", name: "shift_manager", label: "Quản lý ca trực", required: true, max_length: 80 },
                  { type: "select", name: "current_shift", label: "Ca hiện tại", required: true, default: "toi", options: SHIFT_CHOICES },
                  {
                    type: "select",
                    name: "kitchen_pace",
                    label: "Nhịp ra món của bếp",
                    required: true,
                    default: "on_dinh",
                    options: [
                      { value: "on_dinh", label: "Ra món đúng thời gian chuẩn" },
                      { value: "cao_diem", label: "Giờ cao điểm, chờ thêm 5 đến 10 phút" },
                      { value: "qua_tai", label: "Bếp đang tải cao, ưu tiên món khai vị nhanh" },
                    ],
                  },
                  { type: "toggle", name: "accepting_walkins", label: "Đang nhận thêm khách vãng lai", default: true },
                  { type: "textarea", name: "handover_note", label: "Ghi chú bàn tiệc và món cần ưu tiên", required: true, span: "full", rows: 3 },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
  seed: seedNhaHang,
});
