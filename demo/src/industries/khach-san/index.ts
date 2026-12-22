// `khach-san` (Khách sạn) industry declaration.
// Palette: amber, Font: source, Corners: soft.
// Dashboard uses area_hero (daily room + service revenue) + bar (revenue by room type) + today's check-in/out table.
// Custom page: `nhan-tra-phong-hom-nay` ("Nhận và trả phòng hôm nay").
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
} from "../../data";
import { defineIndustry } from "../types";
import { datPhongResource } from "./resource-dat-phong";
import { dichVuThemResource } from "./resource-dich-vu-them";
import { donPhongResource } from "./resource-don-phong";
import { khachLuuTruResource } from "./resource-khach-luu-tru";
import { phongResource } from "./resource-phong";
import { seedKhachSan } from "./seed";
import {
  BOOKING_STATUS_BADGES,
  HOTEL_BUILDINGS,
  ROOM_TYPES,
  ROOM_TYPE_BADGES,
} from "./shared";

export default defineIndustry({
  id: "khach-san",
  name: "Khách sạn",
  description:
    "Điều hành đặt phòng theo ngày nhận trả, quản lý quỹ phòng và hạng phòng, hồ sơ khách lưu trú, dịch vụ phát sinh và buồng phòng.",
  icon: "key",
  area: "staff",
  environmentLabel: "Bản dùng thử",
  appearance: {
    palette: "amber",
    font: "source",
    corners: "soft",
  },
  me: {
    id: "1",
    name: "Đặng Minh Khôi",
    email: "truong.le.tan@example.com",
    roles: "Quản lý tiền sảnh",
  },
  demoLogins: [
    {
      label: "Quản lý tiền sảnh (Đặng Minh Khôi)",
      email: "truong.le.tan@example.com",
      password: "demo-khach-san-2026",
    },
    {
      label: "Giám sát buồng phòng (Nguyễn Thị Hoa)",
      email: "giam.sat.buong.phong@example.com",
      password: "demo-khach-san-2026",
    },
  ],
  contextPicker: {
    label: "Toà lưu trú",
    allLabel: "Toàn bộ khách sạn",
    initialValue: null,
    options: HOTEL_BUILDINGS,
    filterRecord: (_resourceSlug, record, building) => String(record.building ?? "toa-bien") === building,
  },
  notifications: {},
  navigation: [
    {
      items: [
        { page: "", label: "Tổng quan", icon: "gauge" },
        {
          page: "nhan-tra-phong-hom-nay",
          label: "Nhận và trả phòng hôm nay",
          icon: "clock",
          badge: (db) =>
            db
              .records("dat-phong")
              .filter(
                (r) =>
                  r.status !== "da_huy" &&
                  (String(r.check_in_date) === db.anchorDate || String(r.check_out_date) === db.anchorDate),
              ).length,
        },
      ],
    },
    {
      label: "Lễ tân và lưu trú",
      items: [
        {
          page: "dat-phong",
          label: "Đặt phòng",
          icon: "calendar",
          badge: (db) => db.records("dat-phong").filter((r) => r.status === "dang_o").length,
        },
        { page: "phong", label: "Phòng", icon: "key" },
        { page: "khach-luu-tru", label: "Khách lưu trú", icon: "users" },
      ],
    },
    {
      label: "Dịch vụ và buồng phòng",
      items: [
        {
          page: "dich-vu-them",
          label: "Dịch vụ thêm",
          icon: "layers",
          badge: (db) => db.records("dich-vu-them").filter((r) => r.status === "cho_phuc_vu").length,
        },
        {
          page: "don-phong",
          label: "Dọn phòng",
          icon: "check",
          badge: (db) => db.records("don-phong").filter((r) => r.status !== "hoan_tat").length,
        },
      ],
    },
  ],
  dashboard: {
    title: "Tổng quan vận hành khách sạn",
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
        schema: { type: "stats", id: "ks-kpi-overview", span: "full" },
        compute: ({ db, period, previousPeriod, compare, anchorDate }) => {
          const rooms = db.records("phong");
          const bookings = db.records("dat-phong").filter((b) => b.status !== "da_huy");

          const occupied = rooms.filter((r) => r.occupancy_status === "co_khach").length;
          const occupancyPct = rooms.length > 0 ? (occupied / rooms.length) * 100 : 0;

          const curBookings = bookings.filter((b) => isWithinDateRange(b.check_in_date, period.from, period.to));
          const prevBookings = bookings.filter((b) =>
            isWithinDateRange(b.check_in_date, previousPeriod.from, previousPeriod.to),
          );
          const curRev = curBookings.reduce((s, b) => s + Number(b.total_amount ?? 0), 0);
          const prevRev = prevBookings.reduce((s, b) => s + Number(b.total_amount ?? 0), 0);

          const todayTurnovers = bookings.filter(
            (b) => String(b.check_in_date) === anchorDate || String(b.check_out_date) === anchorDate,
          ).length;

          const pendingCleaning = db.records("don-phong").filter((t) => t.status !== "hoan_tat").length;

          const occSpark: number[] = [];
          const revSpark: number[] = [];
          for (let d = -6; d <= 0; d++) {
            const day = addDays(anchorDate, d);
            const activeOnDay = bookings.filter(
              (b) => String(b.check_in_date) <= day && String(b.check_out_date) > day,
            );
            occSpark.push(rooms.length > 0 ? Math.round((activeOnDay.length / rooms.length) * 100) : 0);
            revSpark.push(
              bookings
                .filter((b) => String(b.check_in_date) === day)
                .reduce((s, b) => s + Number(b.total_amount ?? 0), 0),
            );
          }

          return {
            stats: [
              {
                label: "Công suất phòng hiện tại",
                value: Number(occupancyPct.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "key",
                color: occupancyPct >= 60 ? "success" : "info",
                sparkline: [occSpark[0]!, occSpark[1]!, ...occSpark.slice(2)],
              },
              {
                label: "Doanh thu phòng và dịch vụ",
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
                label: "Lượt nhận và trả phòng hôm nay",
                value: todayTurnovers,
                format: "number",
                icon: "calendar",
                color: "info",
              },
              {
                label: "Phiếu dọn phòng chưa xong",
                value: pendingCleaning,
                format: "number",
                icon: "warning",
                color: pendingCleaning > 0 ? "warning" : "success",
              },
            ],
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "ks-chart-daily-revenue",
          title: "Doanh thu đặt phòng theo ngày nhận phòng",
          subtitle: "Tổng tiền phòng và dịch vụ thêm của các lượt lưu trú hợp lệ",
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
          const days = range === "7d" ? 7 : range === "30d" ? 30 : 14;
          const bookings = db.records("dat-phong").filter((b) => b.status !== "da_huy");
          const labels: string[] = [];
          const values: number[] = [];
          for (let offset = -(days - 1); offset <= 0; offset++) {
            const day = addDays(anchorDate, offset);
            labels.push(shortDayMonth(day));
            values.push(
              bookings
                .filter((b) => String(b.check_in_date) === day)
                .reduce((s, b) => s + Number(b.total_amount ?? 0), 0),
            );
          }
          const sum = values.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [{ name: "Doanh thu ngày", color: "warning", values }],
            summary: formatVnd(sum),
            delta: `${days} ngày gần nhất`,
            delta_tone: "info",
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "ks-chart-roomtype-revenue",
          title: "Doanh thu theo hạng phòng",
          subtitle: "Đóng góp doanh thu của từng nhóm hạng phòng trong kỳ đang xem",
          span: "side",
          variant: "bar",
          format: "money",
          currency: "VND",
          y_axis: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period }) => {
          const bookings = db
            .records("dat-phong")
            .filter((b) => b.status !== "da_huy" && isWithinDateRange(b.check_in_date, period.from, period.to));
          const labels = ROOM_TYPES.map((r) => r.label);
          const values = ROOM_TYPES.map((r) =>
            bookings.filter((b) => b.room_type === r.value).reduce((s, b) => s + Number(b.total_amount ?? 0), 0),
          );
          return {
            labels,
            series: [{ name: "Doanh thu", color: "success", values }],
            summary: formatVnd(values.reduce((a, b) => a + b, 0)),
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "ks-table-today-turnovers",
          title: "Khách nhận và trả phòng trong hôm nay",
          span: "full",
          resource: "dat-phong",
          columns: [
            { type: "text", name: "code", label: "Mã đặt phòng", mono: true },
            { type: "text", name: "guest.name", label: "Khách lưu trú" },
            { type: "text", name: "room.name", label: "Phòng nghỉ" },
            { type: "date", name: "check_in_date", label: "Nhận phòng", format: "date" },
            { type: "date", name: "check_out_date", label: "Trả phòng", format: "date" },
            { type: "money", name: "total_amount", label: "Tổng cộng", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: BOOKING_STATUS_BADGES },
          ],
        },
        filter: (rec, db) =>
          rec.status !== "da_huy" &&
          (String(rec.check_in_date) === db.anchorDate || String(rec.check_out_date) === db.anchorDate),
        limit: 10,
      },
    ],
  },
  resources: [datPhongResource, phongResource, khachLuuTruResource, dichVuThemResource, donPhongResource],
  customPages: [
    {
      slug: "nhan-tra-phong-hom-nay",
      title: "Nhận và trả phòng hôm nay",
      description: "Điều phối đồng bộ giữa tiền sảnh và bộ phận buồng phòng cho toàn bộ lượt nhận và trả phòng trong ngày.",
      icon: "clock",
      actions: [
        {
          type: "custom",
          name: "duyet-nhanh-buong-phong",
          label: "Duyệt sạch các phòng chờ kiểm tra",
          icon: "check",
          color: "success",
          confirm: {
            kind: "confirm",
            title: "Duyệt đạt chuẩn tất cả các phòng đang ở trạng thái Chờ giám sát duyệt?",
            confirm_label: "Duyệt sạch ngay",
          },
        },
      ],
      actionHandlers: {
        "duyet-nhanh-buong-phong": ({ db, updateRecord }) => {
          const waiting = db.records("don-phong").filter((t) => t.status === "cho_kiem_tra");
          for (const task of waiting) {
            updateRecord("don-phong", task._key, { status: "hoan_tat" });
            if (task.room_id) updateRecord("phong", String(task.room_id), { housekeeping_status: "sach_se" });
          }
          return {
            notification: {
              status: "success",
              title: `Đã duyệt sạch ${waiting.length} phòng cho lễ tân sẵn sàng giao chìa khoá`,
            },
          };
        },
      },
      widgets: [
        {
          type: "stats",
          schema: { type: "stats", id: "ks-frontdesk-today-stats", span: "full" },
          compute: ({ db }) => {
            const bookings = db.records("dat-phong").filter((b) => b.status !== "da_huy");
            const checkIns = bookings.filter((b) => String(b.check_in_date) === db.anchorDate).length;
            const checkOuts = bookings.filter((b) => String(b.check_out_date) === db.anchorDate).length;
            const readyRooms = db
              .records("phong")
              .filter((r) => r.occupancy_status === "trong" && r.housekeeping_status === "sach_se").length;
            const urgentCleaning = db
              .records("don-phong")
              .filter((t) => t.priority === "gap" && t.status !== "hoan_tat").length;
            return {
              stats: [
                { label: "Lượt nhận phòng hôm nay", value: checkIns, format: "number", icon: "key", color: "info" },
                { label: "Lượt trả phòng hôm nay", value: checkOuts, format: "number", icon: "clock", color: "warning" },
                { label: "Phòng trống đã dọn sạch", value: readyRooms, format: "number", icon: "check", color: "success" },
                { label: "Phiếu dọn ưu tiên gấp", value: urgentCleaning, format: "number", icon: "warning", color: "danger" },
              ],
            };
          },
        },
      ],
      tableFilters: {
        "danh-sach-nhan-tra-hom-nay": (rec, db) =>
          rec.status !== "da_huy" &&
          (String(rec.check_in_date) === db.anchorDate || String(rec.check_out_date) === db.anchorDate),
      },
      blocks: [
        {
          type: "widgets",
          id: "chi-so-tien-sanh",
          title: "Tiến độ đón và tiễn khách trong ngày",
          widgets: [{ type: "stats", id: "ks-frontdesk-today-stats", span: "full" }],
        },
        {
          type: "table",
          id: "danh-sach-nhan-tra-hom-nay",
          title: "Danh sách nhận và trả phòng trong ngày",
          description: "Tìm nhanh theo tên khách hoặc mã đặt phòng để làm thủ tục ngay tại quầy.",
          resource: "dat-phong",
          table: {
            per_page: 10,
            columns: [
              { type: "text", name: "code", label: "Mã đặt phòng", mono: true, searchable: true },
              { type: "text", name: "guest.name", label: "Khách lưu trú", searchable: true, sortable: true },
              { type: "text", name: "room.name", label: "Phòng xếp", searchable: true },
              { type: "badge", name: "room_type", label: "Hạng phòng", options: ROOM_TYPE_BADGES },
              { type: "date", name: "check_in_date", label: "Nhận phòng", format: "date" },
              { type: "date", name: "check_out_date", label: "Trả phòng", format: "date" },
              { type: "badge", name: "status", label: "Trạng thái", options: BOOKING_STATUS_BADGES },
            ],
            filters: [
              {
                type: "select",
                name: "status",
                label: "Trạng thái",
                display: "chips",
                options: BOOKING_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
              },
            ],
          },
        },
        {
          type: "form",
          id: "ghi-chu-tien-sanh",
          title: "Sổ giao ca lễ tân tiền sảnh",
          description: "Ghi nhận tình trạng phòng đón khách đoàn và yêu cầu đặc biệt cho ca trực kế tiếp.",
          submit_label: "Lưu sổ giao ca",
          can_save: true,
          form: {
            columns: 2,
            sections: [
              {
                columns: 2,
                fields: [
                  { type: "text", name: "front_desk_lead", label: "Trưởng ca lễ tân", required: true, max_length: 80 },
                  {
                    type: "select",
                    name: "duty_shift",
                    label: "Ca trực",
                    required: true,
                    default: "sang",
                    options: [
                      { value: "sang", label: "Ca sáng (06:00 - 14:00)" },
                      { value: "chieu", label: "Ca chiều (14:00 - 22:00)" },
                      { value: "dem", label: "Ca đêm (22:00 - 06:00)" },
                    ],
                  },
                  { type: "toggle", name: "vip_rooms_inspected", label: "Đã kiểm tra xong phòng hạng sang đón khách hôm nay", default: true },
                  { type: "textarea", name: "front_desk_note", label: "Nội dung bàn giao ca tiền sảnh", required: true, span: "full", rows: 3 },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
  seed: seedKhachSan,
});
