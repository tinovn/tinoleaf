// `kinh-doanh` (Kinh doanh, hợp đồng) industry declaration:
// - Dashboard with period comparison, 4 live sales & receivable KPIs, GroupedBar signed-vs-collected chart,
//   Line new-opportunities trend chart, and overdue receivables table.
// - Custom operational page "Theo dõi tuần này" (`theo-doi-tuan-nay`) with weekly action metrics, due/overdue
//   receivables table, and weekly sales focus form.
// - 4 resources (`khach-tiem-nang`, `bao-gia`, `hop-dong`, `cong-no`).
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
} from "../../data";
import { defineIndustry } from "../types";
import { kinhDoanhResources, RECEIVABLE_STATUS_BADGES } from "./resources";
import { LEAD_STAGES, seedKinhDoanh } from "./seed";

export default defineIndustry({
  id: "kinh-doanh",
  name: "Kinh doanh và hợp đồng",
  description:
    "Theo dõi phễu khách hàng doanh nghiệp, lập báo giá nhiều hạng mục, quản lý hiệu lực hợp đồng và thu hồi công nợ theo đợt.",
  icon: "coins",
  environmentLabel: "Bản dùng thử",
  appearance: {
    palette: "indigo",
    font: "plex",
    corners: "soft",
  },
  me: {
    id: "1",
    name: "Lê Hoàng Nam",
    email: "giam.doc.kinh.doanh@example.com",
    roles: "Trưởng phòng kinh doanh",
  },
  demoLogins: [
    {
      label: "Trưởng phòng kinh doanh (Lê Hoàng Nam)",
      email: "giam.doc.kinh.doanh@example.com",
      password: "demo-kinh-doanh-2026",
    },
    {
      label: "Kế toán công nợ hợp đồng (Phạm Phương Thảo)",
      email: "ke.toan.hop.dong@example.com",
      password: "demo-kinh-doanh-2026",
    },
  ],
  notifications: {},
  navigation: [
    {
      items: [
        { page: "", label: "Tổng quan", icon: "gauge" },
        {
          page: "theo-doi-tuan-nay",
          label: "Theo dõi tuần này",
          icon: "flag",
          badge: (db) =>
            db.records("cong-no").filter((r) => r.status === "qua_han" || r.status === "sap_den_han").length,
        },
      ],
    },
    {
      label: "Phễu bán hàng và hợp đồng",
      items: [
        { page: "khach-tiem-nang", label: "Khách tiềm năng", icon: "users" },
        {
          page: "bao-gia",
          label: "Báo giá",
          icon: "doc",
          badge: (db) => db.records("bao-gia").filter((r) => r.status === "da_gui").length,
        },
        {
          page: "hop-dong",
          label: "Hợp đồng",
          icon: "clipboard",
          badge: (db) => db.records("hop-dong").filter((r) => r.status === "cho_ky").length,
        },
        {
          page: "cong-no",
          label: "Công nợ",
          icon: "coins",
          badge: (db) => db.records("cong-no").filter((r) => r.status === "qua_han").length,
        },
      ],
    },
  ],
  dashboard: {
    title: "Tổng quan kinh doanh và công nợ",
    period: {
      presets: [
        { value: "today", label: "Hôm nay" },
        { value: "7d", label: "7 ngày" },
        { value: "30d", label: "30 ngày" },
        { value: "quarter", label: "Quý này" },
        { value: "year", label: "Năm nay" },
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
        schema: { type: "stats", id: "kd-kpi-overview", span: "full" },
        compute: ({ db, period, previousPeriod, compare, anchorDate }) => {
          const contracts = db.records("hop-dong");
          const receivables = db.records("cong-no");
          const leads = db.records("khach-tiem-nang");

          const curSigned = contracts.filter(
            (c) => c.status !== "cho_ky" && isWithinDateRange(c.signed_date, period.from, period.to),
          );
          const prevSigned = contracts.filter(
            (c) => c.status !== "cho_ky" && isWithinDateRange(c.signed_date, previousPeriod.from, previousPeriod.to),
          );

          const curSignedVal = curSigned.reduce((s, c) => s + Number(c.contract_value ?? 0), 0);
          const prevSignedVal = prevSigned.reduce((s, c) => s + Number(c.contract_value ?? 0), 0);

          const curCollectedVal = receivables
            .filter((r) => r.collected_date && isWithinDateRange(r.collected_date, period.from, period.to))
            .reduce((s, r) => s + Number(r.amount_paid ?? 0), 0);
          const prevCollectedVal = receivables
            .filter((r) => r.collected_date && isWithinDateRange(r.collected_date, previousPeriod.from, previousPeriod.to))
            .reduce((s, r) => s + Number(r.amount_paid ?? 0), 0);

          const overdueBalance = receivables
            .filter((r) => r.status === "qua_han")
            .reduce((s, r) => s + Number(r.balance_due ?? 0), 0);

          const wonLeads = leads.filter((l) => l.stage === "chot_thanh_cong").length;
          const winRate = leads.length > 0 ? (wonLeads / leads.length) * 100 : 0;

          const signedSpark: number[] = [];
          for (let w = -5; w <= 0; w++) {
            const wFrom = addDays(anchorDate, w * 7 - 6);
            const wTo = addDays(anchorDate, w * 7);
            const sum = contracts
              .filter((c) => c.status !== "cho_ky" && isWithinDateRange(c.signed_date, wFrom, wTo))
              .reduce((s, c) => s + Number(c.contract_value ?? 0), 0);
            signedSpark.push(sum);
          }

          return {
            stats: [
              {
                label: "Giá trị hợp đồng ký mới",
                value: curSignedVal,
                format: "money",
                currency: "VND",
                icon: "clipboard",
                color: "info",
                badge: {
                  label: formatPercentDelta(curSignedVal, prevSignedVal),
                  color: curSignedVal >= prevSignedVal ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevSignedVal) } : {}),
                sparkline: [signedSpark[0]!, signedSpark[1]!, ...signedSpark.slice(2)],
              },
              {
                label: "Thực thu công nợ trong kỳ",
                value: curCollectedVal,
                format: "money",
                currency: "VND",
                icon: "coins",
                color: "success",
                badge: {
                  label: formatPercentDelta(curCollectedVal, prevCollectedVal),
                  color: curCollectedVal >= prevCollectedVal ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevCollectedVal) } : {}),
              },
              {
                label: "Công nợ quá hạn cần thu",
                value: overdueBalance,
                format: "money",
                currency: "VND",
                icon: "warning",
                color: overdueBalance > 0 ? "danger" : "success",
              },
              {
                label: "Tỉ lệ chốt cơ hội toàn phễu",
                value: Number(winRate.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "check",
                color: "success",
              },
            ],
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "kd-chart-signed-vs-collected",
          title: "So sánh giá trị ký mới và thực thu theo tuần",
          subtitle: "Đối chiếu hợp đồng đã ký với dòng tiền thu hồi công nợ thực tế",
          span: "main",
          variant: "grouped_bar",
          format: "money",
          currency: "VND",
          y_axis: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, anchorDate }) => {
          const contracts = db.records("hop-dong").filter((c) => c.status !== "cho_ky");
          const receivables = db.records("cong-no");

          const labels: string[] = [];
          const signedValues: number[] = [];
          const collectedValues: number[] = [];

          for (let w = -5; w <= 0; w++) {
            const wFrom = addDays(anchorDate, w * 7 - 6);
            const wTo = addDays(anchorDate, w * 7);
            labels.push(`${shortDayMonth(wFrom)}`);
            signedValues.push(
              contracts
                .filter((c) => isWithinDateRange(c.signed_date, wFrom, wTo))
                .reduce((s, c) => s + Number(c.contract_value ?? 0), 0),
            );
            collectedValues.push(
              receivables
                .filter((r) => r.collected_date && isWithinDateRange(r.collected_date, wFrom, wTo))
                .reduce((s, r) => s + Number(r.amount_paid ?? 0), 0),
            );
          }

          return {
            labels,
            series: [
              { name: "Giá trị ký mới", color: "info", values: signedValues },
              { name: "Thực thu công nợ", color: "success", values: collectedValues },
            ],
            summary: formatVnd(signedValues.reduce((a, b) => a + b, 0)),
          };
        },
      },
      {
        type: "chart",
        schema: {
          type: "chart",
          id: "kd-chart-leads-line",
          title: "Cơ hội tương tác theo ngày",
          subtitle: "Số khách tiềm năng được đội kinh doanh chăm sóc",
          span: "side",
          variant: "line",
          format: "number",
          y_axis: true,
          table_view: true,
          csv_download: true,
          ranges: [
            { key: "7d", label: "7 ngày" },
            { key: "14d", label: "14 ngày" },
          ],
          default_range: "14d",
        },
        compute: ({ db, range, anchorDate }) => {
          const daysCount = range === "7d" ? 7 : 14;
          const leads = db.records("khach-tiem-nang");
          const labels: string[] = [];
          const values: number[] = [];
          for (let d = -(daysCount - 1); d <= 0; d++) {
            const day = addDays(anchorDate, d);
            labels.push(shortDayMonth(day));
            values.push(leads.filter((l) => toHoChiMinhDate(l.last_contact_at) === day).length);
          }
          const sum = values.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [{ name: "Lượt chăm sóc", color: "info", values }],
            summary: `${sum.toLocaleString("vi-VN")} lượt`,
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "kd-table-overdue",
          title: "Công nợ quá hạn cần đôn đốc thu hồi",
          span: "full",
          resource: "cong-no",
          columns: [
            { type: "text", name: "code", label: "Mã công nợ", mono: true },
            { type: "text", name: "lead.company_name", label: "Khách hàng" },
            { type: "text", name: "contract.code", label: "Hợp đồng", mono: true },
            { type: "date", name: "due_date", label: "Hạn thanh toán", format: "date" },
            { type: "money", name: "balance_due", label: "Còn phải thu", currency: "VND" },
            { type: "badge", name: "status", label: "Trạng thái", options: RECEIVABLE_STATUS_BADGES },
          ],
        },
        filter: (rec) => rec.status === "qua_han",
        limit: 8,
      },
    ],
  },
  resources: kinhDoanhResources,
  customPages: [
    {
      slug: "theo-doi-tuan-nay",
      title: "Theo dõi tuần này",
      description: "Rà soát báo giá sắp hết hiệu lực, hợp đồng chờ ký và các khoản công nợ đến hạn trong 7 ngày tới.",
      icon: "flag",
      widgets: [
        {
          type: "stats",
          schema: { type: "stats", id: "kd-weekly-stats", span: "full" },
          compute: ({ db, anchorDate }) => {
            const nextWeek = addDays(anchorDate, 7);
            const expiringQuotes = db
              .records("bao-gia")
              .filter(
                (q) =>
                  q.status === "da_gui" &&
                  typeof q.valid_until === "string" &&
                  q.valid_until >= anchorDate &&
                  q.valid_until <= nextWeek,
              ).length;
            const pendingContracts = db.records("hop-dong").filter((c) => c.status === "cho_ky").length;
            const urgentDebt = db
              .records("cong-no")
              .filter((r) => r.status === "qua_han" || r.status === "sap_den_han")
              .reduce((s, r) => s + Number(r.balance_due ?? 0), 0);

            return {
              stats: [
                { label: "Báo giá sắp hết hạn 7 ngày tới", value: expiringQuotes, format: "number", icon: "doc", color: "warning" },
                { label: "Hợp đồng chờ ký duyệt", value: pendingContracts, format: "number", icon: "clipboard", color: "info" },
                { label: "Công nợ quá hạn và sắp đến hạn", value: urgentDebt, format: "money", currency: "VND", icon: "coins", color: "danger" },
              ],
            };
          },
        },
        {
          type: "chart",
          schema: {
            type: "chart",
            id: "kd-chart-stage-bar",
            title: "Số lượng cơ hội theo từng giai đoạn",
            variant: "bar",
            format: "number",
            y_axis: true,
          },
          compute: ({ db }) => {
            const leads = db.records("khach-tiem-nang");
            return {
              labels: LEAD_STAGES.map((s) => s.label),
              series: [
                {
                  name: "Số cơ hội",
                  color: "info",
                  values: LEAD_STAGES.map((s) => leads.filter((l) => l.stage === s.value).length),
                },
              ],
            };
          },
        },
      ],
      tableFilters: {
        "cong-no-can-thu-tuan-nay": (rec) => rec.status === "qua_han" || rec.status === "sap_den_han",
      },
      blocks: [
        {
          type: "widgets",
          id: "chi-so-hanh-dong-tuan",
          title: "Việc cần ưu tiên xử lý",
          widgets: [{ type: "stats", id: "kd-weekly-stats", span: "full" }],
        },
        {
          type: "table",
          id: "cong-no-can-thu-tuan-nay",
          title: "Khoản thu quá hạn và đến hạn trong tuần",
          description: "Phối hợp với bộ phận kế toán đối chiếu chứng từ và nhắc lịch thanh toán.",
          resource: "cong-no",
          table: {
            per_page: 10,
            columns: [
              { type: "text", name: "code", label: "Mã đợt", mono: true, searchable: true, sortable: true },
              { type: "text", name: "lead.company_name", label: "Khách hàng", searchable: true, sortable: true },
              { type: "text", name: "contract.code", label: "Hợp đồng", mono: true },
              { type: "date", name: "due_date", label: "Hạn thu", format: "date", sortable: true },
              { type: "money", name: "balance_due", label: "Còn phải thu", currency: "VND", sortable: true, summaries: ["sum"] },
              { type: "badge", name: "status", label: "Trạng thái", options: RECEIVABLE_STATUS_BADGES },
            ],
          },
        },
        {
          type: "form",
          id: "muc-tieu-tuan",
          title: "Trọng tâm điều hành tuần",
          description: "Cập nhật chỉ tiêu doanh số tuần và ghi chú điều phối cho cả phòng kinh doanh.",
          submit_label: "Lưu kế hoạch tuần",
          can_save: true,
          form: {
            columns: 2,
            sections: [
              {
                columns: 2,
                fields: [
                  { type: "text", name: "team_lead", label: "Người điều phối", required: true, max_length: 80 },
                  {
                    type: "money",
                    name: "weekly_target",
                    label: "Chỉ tiêu ký mới trong tuần",
                    required: true,
                    currency: "VND",
                    min: 0,
                    in_words: true,
                  },
                  { type: "toggle", name: "prioritize_overdue", label: "Ưu tiên đôn đốc công nợ quá hạn trước khi cấp hạn mức mới", default: true },
                  { type: "textarea", name: "focus_note", label: "Ghi chú trọng tâm tuần", required: true, span: "full", rows: 3 },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
  seed: seedKinhDoanh,
});
