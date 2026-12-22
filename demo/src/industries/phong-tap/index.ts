// `phong-tap` (Phòng tập) industry declaration.
// Palette: violet, Font: inter, Corners: round.
// Dashboard uses grouped_bar (new signup vs renewal revenue by week) + donut (members by plan category) + expiring members table.
// Custom page: `hoi-vien-sap-het-han` ("Hội viên sắp hết hạn").
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
} from "../../data";
import { defineIndustry } from "../types";
import { goiTapResource } from "./resource-goi-tap";
import { hoiVienResource } from "./resource-hoi-vien";
import { huanLuyenVienResource } from "./resource-huan-luyen-vien";
import { lopTapResource } from "./resource-lop-tap";
import { phieuThuResource } from "./resource-phieu-thu";
import { seedPhongTap } from "./seed";
import {
  GYM_CLUBS,
  MEMBER_STATUS_BADGES,
  PLAN_CATEGORIES,
  PLAN_CATEGORY_CHOICES,
} from "./shared";

export default defineIndustry({
  id: "phong-tap",
  name: "Phòng tập",
  description:
    "Quản lý thẻ hội viên theo hạn gói tập, danh mục gói tập, lịch lớp tập nhóm, huấn luyện viên cá nhân và phiếu thu gia hạn.",
  icon: "bolt",
  area: "staff",
  environmentLabel: "Bản dùng thử",
  appearance: {
    palette: "violet",
    font: "inter",
    corners: "round",
  },
  me: {
    id: "1",
    name: "Vũ Bảo Châu",
    email: "quan.ly.cau.lac.bo@example.com",
    roles: "Quản lý câu lạc bộ",
  },
  demoLogins: [
    {
      label: "Quản lý câu lạc bộ (Vũ Bảo Châu)",
      email: "quan.ly.cau.lac.bo@example.com",
      password: "demo-phong-tap-2026",
    },
    {
      label: "Tư vấn hội viên (Hoàng Nhật Minh)",
      email: "tu.van.hoi.vien@example.com",
      password: "demo-phong-tap-2026",
    },
  ],
  contextPicker: {
    label: "Câu lạc bộ",
    allLabel: "Tất cả câu lạc bộ",
    initialValue: null,
    options: GYM_CLUBS,
    filterRecord: (resourceSlug, record, club) => {
      if (resourceSlug === "goi-tap") return true;
      return String(record.club ?? "clb-q1") === club;
    },
  },
  notifications: {},
  navigation: [
    {
      items: [
        { page: "", label: "Tổng quan", icon: "gauge" },
        {
          page: "hoi-vien-sap-het-han",
          label: "Hội viên sắp hết hạn",
          icon: "clock",
          badge: (db) => db.records("hoi-vien").filter((r) => r.status === "sap_het_han").length,
        },
      ],
    },
    {
      label: "Hội viên và gói tập",
      items: [
        { page: "hoi-vien", label: "Hội viên", icon: "users" },
        { page: "goi-tap", label: "Gói tập", icon: "layers" },
        {
          page: "phieu-thu",
          label: "Phiếu thu",
          icon: "coins",
          badge: (db) => db.records("phieu-thu").filter((r) => r.status === "cho_xac_nhan").length,
        },
      ],
    },
    {
      label: "Lịch tập và huấn luyện",
      items: [
        { page: "lop-tap", label: "Lớp tập", icon: "calendar" },
        { page: "huan-luyen-vien", label: "Huấn luyện viên", icon: "user" },
      ],
    },
  ],
  dashboard: {
    title: "Tổng quan hoạt động phòng tập",
    period: {
      presets: [
        { value: "7d", label: "7 ngày" },
        { value: "30d", label: "30 ngày" },
        { value: "quarter", label: "90 ngày" },
        { value: "year", label: "1 năm" },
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
        schema: { type: "stats", id: "pt-kpi-overview", span: "full" },
        compute: ({ db, period, previousPeriod, compare, anchorDate }) => {
          const members = db.records("hoi-vien");
          const receipts = db.records("phieu-thu").filter((r) => r.status === "da_thu");
          const classes = db.records("lop-tap").filter((c) => c.status !== "tam_hoan");

          const activeMembers = members.filter(
            (m) => m.status === "dang_hoat_dong" || m.status === "sap_het_han",
          ).length;
          const expiringSoon = members.filter((m) => m.status === "sap_het_han").length;

          const curReceipts = receipts.filter((r) => isWithinDateRange(r.issued_at, period.from, period.to));
          const prevReceipts = receipts.filter((r) =>
            isWithinDateRange(r.issued_at, previousPeriod.from, previousPeriod.to),
          );
          const curRev = curReceipts.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
          const prevRev = prevReceipts.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);

          const totalCap = classes.reduce((s, c) => s + Number(c.capacity ?? 0), 0);
          const totalReg = classes.reduce((s, c) => s + Number(c.registered_count ?? 0), 0);
          const fillRate = totalCap > 0 ? (totalReg / totalCap) * 100 : 0;

          const revSpark: number[] = [];
          const countSpark: number[] = [];
          for (let d = -6; d <= 0; d++) {
            const day = addDays(anchorDate, d);
            const dayRecs = receipts.filter((r) => toHoChiMinhDate(r.issued_at) === day);
            revSpark.push(dayRecs.reduce((s, r) => s + Number(r.total_amount ?? 0), 0));
            countSpark.push(dayRecs.length);
          }

          return {
            stats: [
              {
                label: "Hội viên đang hiệu lực",
                value: activeMembers,
                format: "number",
                icon: "users",
                color: "info",
                sparkline: [countSpark[0]!, countSpark[1]!, ...countSpark.slice(2)],
              },
              {
                label: "Doanh thu phiếu thu trong kỳ",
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
                label: "Hội viên sắp hết hạn (14 ngày)",
                value: expiringSoon,
                format: "number",
                icon: "clock",
                color: expiringSoon > 0 ? "warning" : "success",
              },
              {
                label: "Tỉ lệ lấp đầy lớp tập nhóm",
                value: Number(fillRate.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "bolt",
                color: fillRate >= 75 ? "success" : "info",
              },
            ],
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "pt-chart-signup-vs-renewal",
          title: "Doanh thu đăng ký mới và gia hạn theo tuần",
          subtitle: "Theo dõi cơ cấu doanh thu từ hội viên mới so với tỉ lệ tái tục hằng tuần",
          span: "main",
          variant: "grouped_bar",
          format: "money",
          currency: "VND",
          y_axis: true,
          table_view: true,
          csv_download: true,
          ranges: [
            { key: "4w", label: "4 tuần" },
            { key: "8w", label: "8 tuần" },
          ],
          default_range: "8w",
        },
        compute: ({ db, range, anchorDate }) => {
          const weeks = range === "4w" ? 4 : 8;
          const receipts = db.records("phieu-thu").filter((r) => r.status === "da_thu");
          const labels: string[] = [];
          const newSignups: number[] = [];
          const renewals: number[] = [];
          for (let w = weeks - 1; w >= 0; w--) {
            const toDay = addDays(anchorDate, -w * 7);
            const fromDay = addDays(toDay, -6);
            labels.push(`${shortDayMonth(fromDay)}-${shortDayMonth(toDay)}`);
            const bucket = receipts.filter((r) => isWithinDateRange(r.issued_at, fromDay, toDay));
            newSignups.push(
              bucket
                .filter((r) => r.receipt_type !== "gia_han")
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
            );
            renewals.push(
              bucket
                .filter((r) => r.receipt_type === "gia_han")
                .reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
            );
          }
          const sum = newSignups.reduce((a, b) => a + b, 0) + renewals.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [
              { name: "Đăng ký mới và kèm riêng", color: "info", values: newSignups },
              { name: "Gia hạn gói tập", color: "success", values: renewals },
            ],
            summary: formatVnd(sum),
            delta: `${weeks} tuần gần nhất`,
            delta_tone: "info",
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "pt-chart-plan-categories",
          title: "Hội viên theo nhóm gói tập",
          subtitle: "Phân bổ hội viên đang hoạt động theo loại quyền lợi sử dụng",
          span: "side",
          variant: "donut",
          format: "number",
          table_view: true,
          csv_download: true,
        },
        compute: ({ db }) => {
          const members = db.records("hoi-vien");
          const labels = PLAN_CATEGORIES.map((c) => c.label);
          const values = PLAN_CATEGORIES.map((c) => members.filter((m) => m.plan_category === c.value).length);
          return {
            labels,
            series: [{ name: "Số hội viên", values }],
            summary: `${members.length.toLocaleString("vi-VN")} hội viên`,
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "pt-table-expiring-members",
          title: "Hội viên sắp hết hạn cần tư vấn gia hạn",
          span: "full",
          resource: "hoi-vien",
          columns: [
            { type: "text", name: "code", label: "Mã hội viên", mono: true },
            { type: "text", name: "full_name", label: "Hội viên" },
            { type: "text", name: "plan.name", label: "Gói đang dùng" },
            { type: "date", name: "end_date", label: "Ngày hết hạn", format: "date" },
            { type: "number", name: "remaining_days", label: "Còn lại", suffix: "ngày" },
            { type: "badge", name: "status", label: "Trạng thái", options: MEMBER_STATUS_BADGES },
          ],
        },
        filter: (rec) => rec.status === "sap_het_han",
        sort: { column: "end_date", direction: "asc" },
        limit: 8,
      },
    ],
  },
  resources: [hoiVienResource, goiTapResource, lopTapResource, huanLuyenVienResource, phieuThuResource],
  customPages: [
    {
      slug: "hoi-vien-sap-het-han",
      title: "Hội viên sắp hết hạn",
      description: "Theo dõi danh sách hội viên sắp đến hạn gia hạn trong 14 ngày tới và lập kế hoạch chăm sóc tái tục.",
      icon: "clock",
      actions: [
        {
          type: "custom",
          name: "gui-nhac-gia-han",
          label: "Ghi nhận đã nhắc gia hạn nhóm 7 ngày",
          icon: "send",
          color: "info",
          confirm: {
            kind: "confirm",
            title: "Ghi nhận đã gửi thông báo ưu đãi gia hạn tới các hội viên còn từ 1 đến 7 ngày?",
            confirm_label: "Xác nhận đã gửi",
          },
        },
      ],
      actionHandlers: {
        "gui-nhac-gia-han": ({ db, updateRecord }) => {
          const urgent = db
            .records("hoi-vien")
            .filter(
              (m) => m.status === "sap_het_han" && Number(m.remaining_days ?? 99) >= 0 && Number(m.remaining_days ?? 99) <= 7,
            );
          for (const member of urgent) {
            updateRecord("hoi-vien", member._key, {
              notes: `Đã gửi lời nhắc ưu đãi gia hạn sớm vào ngày ${db.anchorDate}.`,
            });
          }
          return {
            notification: {
              status: "success",
              title: `Đã cập nhật nhật ký nhắc gia hạn cho ${urgent.length} hội viên`,
            },
          };
        },
      },
      widgets: [
        {
          type: "stats",
          schema: { type: "stats", id: "pt-expiring-buckets", span: "full" },
          compute: ({ db }) => {
            const members = db.records("hoi-vien");
            const within7 = members.filter(
              (m) => m.status === "sap_het_han" && Number(m.remaining_days ?? 99) <= 7,
            ).length;
            const days8to14 = members.filter(
              (m) => m.status === "sap_het_han" && Number(m.remaining_days ?? 0) > 7,
            ).length;
            const recentlyExpired = members.filter((m) => m.status === "da_het_han").length;
            return {
              stats: [
                { label: "Hết hạn trong 7 ngày tới", value: within7, format: "number", icon: "warning", color: "danger" },
                { label: "Hết hạn từ 8 đến 14 ngày", value: days8to14, format: "number", icon: "clock", color: "warning" },
                { label: "Đã hết hạn cần gọi lại", value: recentlyExpired, format: "number", icon: "users", color: "info" },
              ],
            };
          },
        },
      ],
      tableFilters: {
        "bang-hoi-vien-can-gia-han": (rec) => rec.status === "sap_het_han" || rec.status === "da_het_han",
      },
      blocks: [
        {
          type: "widgets",
          id: "chi-so-gia-han",
          title: "Phân nhóm hội viên cần liên hệ",
          widgets: [{ type: "stats", id: "pt-expiring-buckets", span: "full" }],
        },
        {
          type: "table",
          id: "bang-hoi-vien-can-gia-han",
          title: "Danh sách hội viên sắp hết hạn và vừa hết hạn",
          description: "Ưu tiên liên hệ những hội viên có tần suất tập đều đặn để giữ nhịp luyện tập liên tục.",
          resource: "hoi-vien",
          table: {
            per_page: 10,
            default_sort: { column: "end_date", direction: "asc" },
            columns: [
              { type: "text", name: "code", label: "Mã hội viên", mono: true, searchable: true },
              { type: "text", name: "full_name", label: "Hội viên", searchable: true, sortable: true },
              { type: "text", name: "plan.name", label: "Gói tập hiện tại", searchable: true },
              { type: "date", name: "end_date", label: "Ngày hết hạn", format: "date", sortable: true },
              { type: "number", name: "checkin_count_month", label: "Buổi tập tháng", suffix: "buổi", sortable: true },
              { type: "badge", name: "status", label: "Trạng thái", options: MEMBER_STATUS_BADGES },
            ],
            filters: [
              { type: "select", name: "plan_category", label: "Nhóm gói tập", options: PLAN_CATEGORY_CHOICES },
              {
                type: "select",
                name: "status",
                label: "Trạng thái",
                display: "chips",
                options: [
                  { value: "sap_het_han", label: "Sắp hết hạn" },
                  { value: "da_het_han", label: "Đã hết hạn" },
                ],
              },
            ],
          },
        },
        {
          type: "form",
          id: "ke-hoach-cham-soc-gia-han",
          title: "Kế hoạch chăm sóc gia hạn tuần này",
          description: "Thiết lập ưu đãi và kênh liên hệ áp dụng cho đội tư vấn hội viên.",
          submit_label: "Lưu kế hoạch chăm sóc",
          can_save: true,
          form: {
            columns: 2,
            sections: [
              {
                columns: 2,
                fields: [
                  { type: "text", name: "owner_name", label: "Phụ trách chiến dịch", required: true, max_length: 80 },
                  {
                    type: "select",
                    name: "renewal_offer",
                    label: "Ưu đãi gia hạn sớm",
                    required: true,
                    default: "tang_14_ngay",
                    options: [
                      { value: "tang_14_ngay", label: "Tặng thêm 14 ngày tập luyện" },
                      { value: "giam_10_phan_tram", label: "Giảm 10% phí gói từ 6 tháng" },
                      { value: "tang_2_buoi_kem", label: "Tặng 2 buổi hướng dẫn cá nhân" },
                    ],
                  },
                  {
                    type: "select",
                    name: "contact_channel",
                    label: "Kênh liên hệ ưu tiên",
                    required: true,
                    default: "goi_dien",
                    options: [
                      { value: "goi_dien", label: "Gọi điện tư vấn trực tiếp" },
                      { value: "quay_le_tan", label: "Trao đổi tại quầy khi hội viên đến tập" },
                      { value: "thu_dien_tu", label: "Gửi thư điện tử nhắc lịch" },
                    ],
                  },
                  { type: "toggle", name: "include_free_inbody", label: "Kèm lượt đo phân tích chỉ số cơ thể miễn phí", default: true },
                  { type: "textarea", name: "campaign_note", label: "Ghi chú cho đội tư vấn", required: true, span: "full", rows: 3 },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
  seed: seedPhongTap,
});
