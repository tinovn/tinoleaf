// `dao-tao` (Trung tâm đào tạo) industry declaration.
// Palette: ocean, Font: nunito, Corners: round.
// Dashboard uses grouped_bar (billed vs collected tuition aligned to period) + bar (students by program) + table of classes.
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
        compute: ({ db, period, previousPeriod, compare }) => {
          const invoices = db.records("hoc-phi");
          const attendance = db.records("diem-danh");

          const curInvoices = invoices.filter((r) => isWithinDateRange(r.issued_at, period.from, period.to));
          const prevInvoices = invoices.filter((r) =>
            isWithinDateRange(r.issued_at, previousPeriod.from, previousPeriod.to),
          );
          const curCollected = curInvoices.reduce((s, r) => s + Number(r.paid_amount ?? 0), 0);
          const prevCollected = prevInvoices.reduce((s, r) => s + Number(r.paid_amount ?? 0), 0);
          const curBilled = curInvoices.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
          const prevBilled = prevInvoices.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);

          const curAtt = attendance.filter((r) => isWithinDateRange(r.session_date, period.from, period.to));
          const prevAtt = attendance.filter((r) =>
            isWithinDateRange(r.session_date, previousPeriod.from, previousPeriod.to),
          );
          const curPresent = curAtt.filter((r) => r.status === "co_mat" || r.status === "di_muon").length;
          const prevPresent = prevAtt.filter((r) => r.status === "co_mat" || r.status === "di_muon").length;
          const curPresentRate = curAtt.length > 0 ? (curPresent / curAtt.length) * 100 : 0;
          const prevPresentRate = prevAtt.length > 0 ? (prevPresent / prevAtt.length) * 100 : 0;

          // Build 6 evenly-spaced sparkline buckets across the active period for every tile.
          const bucketCount = 6;
          const spanDays = Math.max(1, period.days);
          const step = Math.max(1, Math.ceil(spanDays / bucketCount));
          const collectedSpark: number[] = [];
          const billedSpark: number[] = [];
          const countSpark: number[] = [];
          const rateSpark: number[] = [];
          for (let i = 0; i < bucketCount; i++) {
            const bFrom = addDays(period.from, i * step);
            const bTo = i === bucketCount - 1 ? period.to : addDays(period.from, (i + 1) * step - 1);
            const bInv = curInvoices.filter((r) => isWithinDateRange(r.issued_at, bFrom, bTo));
            const bAtt = curAtt.filter((r) => isWithinDateRange(r.session_date, bFrom, bTo));
            collectedSpark.push(bInv.reduce((s, r) => s + Number(r.paid_amount ?? 0), 0));
            billedSpark.push(bInv.reduce((s, r) => s + Number(r.total_amount ?? 0), 0));
            countSpark.push(bInv.length);
            rateSpark.push(
              bAtt.length > 0
                ? Math.round((bAtt.filter((r) => r.status === "co_mat" || r.status === "di_muon").length / bAtt.length) * 100)
                : 88,
            );
          }

          return {
            stats: [
              {
                label: "Học phí thực thu",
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
                sparkline: [collectedSpark[0]!, collectedSpark[1]!, ...collectedSpark.slice(2)],
              },
              {
                label: "Học phí phát sinh",
                value: curBilled,
                format: "money",
                currency: "VND",
                icon: "clipboard",
                color: "info",
                badge: {
                  label: formatPercentDelta(curBilled, prevBilled),
                  color: curBilled >= prevBilled ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevBilled) } : {}),
                sparkline: [billedSpark[0]!, billedSpark[1]!, ...billedSpark.slice(2)],
              },
              {
                label: "Phiếu học phí đã lập",
                value: curInvoices.length,
                format: "number",
                icon: "blocks",
                color: "info",
                badge: {
                  label: formatPercentDelta(curInvoices.length, prevInvoices.length),
                  color: curInvoices.length >= prevInvoices.length ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prevInvoices.length.toLocaleString("vi-VN")} phiếu` } : {}),
                sparkline: [countSpark[0]!, countSpark[1]!, ...countSpark.slice(2)],
              },
              {
                label: "Tỉ lệ chuyên cần",
                value: Number(curPresentRate.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "check",
                color: curPresentRate >= 85 ? "success" : "warning",
                badge: {
                  label: formatPercentDelta(curPresentRate, prevPresentRate),
                  color: curPresentRate >= prevPresentRate ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prevPresentRate.toFixed(1).replace(".", ",")}%` } : {}),
                sparkline: [rateSpark[0]!, rateSpark[1]!, ...rateSpark.slice(2)],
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
          title: "Học phí theo kỳ",
          subtitle: "So sánh học phí phát sinh và thực thu trong đúng kỳ đang xem",
          span: "main",
          variant: "grouped_bar",
          format: "money",
          currency: "VND",
          y_axis: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period }) => {
          const invoices = db.records("hoc-phi").filter((r) => isWithinDateRange(r.issued_at, period.from, period.to));
          const labels: string[] = [];
          const billed: number[] = [];
          const collected: number[] = [];

          if (period.days <= 10) {
            for (let i = 0; i < period.days; i++) {
              const day = addDays(period.from, i);
              labels.push(shortDayMonth(day));
              const bucket = invoices.filter((r) => toHoChiMinhDate(r.issued_at) === day);
              billed.push(bucket.reduce((s, r) => s + Number(r.total_amount ?? 0), 0));
              collected.push(bucket.reduce((s, r) => s + Number(r.paid_amount ?? 0), 0));
            }
          } else {
            const bucketCount = period.days <= 35 ? 5 : 6;
            const step = Math.ceil(period.days / bucketCount);
            for (let i = 0; i < bucketCount; i++) {
              const fromDay = addDays(period.from, i * step);
              if (fromDay > period.to) break;
              const rawTo = addDays(period.from, (i + 1) * step - 1);
              const toDay = rawTo > period.to ? period.to : rawTo;
              labels.push(`${shortDayMonth(fromDay)}-${shortDayMonth(toDay)}`);
              const bucket = invoices.filter((r) => isWithinDateRange(r.issued_at, fromDay, toDay));
              billed.push(bucket.reduce((s, r) => s + Number(r.total_amount ?? 0), 0));
              collected.push(bucket.reduce((s, r) => s + Number(r.paid_amount ?? 0), 0));
            }
          }

          const totalCollected = collected.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [
              { name: "Học phí phát sinh", color: "warning", values: billed },
              { name: "Thực thu", color: "success", values: collected },
            ],
            summary: formatVnd(totalCollected),
            delta: `${period.days} ngày trong kỳ`,
            delta_tone: "info",
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "dt-chart-program-students",
          title: "Học viên theo bộ môn",
          subtitle: "Phân bổ học viên ghi danh theo từng nhóm chương trình",
          span: "side",
          variant: "bar",
          format: "number",
          y_axis: true,
          table_view: true,
        },
        compute: ({ db }) => {
          const classes = db.records("lop-hoc");
          const shortLabels: Record<string, string> = {
            tieng_anh: "Tiếng Anh",
            luyen_thi: "Chứng chỉ",
            tin_hoc: "Tin học",
            lap_trinh: "Lập trình",
            thiet_ke: "Đồ hoạ",
          };
          const labels = TRAINING_PROGRAMS.map((p) => shortLabels[p.value] ?? p.label);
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
            { type: "number", name: "enrolled_count", label: "Sĩ số", suffix: "người" },
            { type: "badge", name: "status", label: "Trạng thái", options: CLASS_STATUS_BADGES },
          ],
        },
        filter: (rec) => rec.status === "tuyen_sinh" || rec.status === "dang_hoc",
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
                {
                  label: "Lớp có ca dạy hôm nay",
                  value: distinctClasses,
                  format: "number",
                  icon: "blocks",
                  color: "info",
                  description: "Gồm ba khung giờ sáng, chiều và tối",
                },
                {
                  label: "Học viên đã có mặt",
                  value: presentCount,
                  format: "number",
                  icon: "check",
                  color: "success",
                  description: "Đã ghi nhận đúng giờ hoặc đi muộn",
                },
                {
                  label: "Lượt vắng cần liên hệ",
                  value: absentCount,
                  format: "number",
                  icon: "warning",
                  color: "warning",
                  description: "Cần nhắn phụ huynh xác nhận bài học",
                },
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
          description: "Sắp xếp theo thứ tự ca học từ sáng đến tối để theo dõi tiến độ chuyên cần trong ngày.",
          resource: "diem-danh",
          table: {
            per_page: 10,
            default_sort: { column: "code", direction: "asc" },
            columns: [
              { type: "text", name: "code", label: "Mã phiếu", mono: true, searchable: true, sortable: true },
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
