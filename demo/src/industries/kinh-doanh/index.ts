// `kinh-doanh` (Kinh doanh và hợp đồng) industry declaration:
// - Dashboard with period comparison, 4 uniform KPI cards (all with sparkline + delta + previous/note),
//   period-synced GroupedBar signed-vs-collected chart matching KPI totals, brand-coloured Line engagement chart,
//   and overdue receivables table sorted by due date ascending.
// - Custom operational page "Theo dõi tuần này" (`theo-doi-tuan-nay`) with 3 uniform KPI cards, brand-coloured stage
//   bar chart, due/overdue receivables table, and weekly sales focus form.
// - 4 resources (`khach-tiem-nang`, `bao-gia`, `hop-dong`, `cong-no`).
import {
  addDays,
  formatPercentDelta,
  formatVnd,
  isWithinDateRange,
  shortDayMonth,
  toHoChiMinhDate,
} from "../../data";
import { defineIndustry, type DemoPeriodWindow } from "../types";
import { kinhDoanhResources, RECEIVABLE_STATUS_BADGES } from "./resources";
import { LEAD_STAGES, seedKinhDoanh } from "./seed";

function buildSubBuckets(
  period: DemoPeriodWindow,
  targetCount: number,
): ReadonlyArray<{ readonly label: string; readonly from: string; readonly to: string }> {
  const count = Math.max(2, Math.min(targetCount, Math.max(2, period.days)));
  if (period.days <= 1) {
    return [
      { label: shortDayMonth(addDays(period.to, -1)), from: "__none__", to: "__none__" },
      { label: shortDayMonth(period.to), from: period.from, to: period.to },
    ];
  }
  const out: Array<{ label: string; from: string; to: string }> = [];
  for (let b = 0; b < count; b++) {
    const startIdx = Math.floor((b * period.days) / count);
    const endIdx = Math.floor(((b + 1) * period.days) / count) - 1;
    const bFrom = addDays(period.from, startIdx);
    const bTo = addDays(period.from, Math.max(startIdx, endIdx));
    out.push({ label: shortDayMonth(bTo), from: bFrom, to: bTo });
  }
  return out;
}

export default defineIndustry({
  id: "kinh-doanh",
  name: "Kinh doanh và hợp đồng",
  shortName: "Kinh doanh",
  description:
    "Theo dõi phễu khách hàng doanh nghiệp, lập báo giá nhiều hạng mục, quản lý hiệu lực hợp đồng và thu hồi công nợ theo đợt.",
  icon: "coins",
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
        schema: { type: "stats", id: "kd-kpi-overview", span: "full" },
        compute: ({ db, period, previousPeriod, compare }) => {
          const contracts = db.records("hop-dong");
          const receivables = db.records("cong-no");
          const quotes = db.records("bao-gia");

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

          const curQuotes = quotes.filter((q) => isWithinDateRange(q.issued_date, period.from, period.to));
          const prevQuotes = quotes.filter((q) =>
            isWithinDateRange(q.issued_date, previousPeriod.from, previousPeriod.to),
          );

          const curApprovedQuotes = curQuotes.filter((q) => q.status === "da_duyet").length;
          const prevApprovedQuotes = prevQuotes.filter((q) => q.status === "da_duyet").length;
          const curQuoteRate = curQuotes.length > 0 ? (curApprovedQuotes / curQuotes.length) * 100 : 0;
          const prevQuoteRate = prevQuotes.length > 0 ? (prevApprovedQuotes / prevQuotes.length) * 100 : 0;

          const buckets = buildSubBuckets(period, 6);
          const signedSpark = buckets.map((b) =>
            b.from === "__none__"
              ? 0
              : contracts
                  .filter((c) => c.status !== "cho_ky" && isWithinDateRange(c.signed_date, b.from, b.to))
                  .reduce((s, c) => s + Number(c.contract_value ?? 0), 0),
          );
          const collectedSpark = buckets.map((b) =>
            b.from === "__none__"
              ? 0
              : receivables
                  .filter((r) => r.collected_date && isWithinDateRange(r.collected_date, b.from, b.to))
                  .reduce((s, r) => s + Number(r.amount_paid ?? 0), 0),
          );
          const quoteSpark = buckets.map((b) =>
            b.from === "__none__"
              ? 0
              : quotes.filter((q) => isWithinDateRange(q.issued_date, b.from, b.to)).length,
          );
          const rateSpark = buckets.map((b) => {
            if (b.from === "__none__") return 0;
            const sub = quotes.filter((q) => isWithinDateRange(q.issued_date, b.from, b.to));
            return sub.length > 0 ? Math.round((sub.filter((q) => q.status === "da_duyet").length / sub.length) * 100) : 65;
          });

          const toSpark = (arr: number[]): [number, number, ...number[]] => [arr[0]!, arr[1]!, ...arr.slice(2)];

          return {
            stats: [
              {
                label: "Hợp đồng ký mới",
                value: curSignedVal,
                format: "money",
                currency: "VND",
                icon: "clipboard",
                color: "info",
                badge: {
                  label: formatPercentDelta(curSignedVal, prevSignedVal),
                  color: curSignedVal >= prevSignedVal ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevSignedVal) } : { description: "Tổng giá trị hợp đồng đã ký" }),
                sparkline: toSpark(signedSpark),
              },
              {
                label: "Thực thu công nợ",
                value: curCollectedVal,
                format: "money",
                currency: "VND",
                icon: "coins",
                color: "success",
                badge: {
                  label: formatPercentDelta(curCollectedVal, prevCollectedVal),
                  color: curCollectedVal >= prevCollectedVal ? "success" : "warning",
                },
                ...(compare ? { previous_value: formatVnd(prevCollectedVal) } : { description: "Tiền khách đã thanh toán" }),
                sparkline: toSpark(collectedSpark),
              },
              {
                label: "Báo giá phát hành",
                value: curQuotes.length,
                format: "number",
                icon: "doc",
                color: "info",
                badge: {
                  label: formatPercentDelta(curQuotes.length, prevQuotes.length),
                  color: curQuotes.length >= prevQuotes.length ? "success" : "warning",
                },
                ...(compare
                  ? { previous_value: `${prevQuotes.length.toLocaleString("vi-VN")} báo giá` }
                  : { description: "Gửi khách hàng trong kỳ" }),
                sparkline: toSpark(quoteSpark),
              },
              {
                label: "Tỉ lệ duyệt báo giá",
                value: Number(curQuoteRate.toFixed(1)),
                format: "percent",
                decimals: 1,
                icon: "check",
                color: "success",
                badge: {
                  label: formatPercentDelta(curQuoteRate, prevQuoteRate),
                  color: curQuoteRate >= prevQuoteRate ? "success" : "warning",
                },
                ...(compare
                  ? { previous_value: `${prevQuoteRate.toFixed(1).replace(".", ",")}%` }
                  : { description: "Khách đồng ý trên báo giá" }),
                sparkline: toSpark(rateSpark),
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
          title: "Ký mới và thực thu",
          subtitle: "Đối chiếu hợp đồng đã ký với dòng tiền thu hồi trong kỳ đang chọn",
          span: "main",
          variant: "grouped_bar",
          format: "money",
          currency: "VND",
          y_axis: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period }) => {
          const contracts = db.records("hop-dong").filter((c) => c.status !== "cho_ky");
          const receivables = db.records("cong-no");
          const buckets = buildSubBuckets(period, 6);

          const labels = buckets.map((b) => b.label);
          const signedValues = buckets.map((b) =>
            b.from === "__none__"
              ? 0
              : contracts
                  .filter((c) => isWithinDateRange(c.signed_date, b.from, b.to))
                  .reduce((s, c) => s + Number(c.contract_value ?? 0), 0),
          );
          const collectedValues = buckets.map((b) =>
            b.from === "__none__"
              ? 0
              : receivables
                  .filter((r) => r.collected_date && isWithinDateRange(r.collected_date, b.from, b.to))
                  .reduce((s, r) => s + Number(r.amount_paid ?? 0), 0),
          );

          return {
            labels,
            series: [
              { name: "Hợp đồng ký mới", color: "success", values: signedValues },
              { name: "Thực thu công nợ", color: "info", values: collectedValues },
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
          title: "Chăm sóc khách theo ngày",
          subtitle: "Số cơ hội kinh doanh tương tác trong kỳ đang chọn",
          span: "side",
          variant: "line",
          format: "number",
          y_axis: true,
          table_view: true,
          csv_download: true,
        },
        compute: ({ db, period }) => {
          const leads = db.records("khach-tiem-nang");
          const buckets = buildSubBuckets(period, period.days <= 14 ? Math.max(2, period.days) : 10);
          const labels = buckets.map((b) => b.label);
          const values = buckets.map((b) =>
            b.from === "__none__"
              ? 0
              : leads.filter((l) => isWithinDateRange(toHoChiMinhDate(l.last_contact_at), b.from, b.to)).length,
          );
          const sum = values.reduce((a, b) => a + b, 0);
          return {
            labels,
            series: [{ name: "Lượt chăm sóc", color: "success", values }],
            summary: `${sum.toLocaleString("vi-VN")} lượt`,
          };
        },
      },
      {
        type: "table",
        schema: {
          type: "table",
          id: "kd-table-overdue",
          title: "Công nợ quá hạn cần thu",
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
        sort: { column: "due_date", direction: "asc" },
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
                {
                  label: "Báo giá sắp hết hạn",
                  value: expiringQuotes,
                  format: "number",
                  icon: "doc",
                  color: "warning",
                  description: "Cần chốt trước khi hết hiệu lực 7 ngày tới",
                },
                {
                  label: "Hợp đồng chờ ký duyệt",
                  value: pendingContracts,
                  format: "number",
                  icon: "clipboard",
                  color: "info",
                  description: "Đang rà soát điều khoản với khách hàng",
                },
                {
                  label: "Công nợ cần đôn đốc",
                  value: urgentDebt,
                  format: "money",
                  currency: "VND",
                  icon: "coins",
                  color: "danger",
                  description: "Gồm khoản quá hạn và sắp đến hạn tuần này",
                },
              ],
            };
          },
        },
        {
          type: "chart",
          schema: {
            type: "chart",
            id: "kd-chart-stage-bar",
            title: "Cơ hội theo giai đoạn",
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
                  color: "success",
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
            default_sort: { column: "due_date", direction: "asc" },
            columns: [
              { type: "text", name: "code", label: "Mã đợt", mono: true, searchable: true, sortable: true },
              { type: "text", name: "lead.company_name", label: "Khách hàng", limit: 30, searchable: true, sortable: true },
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
