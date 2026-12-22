// `nhan-su` (Nhân sự) industry declaration:
// - Appearance: violet palette, nunito font, soft corners.
// - Dashboard: period comparison, 4 live KPIs + sparklines, grouped_bar daily attendance chart,
//   bar department headcount chart, and pending leave approval table.
// - Custom page: "Việc cần duyệt" (`viec-can-duyet`) combining pending leave requests,
//   pending payroll approvals, live approval counters, and HR cycle sign-off form.
// - 6 resources: `nhan-vien`, `phong-ban`, `cham-cong`, `nghi-phep`, `bang-luong`, `ung-vien`.
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
} from "../../data";
import { defineIndustry } from "../types";
import {
  HR_BRANCHES,
  LEAVE_STATUS_BADGES,
  LEAVE_TYPE_BADGES,
  LEAVE_TYPE_CHOICES,
  PAYROLL_STATUS_BADGES,
} from "./constants";
import { nhanSuResources } from "./resources";
import { seedNhanSu } from "./seed";

export default defineIndustry({
  id: "nhan-su",
  name: "Nhân sự",
  shortName: "Nhân sự",
  description:
    "Quản lý hồ sơ nhân viên, cơ cấu phòng ban, chấm công, phê duyệt nghỉ phép, bảng lương thực lĩnh và tuyển dụng ứng viên.",
  icon: "users",
  appearance: {
    palette: "violet",
    font: "nunito",
    corners: "soft",
  },
  me: {
    id: "1",
    name: "Lê Phương Thảo",
    email: "truong.phong.nhan.su@example.com",
    roles: "Quản lý hành chính nhân sự",
  },
  demoLogins: [
    {
      label: "Quản lý nhân sự (Lê Phương Thảo)",
      email: "truong.phong.nhan.su@example.com",
      password: "demo-nhan-su-2026",
    },
    {
      label: "Chuyên viên tiền lương (Phạm Đức Thịnh)",
      email: "tien.luong.phuc.loi@example.com",
      password: "demo-nhan-su-2026",
    },
  ],
  contextPicker: {
    label: "Văn phòng làm việc",
    allLabel: "Tất cả văn phòng",
    initialValue: null,
    options: HR_BRANCHES,
    filterRecord: (_resourceSlug, record, branch) => String(record.branch ?? "vp-hcm") === branch,
  },
  notifications: {},
  navigation: [
    {
      items: [
        { page: "", label: "Tổng quan", icon: "gauge" },
        {
          page: "viec-can-duyet",
          label: "Việc cần duyệt",
          icon: "clipboard",
          badge: (db) =>
            db.records("nghi-phep").filter((r) => r.status === "cho_duyet").length +
            db.records("bang-luong").filter((r) => r.status === "cho_duyet").length,
        },
      ],
    },
    {
      label: "Tổ chức và nhân sự",
      items: [
        { page: "nhan-vien", label: "Nhân viên", icon: "users" },
        { page: "phong-ban", label: "Phòng ban", icon: "layers" },
        {
          page: "ung-vien",
          label: "Ứng viên",
          icon: "user",
          badge: (db) => db.records("ung-vien").filter((r) => r.stage === "de_nghi_nhan_viec").length,
        },
      ],
    },
    {
      label: "Công, phép và tiền lương",
      items: [
        { page: "cham-cong", label: "Chấm công", icon: "clock" },
        {
          page: "nghi-phep",
          label: "Nghỉ phép",
          icon: "calendar",
          badge: (db) => db.records("nghi-phep").filter((r) => r.status === "cho_duyet").length,
        },
        {
          page: "bang-luong",
          label: "Bảng lương",
          icon: "coins",
          badge: (db) => db.records("bang-luong").filter((r) => r.status === "cho_duyet").length,
        },
      ],
    },
  ],
  dashboard: {
    title: "Tổng quan nhân sự",
    period: {
      presets: [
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
        schema: { type: "stats", id: "hr-kpi-overview", span: "full" },
        compute: ({ db, period, previousPeriod, compare, anchorDate }) => {
          const attendance = db.records("cham-cong");
          const curAtt = attendance.filter((r) => isWithinDateRange(r.work_date, period.from, period.to));
          const prevAtt = attendance.filter((r) =>
            isWithinDateRange(r.work_date, previousPeriod.from, previousPeriod.to),
          );
          const curOnTime = curAtt.reduce((s, r) => s + Number(r.on_time_count ?? 0), 0);
          const prevOnTime = prevAtt.reduce((s, r) => s + Number(r.on_time_count ?? 0), 0);
          const curCheckedIn = curAtt.reduce(
            (s, r) => s + Number(r.on_time_count ?? 0) + Number(r.late_count ?? 0),
            0,
          );
          const prevCheckedIn = prevAtt.reduce(
            (s, r) => s + Number(r.on_time_count ?? 0) + Number(r.late_count ?? 0),
            0,
          );
          const curTotalStaff = curAtt.reduce((s, r) => s + Number(r.total_staff ?? 0), 0);
          const prevTotalStaff = prevAtt.reduce((s, r) => s + Number(r.total_staff ?? 0), 0);
          const curRate = curTotalStaff > 0 ? (curOnTime / curTotalStaff) * 100 : 0;
          const prevRate = prevTotalStaff > 0 ? (prevOnTime / prevTotalStaff) * 100 : 0;

          const leaves = db.records("nghi-phep");
          const curLeaves = leaves.filter((r) => isWithinDateRange(r.start_date, period.from, period.to)).length;
          const prevLeaves = leaves.filter((r) =>
            isWithinDateRange(r.start_date, previousPeriod.from, previousPeriod.to),
          ).length;

          const payrolls = db.records("bang-luong");
          const curNet = payrolls
            .filter((r) => isWithinDateRange(r.pay_date, period.from, period.to))
            .reduce((s, r) => s + Number(r.net_salary ?? 0), 0);
          const prevNet = payrolls
            .filter((r) => isWithinDateRange(r.pay_date, previousPeriod.from, previousPeriod.to))
            .reduce((s, r) => s + Number(r.net_salary ?? 0), 0);

          const onTimeSpark: number[] = [];
          const leaveSpark: number[] = [];
          const netSpark: number[] = [];
          const attCountSpark: number[] = [];
          for (let d = -6; d <= 0; d++) {
            const day = addDays(anchorDate, d);
            const dayAtt = attendance.filter((r) => toHoChiMinhDate(r.work_date) === day);
            const dayOk = dayAtt.reduce((s, r) => s + Number(r.on_time_count ?? 0), 0);
            const dayLate = dayAtt.reduce((s, r) => s + Number(r.late_count ?? 0), 0);
            const dayTotal = dayAtt.reduce((s, r) => s + Number(r.total_staff ?? 0), 0);
            attCountSpark.push(dayOk + dayLate);
            onTimeSpark.push(dayTotal > 0 ? Math.round((dayOk / dayTotal) * 100) : 88);
            leaveSpark.push(leaves.filter((r) => toHoChiMinhDate(r.start_date) === day).length);
            netSpark.push(
              payrolls
                .filter((r) => toHoChiMinhDate(r.pay_date) === day)
                .reduce((s, r) => s + Number(r.net_salary ?? 0), 0),
            );
          }

          return {
            stats: [
              {
                label: "Chấm công trong kỳ",
                value: curCheckedIn,
                format: "number",
                icon: "users",
                color: "info",
                badge: {
                  label: formatPercentDelta(curCheckedIn, prevCheckedIn),
                  color: curCheckedIn >= prevCheckedIn ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prevCheckedIn.toLocaleString("vi-VN")} lượt` } : {}),
                sparkline: [attCountSpark[0]!, attCountSpark[1]!, ...attCountSpark.slice(2)],
              },
              {
                label: "Tỉ lệ đúng giờ",
                value: Number(curRate.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "clock",
                color: curRate >= 80 ? "success" : "warning",
                badge: {
                  label: formatPercentDelta(curRate, prevRate),
                  color: curRate >= prevRate ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prevRate.toFixed(1).replace(".", ",")}%` } : {}),
                sparkline: [onTimeSpark[0]!, onTimeSpark[1]!, ...onTimeSpark.slice(2)],
              },
              {
                label: "Đơn nghỉ trong kỳ",
                value: curLeaves,
                format: "number",
                icon: "calendar",
                color: "warning",
                badge: {
                  label: formatPercentDelta(curLeaves, prevLeaves),
                  color: curLeaves <= prevLeaves ? "success" : "warning",
                },
                ...(compare ? { previous_value: `${prevLeaves.toLocaleString("vi-VN")} đơn` } : {}),
                sparkline: [leaveSpark[0]!, leaveSpark[1]!, ...leaveSpark.slice(2)],
              },
              {
                label: "Quỹ lương thực lĩnh",
                value: curNet,
                format: "money",
                currency: "VND",
                icon: "coins",
                color: "success",
                badge: {
                  label: formatPercentDelta(curNet, prevNet),
                  color: curNet >= prevNet ? "info" : "success",
                },
                ...(compare ? { previous_value: formatVnd(prevNet) } : {}),
                sparkline: [netSpark[0]!, netSpark[1]!, ...netSpark.slice(2)],
              },
            ],
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "hr-chart-attendance",
          title: "Chấm công theo ngày",
          subtitle: "Tổng lượt đi làm đúng giờ và đi muộn, nghỉ phép toàn công ty",
          span: "main",
          variant: "grouped_bar",
          format: "number",
          y_axis: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period }) => {
          const attendance = db.records("cham-cong");
          const daysCount = Math.min(31, Math.max(1, period.days));
          const labels: string[] = [];
          const onTimeValues: number[] = [];
          const lateOrLeaveValues: number[] = [];

          for (let offset = -(daysCount - 1); offset <= 0; offset++) {
            const day = addDays(period.to, offset);
            labels.push(shortDayMonth(day));
            const dayRows = attendance.filter((r) => toHoChiMinhDate(r.work_date) === day);
            onTimeValues.push(dayRows.reduce((s, r) => s + Number(r.on_time_count ?? 0), 0));
            lateOrLeaveValues.push(
              dayRows.reduce((s, r) => s + Number(r.late_count ?? 0) + Number(r.leave_count ?? 0), 0),
            );
          }

          const totalOnTime = onTimeValues.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [
              { name: "Đúng giờ", color: "success", values: onTimeValues },
              { name: "Đi muộn và nghỉ phép", color: "warning", values: lateOrLeaveValues },
            ],
            summary: `${totalOnTime.toLocaleString("vi-VN")} lượt đúng giờ`,
            delta: `${daysCount} ngày trong kỳ`,
            delta_tone: "info",
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "hr-chart-departments",
          title: "Quân số phòng ban",
          subtitle: "Năm phòng ban đông nhân sự nhất",
          span: "side",
          variant: "bar",
          format: "number",
          y_axis: true,
          table_view: true,
        },
        compute: ({ db }) => {
          const depts = db.records("phong-ban");
          const employees = db.records("nhan-vien").filter((r) => r.status !== "nghi_viec");
          const shortLabels: Record<string, string> = {
            "PB-01": "Kỹ thuật",
            "PB-02": "Sản phẩm",
            "PB-03": "Kinh doanh",
            "PB-04": "Hỗ trợ",
            "PB-05": "Tiếp thị",
            "PB-06": "Kế toán",
            "PB-07": "Nhân sự",
            "PB-08": "Hạ tầng",
          };
          const ranked = depts
            .map((d) => ({
              label: shortLabels[String(d.code ?? "")] ?? String(d.code ?? d.name),
              count: employees.filter((e) => String(e.department_id) === d._key).length,
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 5);
          return {
            labels: ranked.map((r) => r.label),
            series: [{ name: "Nhân sự", color: "success", values: ranked.map((r) => r.count) }],
            summary: `${employees.length.toLocaleString("vi-VN")} nhân sự`,
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "hr-table-pending-leaves",
          title: "Đơn nghỉ phép đang chờ phê duyệt",
          span: "full",
          resource: "nghi-phep",
          columns: [
            { type: "text", name: "code", label: "Mã đơn", mono: true },
            { type: "text", name: "employee.name", label: "Nhân viên" },
            { type: "text", name: "department.name", label: "Phòng ban" },
            { type: "badge", name: "leave_type", label: "Loại nghỉ", options: LEAVE_TYPE_BADGES },
            { type: "date", name: "start_date", label: "Từ ngày", format: "date" },
            { type: "number", name: "days_count", label: "Số ngày", suffix: "ngày" },
            { type: "badge", name: "status", label: "Trạng thái", options: LEAVE_STATUS_BADGES },
          ],
        },
        filter: (rec) => rec.status === "cho_duyet",
        limit: 8,
      },
    ],
  },
  resources: nhanSuResources,
  customPages: [
    {
      slug: "viec-can-duyet",
      title: "Việc cần duyệt",
      description: "Tập hợp toàn bộ đơn nghỉ phép, bảng lương chờ duyệt chi và ghi chú chốt kỳ nhân sự.",
      icon: "clipboard",
      actions: [
        {
          type: "custom",
          name: "duyet-tat-ca-nghi-phep",
          label: "Phê duyệt tất cả đơn nghỉ chờ",
          icon: "check",
          color: "success",
          confirm: {
            kind: "confirm",
            title: "Phê duyệt toàn bộ đơn nghỉ phép đang ở trạng thái Chờ duyệt?",
            confirm_label: "Phê duyệt tất cả",
          },
        },
      ],
      actionHandlers: {
        "duyet-tat-ca-nghi-phep": ({ db, updateRecord }) => {
          const pending = db.records("nghi-phep").filter((r) => r.status === "cho_duyet");
          for (const rec of pending) {
            updateRecord("nghi-phep", rec._key, {
              status: "da_duyet",
              approver_note: "Đã phê duyệt tập trung trên màn Việc cần duyệt.",
            });
          }
          return {
            notification: {
              status: "success",
              title: `Đã phê duyệt ${pending.length} đơn nghỉ phép chờ`,
            },
          };
        },
      },
      widgets: [
        {
          type: "stats",
          schema: { type: "stats", id: "hr-approvals-stats", span: "full" },
          compute: ({ db }) => {
            const pendingLeaves = db.records("nghi-phep").filter((r) => r.status === "cho_duyet").length;
            const pendingPayrolls = db.records("bang-luong").filter((r) => r.status === "cho_duyet");
            const pendingPayrollTotal = pendingPayrolls.reduce((s, r) => s + Number(r.net_salary ?? 0), 0);
            const offerCandidates = db.records("ung-vien").filter((r) => r.stage === "de_nghi_nhan_viec").length;
            return {
              stats: [
                {
                  label: "Đơn nghỉ phép chờ duyệt",
                  value: pendingLeaves,
                  format: "number",
                  icon: "calendar",
                  color: "warning",
                  description: "Cần phê duyệt trước 17 giờ hôm nay",
                },
                {
                  label: "Bảng lương chờ duyệt chi",
                  value: pendingPayrolls.length,
                  format: "number",
                  icon: "coins",
                  color: "info",
                  description: `Tổng thực lĩnh ${formatVnd(pendingPayrollTotal)}`,
                },
                {
                  label: "Ứng viên chờ nhận việc",
                  value: offerCandidates,
                  format: "number",
                  icon: "user",
                  color: "success",
                  description: "Đang chờ xác nhận thư mời nhận việc",
                },
              ],
            };
          },
        },
      ],
      tableFilters: {
        "don-nghi-cho-duyet": (rec) => rec.status === "cho_duyet",
        "luong-cho-duyet": (rec) => rec.status === "cho_duyet",
      },
      blocks: [
        {
          type: "widgets",
          id: "thong-ke-can-duyet",
          title: "Tổng hợp đầu việc chờ xử lý",
          widgets: [{ type: "stats", id: "hr-approvals-stats", span: "full" }],
        },
        {
          type: "table",
          id: "don-nghi-cho-duyet",
          title: "Đơn nghỉ phép chờ phê duyệt",
          description: "Rà soát ngày nghỉ và số ngày công ảnh hưởng trước khi phê duyệt.",
          resource: "nghi-phep",
          table: {
            per_page: 10,
            columns: [
              { type: "text", name: "code", label: "Mã đơn", mono: true, searchable: true, sortable: true },
              { type: "text", name: "employee.name", label: "Nhân viên", searchable: true, sortable: true },
              { type: "text", name: "department.name", label: "Phòng ban", searchable: true },
              { type: "badge", name: "leave_type", label: "Loại nghỉ", options: LEAVE_TYPE_BADGES },
              { type: "date", name: "start_date", label: "Từ ngày", format: "date", sortable: true },
              { type: "number", name: "days_count", label: "Số ngày", suffix: "ngày" },
              { type: "badge", name: "status", label: "Trạng thái", options: LEAVE_STATUS_BADGES },
            ],
            filters: [
              { type: "select", name: "leave_type", label: "Loại nghỉ", display: "chips", options: LEAVE_TYPE_CHOICES },
            ],
          },
        },
        {
          type: "table",
          id: "luong-cho-duyet",
          title: "Bảng lương chờ duyệt chi",
          description: "Kiểm tra tổng thu nhập, khấu trừ và số thực lĩnh trước khi chuyển chi.",
          resource: "bang-luong",
          table: {
            per_page: 10,
            columns: [
              { type: "text", name: "code", label: "Mã bảng lương", mono: true, searchable: true },
              { type: "text", name: "employee.name", label: "Nhân viên", searchable: true, sortable: true },
              { type: "money", name: "gross_salary", label: "Tổng thu nhập", currency: "VND" },
              { type: "money", name: "total_deduction", label: "Khấu trừ", currency: "VND" },
              { type: "money", name: "net_salary", label: "Thực lĩnh", currency: "VND", sortable: true },
              { type: "badge", name: "status", label: "Trạng thái", options: PAYROLL_STATUS_BADGES },
            ],
          },
        },
        {
          type: "form",
          id: "chot-ky-nhan-su",
          title: "Ghi chú chốt kỳ nhân sự",
          description: "Lưu xác nhận tiến độ rà soát công và lương cho ban điều hành.",
          submit_label: "Lưu ghi chú chốt kỳ",
          can_save: true,
          form: {
            columns: 2,
            sections: [
              {
                columns: 2,
                fields: [
                  { type: "text", name: "reviewer_name", label: "Người rà soát chính", required: true, max_length: 80 },
                  {
                    type: "select",
                    name: "cycle_priority",
                    label: "Mức ưu tiên xử lý",
                    required: true,
                    default: "uu_tien_luong",
                    options: [
                      { value: "uu_tien_luong", label: "Ưu tiên chốt bảng lương đúng hạn" },
                      { value: "uu_tien_nghi_phep", label: "Ưu tiên giải quyết đơn nghỉ phép tồn" },
                      { value: "uu_tien_tuyen_dung", label: "Ưu tiên gửi thư mời nhận việc" },
                    ],
                  },
                  { type: "toggle", name: "payroll_locked", label: "Đã khoá bảng công kỳ hiện tại", default: false },
                  { type: "textarea", name: "summary_note", label: "Nội dung bàn giao chốt kỳ", required: true, span: "full", rows: 3 },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
  seed: seedNhanSu,
});
