// `dao-tao` (Trung tâm đào tạo) industry declaration.
// Palette: ocean, Font: nunito, Corners: round.
// Dashboard uses grouped_bar (invoiced vs collected tuition by week) + bar (students by program) + table of upcoming/active classes.
// Custom page: `lich-day-hom-nay` ("Lịch dạy hôm nay").
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
} from "../../data";
import { defineIndustry } from "../types";
import { diemDanhResource } from "./resource-diem-danh";
import { giaoVienResource } from "./resource-giao-vien";
import { hocPhiResource } from "./resource-hoc-phi";
import { hocVienResource } from "./resource-hoc-vien";
import { lopHocResource } from "./resource-lop-hoc";
import { seedDaoTao } from "./seed";
import {
  ATTENDANCE_STATUS_BADGES,
  CLASS_STATUS_BADGES,
  PROGRAM_BADGES,
  SESSION_SLOT_CHOICES,
  TRAINING_CAMPUSES,
  TRAINING_PROGRAMS,
} from "./shared";

export default defineIndustry({
  id: "dao-tao",
  name: "Trung tâm đào tạo",
  description:
    "Điều phối lớp học theo khoá, quản lý hồ sơ học viên, phân công giáo viên, theo dõi công nợ học phí và điểm danh từng buổi.",
  icon: "blocks",
  area: "staff",
  environmentLabel: "Bản dùng thử",
  appearance: {
    palette: "ocean",
    font: "nunito",
    corners: "round",
  },
  me: {
    id: "1",
    name: "Cô Phạm Thu Hà",
    email: "giao.vu.truong@example.com",
    roles: "Quản lý đào tạo",
  },
  demoLogins: [
    {
      label: "Quản lý đào tạo (Phạm Thu Hà)",
      email: "giao.vu.truong@example.com",
      password: "demo-dao-tao-2026",
    },
    {
      label: "Kế toán học phí (Lê Hoàng Nam)",
      email: "ke.toan.hoc.phi@example.com",
      password: "demo-dao-tao-2026",
    },
  ],
  contextPicker: {
    label: "Cơ sở đào tạo",
    allLabel: "Tất cả cơ sở",
    initialValue: null,
    options: TRAINING_CAMPUSES,
    filterRecord: (_resourceSlug, record, campus) => String(record.campus ?? "co-so-q3") === campus,
  },
  notifications: {},
  navigation: [
    {
      items: [
        { page: "", label: "Tổng quan", icon: "gauge" },
        {
          page: "lich-day-hom-nay",
          label: "Lịch dạy hôm nay",
          icon: "clock",
          badge: (db) =>
            db.records("diem-danh").filter((r) => toHoChiMinhDate(r.session_date) === db.anchorDate).length,
        },
      ],
    },
    {
      label: "Quản lý học vụ",
      items: [
        {
          page: "lop-hoc",
          label: "Lớp học",
          icon: "blocks",
          badge: (db) => db.records("lop-hoc").filter((r) => r.status === "tuyen_sinh").length,
        },
        { page: "hoc-vien", label: "Học viên", icon: "users" },
        { page: "giao-vien", label: "Giáo viên", icon: "user" },
      ],
    },
    {
      label: "Tài chính và chuyên cần",
      items: [
        {
          page: "hoc-phi",
          label: "Học phí",
          icon: "coins",
          badge: (db) => db.records("hoc-phi").filter((r) => Number(r.remaining_amount ?? 0) > 0).length,
        },
        { page: "diem-danh", label: "Điểm danh", icon: "check" },
      ],
    },
  ],
  dashboard: {
    title: "Tổng quan trung tâm đào tạo",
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
        schema: { type: "stats", id: "dt-kpi-overview", span: "full" },
        compute: ({ db, period, previousPeriod, compare, anchorDate }) => {
          const classes = db.records("lop-hoc");
          const invoices = db.records("hoc-phi");
          const attendance = db.records("diem-danh");

          const curInvoices = invoices.filter((r) => isWithinDateRange(r.issued_at, period.from, period.to));
          const prevInvoices = invoices.filter((r) =>
            isWithinDateRange(r.issued_at, previousPeriod.from, previousPeriod.to),
          );
          const curCollected = curInvoices.reduce((s, r) => s + Number(r.paid_amount ?? 0), 0);
          const prevCollected = prevInvoices.reduce((s, r) => s + Number(r.paid_amount ?? 0), 0);
          const totalDebt = invoices.reduce((s, r) => s + Number(r.remaining_amount ?? 0), 0);
          const activeClasses = classes.filter((r) => r.status === "dang_hoc").length;

          const curAtt = attendance.filter((r) => isWithinDateRange(r.session_date, period.from, period.to));
          const prevAtt = attendance.filter((r) =>
            isWithinDateRange(r.session_date, previousPeriod.from, previousPeriod.to),
          );
          const curPresentRate =
            curAtt.length > 0
              ? (curAtt.filter((r) => r.status === "co_mat" || r.status === "di_muon").length / curAtt.length) * 100
              : 0;
          const prevPresentRate =
            prevAtt.length > 0
              ? (prevAtt.filter((r) => r.status === "co_mat" || r.status === "di_muon").length / prevAtt.length) * 100
              : 0;

          const revSpark: number[] = [];
          const attSpark: number[] = [];
          for (let d = -6; d <= 0; d++) {
            const day = addDays(anchorDate, d);
            revSpark.push(
              invoices
                .filter((r) => toHoChiMinhDate(r.issued_at) === day)
                .reduce((s, r) => s + Number(r.paid_amount ?? 0), 0),
            );
            const dayAtt = attendance.filter((r) => toHoChiMinhDate(r.session_date) === day);
            attSpark.push(dayAtt.filter((r) => r.status === "co_mat" || r.status === "di_muon").length);
          }

          return {
            stats: [
              {
                label: "Học phí thực thu trong kỳ",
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
                label: "Lớp đang giảng dạy",
                value: activeClasses,
                format: "number",
                icon: "blocks",
                color: "info",
              },
              {
                label: "Tỉ lệ chuyên cần",
                value: Number(curPresentRate.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "check",
                color: curPresentRate >= 85 ? "success" : "warning",
                ...(compare ? { previous_value: `${prevPresentRate.toFixed(1).replace(".", ",")}%` } : {}),
                sparkline: [attSpark[0]!, attSpark[1]!, ...attSpark.slice(2)],
              },
              {
                label: "Công nợ học phí chưa thu",
                value: totalDebt,
                format: "money",
                currency: "VND",
                icon: "warning",
                color: totalDebt > 0 ? "warning" : "success",
              },
            ],
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "dt-chart-tuition-weekly",
          title: "Học phí phát sinh và thực thu theo tuần",
          subtitle: "So sánh tổng giá trị phiếu học phí lập mới với số tiền thực thu trong từng tuần",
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
          const invoices = db.records("hoc-phi");
          const labels: string[] = [];
          const billed: number[] = [];
          const collected: number[] = [];
          for (let w = weeks - 1; w >= 0; w--) {
            const toDay = addDays(anchorDate, -w * 7);
            const fromDay = addDays(toDay, -6);
            labels.push(`${shortDayMonth(fromDay)}-${shortDayMonth(toDay)}`);
            const bucket = invoices.filter((r) => isWithinDateRange(r.issued_at, fromDay, toDay));
            billed.push(bucket.reduce((s, r) => s + Number(r.total_amount ?? 0), 0));
            collected.push(bucket.reduce((s, r) => s + Number(r.paid_amount ?? 0), 0));
          }
          const totalCollected = collected.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [
              { name: "Học phí phát sinh", color: "info", values: billed },
              { name: "Thực thu", color: "success", values: collected },
            ],
            summary: formatVnd(totalCollected),
            delta: `${weeks} tuần gần nhất`,
            delta_tone: "info",
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "dt-chart-program-students",
          title: "Học viên theo chương trình đào tạo",
          subtitle: "Phân bổ tổng học viên đang theo học tại các bộ môn",
          span: "side",
          variant: "bar",
          format: "number",
          y_axis: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db }) => {
          const classes = db.records("lop-hoc");
          const labels = TRAINING_PROGRAMS.map((p) => p.label);
          const values = TRAINING_PROGRAMS.map((p) =>
            classes
              .filter((c) => c.program === p.value)
              .reduce((sum, c) => sum + Number(c.enrolled_count ?? 0), 0),
          );
          const total = values.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [{ name: "Số học viên", color: "info", values }],
            summary: `${total.toLocaleString("vi-VN")} học viên`,
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "dt-table-opening-classes",
          title: "Lớp học đang tuyển sinh và mới khai giảng",
          span: "full",
          resource: "lop-hoc",
          columns: [
            { type: "text", name: "code", label: "Mã lớp", mono: true },
            { type: "text", name: "name", label: "Tên lớp học" },
            { type: "badge", name: "program", label: "Chương trình", options: PROGRAM_BADGES },
            { type: "text", name: "teacher.name", label: "Giáo viên" },
            { type: "date", name: "start_date", label: "Khai giảng", format: "date" },
            { type: "number", name: "enrolled_count", label: "Sĩ số", suffix: "học viên" },
            { type: "badge", name: "status", label: "Trạng thái", options: CLASS_STATUS_BADGES },
          ],
        },
        filter: (rec) => rec.status === "tuyen_sinh" || rec.status === "dang_hoc",
        sort: { column: "start_date", direction: "desc" },
        limit: 8,
      },
    ],
  },
  resources: [lopHocResource, hocVienResource, giaoVienResource, hocPhiResource, diemDanhResource],
  customPages: [
    {
      slug: "lich-day-hom-nay",
      title: "Lịch dạy hôm nay",
      description: "Theo dõi sĩ số các ca học trong ngày, kiểm soát tình hình chuyên cần và ghi sổ bàn giao giáo vụ.",
      icon: "clock",
      actions: [
        {
          type: "custom",
          name: "xac-nhan-ca-sang",
          label: "Ghi nhận đủ sĩ số ca sáng",
          icon: "check",
          color: "success",
          confirm: {
            kind: "confirm",
            title: "Cập nhật trạng thái Có mặt cho các lượt đi muộn trong ca sáng hôm nay?",
            confirm_label: "Cập nhật ngay",
          },
        },
      ],
      actionHandlers: {
        "xac-nhan-ca-sang": ({ db, updateRecord }) => {
          const targets = db
            .records("diem-danh")
            .filter(
              (r) =>
                toHoChiMinhDate(r.session_date) === db.anchorDate &&
                r.session_slot === "sang" &&
                r.status === "di_muon",
            );
          for (const rec of targets) {
            updateRecord("diem-danh", rec._key, { status: "co_mat" });
          }
          return {
            notification: {
              status: "success",
              title: `Đã chốt chuyên cần ca sáng (${targets.length} lượt cập nhật)`,
            },
          };
        },
      },
      widgets: [
        {
          type: "stats",
          schema: { type: "stats", id: "dt-today-teaching-stats", span: "full" },
          compute: ({ db }) => {
            const todayRows = db
              .records("diem-danh")
              .filter((r) => toHoChiMinhDate(r.session_date) === db.anchorDate);
            const distinctClasses = new Set(todayRows.map((r) => String(r.class_id))).size;
            const presentCount = todayRows.filter((r) => r.status === "co_mat" || r.status === "di_muon").length;
            const absentCount = todayRows.filter(
              (r) => r.status === "vang_co_phep" || r.status === "vang_khong_phep",
            ).length;
            return {
              stats: [
                { label: "Lớp có ca dạy hôm nay", value: distinctClasses, format: "number", icon: "blocks", color: "info" },
                { label: "Học viên đã có mặt", value: presentCount, format: "number", icon: "check", color: "success" },
                { label: "Lượt vắng cần liên hệ", value: absentCount, format: "number", icon: "warning", color: "warning" },
              ],
            };
          },
        },
      ],
      tableFilters: {
        "bang-diem-danh-hom-nay": (rec, db) => toHoChiMinhDate(rec.session_date) === db.anchorDate,
      },
      blocks: [
        {
          type: "widgets",
          id: "chi-so-lich-day",
          title: "Tổng hợp chuyên cần trong ngày",
          widgets: [{ type: "stats", id: "dt-today-teaching-stats", span: "full" }],
        },
        {
          type: "table",
          id: "bang-diem-danh-hom-nay",
          title: "Danh sách điểm danh các ca học hôm nay",
          description: "Lọc nhanh theo ca học hoặc trạng thái chuyên cần để liên hệ kịp thời với học viên vắng mặt.",
          resource: "diem-danh",
          table: {
            per_page: 10,
            columns: [
              { type: "text", name: "code", label: "Mã phiếu", mono: true, searchable: true },
              { type: "text", name: "class.name", label: "Lớp học", searchable: true },
              { type: "text", name: "student.name", label: "Học viên", searchable: true },
              { type: "text", name: "teacher.name", label: "Giáo viên", searchable: true },
              { type: "toggle", name: "homework_done", label: "Đủ bài tập" },
              { type: "badge", name: "status", label: "Trạng thái", options: ATTENDANCE_STATUS_BADGES },
            ],
            filters: [
              {
                type: "select",
                name: "status",
                label: "Trạng thái",
                display: "chips",
                options: ATTENDANCE_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
              },
              { type: "select", name: "session_slot", label: "Ca học", options: SESSION_SLOT_CHOICES },
            ],
          },
        },
        {
          type: "form",
          id: "nhat-ky-giao-vu",
          title: "Nhật ký trực giáo vụ trong ngày",
          description: "Ghi nhận tình trạng phòng học, thiết bị trình chiếu và các lớp cần hỗ trợ thêm.",
          submit_label: "Lưu nhật ký giáo vụ",
          can_save: true,
          form: {
            columns: 2,
            sections: [
              {
                columns: 2,
                fields: [
                  { type: "text", name: "coordinator_name", label: "Nhân sự trực giáo vụ", required: true, max_length: 80 },
                  { type: "select", name: "shift", label: "Ca trực", required: true, default: "toi", options: SESSION_SLOT_CHOICES },
                  { type: "toggle", name: "rooms_ready", label: "Toàn bộ phòng học và thiết bị sẵn sàng", default: true },
                  { type: "textarea", name: "daily_note", label: "Ghi chú bàn giao học vụ", required: true, span: "full", rows: 3 },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
  seed: seedDaoTao,
});
