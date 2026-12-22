// Resource declarations for `kinh-doanh`: Khách tiềm năng, Báo giá, Hợp đồng, Công nợ.
import type { BadgeOption, Choice, RepeaterItem } from "@renderer/schema";
import { addDays, demoCode, maskDemoPhone, roundVnd } from "../../data";
import type { DemoResourceSpec } from "../types";
import { LEAD_SOURCES, LEAD_STAGES, PACKAGE_TIERS } from "./seed";

export const LEAD_STAGE_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "moi_tiep_nhan", label: "Mới tiếp nhận", color: "neutral" },
  { value: "dang_tu_van", label: "Đang tư vấn", color: "info" },
  { value: "da_gui_bao_gia", label: "Đã gửi báo giá", color: "warning" },
  { value: "chot_thanh_cong", label: "Chốt thành công", color: "success" },
  { value: "tam_dung", label: "Tạm dừng", color: "danger" },
];

const LEAD_SOURCE_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "hoi_thao", label: "Hội thảo chuyên ngành", color: "info" },
  { value: "doi_tac", label: "Đối tác giới thiệu", color: "success" },
  { value: "truc_tuyen", label: "Đăng ký trực tuyến", color: "warning" },
  { value: "tu_van_truc_tiep", label: "Tư vấn trực tiếp", color: "neutral" },
];

const QUOTE_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "ban_nhap", label: "Bản nháp", color: "neutral" },
  { value: "da_gui", label: "Đã gửi khách", color: "info" },
  { value: "da_duyet", label: "Khách đồng ý", color: "success" },
  { value: "het_han", label: "Hết hiệu lực", color: "danger" },
];

export const CONTRACT_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "cho_ky", label: "Chờ ký duyệt", color: "warning" },
  { value: "hieu_luc", label: "Đang hiệu lực", color: "info" },
  { value: "hoan_thanh", label: "Đã nghiệm thu", color: "success" },
  { value: "thanh_ly", label: "Đã thanh lý", color: "neutral" },
];

export const RECEIVABLE_STATUS_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "chua_den_han", label: "Chưa đến hạn", color: "neutral" },
  { value: "sap_den_han", label: "Sắp đến hạn", color: "warning" },
  { value: "qua_han", label: "Quá hạn", color: "danger" },
  { value: "da_thu_du", label: "Đã thu đủ", color: "success" },
];

const PACKAGE_TIER_BADGES: [BadgeOption, ...BadgeOption[]] = [
  { value: "co_ban", label: "Gói Khởi đầu", color: "neutral" },
  { value: "tieu_chuan", label: "Gói Vận hành chuẩn", color: "info" },
  { value: "doanh_nghiep", label: "Gói Toàn doanh nghiệp", color: "success" },
];

const STAGE_CHOICES: Choice[] = LEAD_STAGES.map((s) => ({ value: s.value, label: s.label }));
const SOURCE_CHOICES: Choice[] = LEAD_SOURCES.map((s) => ({ value: s.value, label: s.label }));
const TIER_CHOICES: Choice[] = PACKAGE_TIERS.map((t) => ({ value: t.value, label: t.label }));

export const kinhDoanhResources: readonly DemoResourceSpec[] = [
  // 1. Khách tiềm năng (92 active rows + 2 trashed)
  {
    slug: "khach-tiem-nang",
    label: "Khách tiềm năng",
    singularLabel: "khách tiềm năng",
    icon: "users",
    titleField: "company_name",
    subtitleField: "contact_person",
    recordTitle: (r) => `${String(r.code ?? "")} · ${String(r.company_name ?? "")}`,
    infolistEntryVisible: (entryName, record) => {
      if (entryName === "pause_reason") return record.stage === "tam_dung";
      return true;
    },
    conflictCheck: true,
    createAnother: true,
    maskColumn: {
      phone: maskDemoPhone,
    },
    canRecord: (record) => {
      const stage = String(record.stage ?? "");
      return {
        view: true,
        update: true,
        delete: stage !== "chot_thanh_cong",
        actions: {
          "chuyen-gui-bao-gia": stage === "moi_tiep_nhan" || stage === "dang_tu_van",
          "chot-co-hoi": stage !== "chot_thanh_cong" && stage !== "tam_dung",
          "tam-dung-co-hoi": stage !== "tam_dung" && stage !== "chot_thanh_cong",
        },
      };
    },
    tabFilter: {
      "dang-theo-doi": (r) => r.stage === "moi_tiep_nhan" || r.stage === "dang_tu_van",
      "da-gui-bao-gia": (r) => r.stage === "da_gui_bao_gia",
      "uu-tien-cao": (r) => Boolean(r.is_priority) && r.stage !== "tam_dung",
      "chot-thanh-cong": (r) => r.stage === "chot_thanh_cong",
    },
    listKpis: {
      spec: {
        items: [
          { id: "kd-kpi-open", label: "Đang tư vấn", format: "number", icon: "users", color: "info", filter_tab: "dang-theo-doi" },
          { id: "kd-kpi-quoted", label: "Đã gửi báo giá", format: "number", icon: "doc", color: "warning", filter_tab: "da-gui-bao-gia" },
          { id: "kd-kpi-won", label: "Đã chốt hợp đồng", format: "number", icon: "check", color: "success", filter_tab: "chot-thanh-cong" },
          { id: "kd-kpi-pipeline", label: "Tổng quy mô phễu mở", format: "money", currency: "VND", icon: "coins", color: "info" },
        ],
        charts_label: "Xem biểu đồ phân bổ phễu bán hàng",
        charts: [
          {
            type: "chart",
            id: "kd-chart-stage-bar",
            title: "Số lượng cơ hội theo từng giai đoạn",
            variant: "bar",
            format: "number",
            y_axis: true,
          },
        ],
      },
      compute: (db) => {
        const all = db.records("khach-tiem-nang");
        const openCount = all.filter((r) => r.stage === "moi_tiep_nhan" || r.stage === "dang_tu_van").length;
        const quotedCount = all.filter((r) => r.stage === "da_gui_bao_gia").length;
        const wonCount = all.filter((r) => r.stage === "chot_thanh_cong").length;
        const openValue = all
          .filter((r) => r.stage !== "tam_dung" && r.stage !== "chot_thanh_cong")
          .reduce((sum, r) => sum + Number(r.estimated_value ?? 0), 0);
        return [
          { id: "kd-kpi-open", value: openCount, note: "Đang trao đổi nhu cầu" },
          { id: "kd-kpi-quoted", value: quotedCount, note: "Chờ khách phản hồi giá" },
          { id: "kd-kpi-won", value: wonCount, note: "Đã chuyển sang hợp đồng" },
          { id: "kd-kpi-pipeline", value: openValue, note: "Ước tính cơ hội đang mở" },
        ];
      },
    },
    table: {
      quick_view: true,
      soft_deletes: true,
      per_page: 25,
      default_sort: { column: "last_contact_at", direction: "desc" },
      customizable: {
        locked_columns: ["code", "company_name"],
        default_hidden_columns: ["source", "is_priority"],
        default_density: "default",
      },
      csv_export: { filename: "khach-tiem-nang.csv", max_rows: 5000, can_export_unmasked: true },
      tabs: [
        { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
        { slug: "dang-theo-doi", label: "Đang tư vấn", icon: "chat", badge: true, badge_color: "info" },
        { slug: "da-gui-bao-gia", label: "Đã gửi báo giá", icon: "doc", badge: true, badge_color: "warning" },
        { slug: "uu-tien-cao", label: "Ưu tiên cao", icon: "flag", badge: true, badge_color: "danger" },
        { slug: "chot-thanh-cong", label: "Chốt thành công", icon: "check", badge: true, badge_color: "success" },
      ],
      default_tab: "tat-ca",
      columns: [
        { type: "text", name: "code", label: "Mã KH", mono: true, copyable: true, searchable: true, sortable: true },
        { type: "text", name: "company_name", label: "Khách hàng doanh nghiệp", limit: 28, description: "contact_person", searchable: true, sortable: true },
        { type: "text", name: "phone", label: "Điện thoại", masked: true, copyable: true, hide_below: "md" },
        { type: "badge", name: "source", label: "Nguồn", sortable: true, hide_below: "lg", options: LEAD_SOURCE_BADGES },
        {
          type: "money",
          name: "estimated_value",
          label: "Giá trị dự kiến",
          currency: "VND",
          sortable: true,
          summaries: ["sum", "avg"],
          editable: { kind: "money", min: 0, max: 5_000_000_000 },
        },
        {
          type: "number",
          name: "win_probability",
          label: "Xác suất",
          suffix: "%",
          sortable: true,
          summaries: ["avg"],
          editable: { kind: "number", min: 0, max: 100 },
        },
        { type: "toggle", name: "is_priority", label: "Ưu tiên", sortable: true, hide_below: "lg" },
        { type: "date", name: "last_contact_at", label: "Liên hệ gần nhất", format: "datetime", sortable: true, hide_below: "md" },
        {
          type: "badge",
          name: "stage",
          label: "Giai đoạn",
          sortable: true,
          options: LEAD_STAGE_BADGES,
          editable: {
            kind: "select",
            required: true,
            options: [STAGE_CHOICES[0]!, ...STAGE_CHOICES.slice(1)],
          },
        },
      ],
      filters: [
        { type: "select", name: "stage", label: "Giai đoạn", display: "chips", options: STAGE_CHOICES },
        { type: "select", name: "source", label: "Nguồn tiếp cận", options: SOURCE_CHOICES },
        { type: "ternary", name: "is_priority", label: "Độ ưu tiên", true_label: "Ưu tiên cao", false_label: "Thường" },
        { type: "date_range", name: "last_contact_at", label: "Ngày liên hệ", presets: true },
      ],
      advanced_filters: [
        { name: "company_name", label: "Tên doanh nghiệp", kind: "text" },
        { name: "stage", label: "Giai đoạn", kind: "select", options: [STAGE_CHOICES[0]!, ...STAGE_CHOICES.slice(1)] },
        { name: "estimated_value", label: "Giá trị dự kiến", kind: "money", currency: "VND" },
        { name: "win_probability", label: "Xác suất chốt", kind: "number" },
        { name: "is_priority", label: "Ưu tiên cao", kind: "boolean" },
      ],
      actions: [
        { type: "view" },
        { type: "edit" },
        {
          type: "custom",
          name: "chuyen-gui-bao-gia",
          label: "Đã gửi báo giá",
          icon: "send",
          color: "info",
          confirm: {
            kind: "confirm",
            title: "Chuyển cơ hội sang giai đoạn Đã gửi báo giá?",
            confirm_label: "Cập nhật giai đoạn",
          },
        },
        {
          type: "custom",
          name: "chot-co-hoi",
          label: "Chốt thành công",
          icon: "check",
          color: "success",
          confirm: {
            kind: "confirm",
            title: "Xác nhận khách hàng đã chốt hợp tác?",
            description: "Xác suất chốt sẽ được cập nhật lên 100%.",
            confirm_label: "Xác nhận chốt",
          },
        },
        {
          type: "custom",
          name: "tam-dung-co-hoi",
          label: "Tạm dừng",
          icon: "warning",
          color: "danger",
          confirm: {
            kind: "reason",
            title: "Tạm dừng theo dõi cơ hội này?",
            min_reason: 8,
            confirm_label: "Tạm dừng",
          },
        },
        { type: "delete" },
        { type: "restore" },
        { type: "force_delete" },
      ],
      bulk_actions: [{ type: "bulk_delete" }, { type: "bulk_restore" }, { type: "bulk_force_delete" }],
    },
    headerActions: [
      {
        type: "custom",
        name: "chot-co-hoi",
        label: "Chốt thành công",
        icon: "check",
        color: "success",
        confirm: {
          kind: "confirm",
          title: "Xác nhận khách hàng đã chốt hợp tác?",
          confirm_label: "Xác nhận chốt",
        },
      },
    ],
    actions: {
      "chuyen-gui-bao-gia": ({ record, updateRecord }) => {
        if (record) updateRecord("khach-tiem-nang", record._key, { stage: "da_gui_bao_gia", win_probability: 70 });
        return { notification: { status: "info", title: "Đã chuyển sang giai đoạn gửi báo giá" } };
      },
      "chot-co-hoi": ({ record, updateRecord }) => {
        if (record) updateRecord("khach-tiem-nang", record._key, { stage: "chot_thanh_cong", win_probability: 100 });
        return { notification: { status: "success", title: "Đã đánh dấu chốt cơ hội thành công" } };
      },
      "tam-dung-co-hoi": ({ record, reason, updateRecord }) => {
        if (record) {
          updateRecord("khach-tiem-nang", record._key, {
            stage: "tam_dung",
            win_probability: 0,
            pause_reason: reason ?? "Tạm dừng theo yêu cầu khách hàng.",
          });
        }
        return { notification: { status: "warning", title: "Đã tạm dừng theo dõi cơ hội" } };
      },
    },
    form: {
      columns: 2,
      sections: [],
      tabs: [
        {
          id: "thong-tin-khach",
          label: "Doanh nghiệp và người liên hệ",
          icon: "users",
          sections: [
            {
              title: "Hồ sơ khách hàng tiềm năng",
              columns: 2,
              fields: [
                { type: "text", name: "code", label: "Mã cơ hội", required: true, mono: true, default: "KH-5100" },
                { type: "text", name: "company_name", label: "Tên doanh nghiệp", required: true, max_length: 160 },
                { type: "text", name: "contact_person", label: "Người đại diện liên hệ", required: true, max_length: 120 },
                { type: "text", name: "phone", label: "Số điện thoại", required: true, input: "tel", vn_format: "phone" },
                { type: "text", name: "email", label: "Thư điện tử", required: true, input: "email" },
                { type: "select", name: "source", label: "Nguồn tiếp cận", required: true, default: "hoi_thao", options: SOURCE_CHOICES },
                { type: "text", name: "address", label: "Địa chỉ văn phòng", span: "full", max_length: 200 },
              ],
            },
          ],
        },
        {
          id: "danh-gia-co-hoi",
          label: "Đánh giá quy mô và giai đoạn",
          icon: "coins",
          sections: [
            {
              title: "Dự báo doanh số",
              columns: 2,
              fields: [
                { type: "text", name: "owner_name", label: "Chuyên viên phụ trách", required: true, default: "Lê Hoàng Nam", keep_on_create_another: true },
                { type: "select", name: "stage", label: "Giai đoạn phễu", required: true, default: "moi_tiep_nhan", options: STAGE_CHOICES },
                { type: "money", name: "estimated_value", label: "Giá trị dự kiến", required: true, currency: "VND", min: 0, default: 45_000_000, in_words: true },
                {
                  type: "number",
                  name: "win_probability",
                  label: "Xác suất thành công",
                  required: true,
                  min: 0,
                  max: 100,
                  default: 30,
                  suffix: "%",
                  disabled_when: { field: "stage", op: "eq", value: "tam_dung" },
                },
                { type: "datetime", name: "last_contact_at", label: "Thời điểm trao đổi gần nhất", required: true },
                { type: "toggle", name: "is_priority", label: "Cơ hội trọng điểm cần ưu tiên", default: false },
                {
                  type: "tags",
                  name: "tags",
                  label: "Nhãn phân nhóm",
                  span: "full",
                  suggestions: ["Quy mô vừa", "Chuỗi cửa hàng", "Cần triển khai gấp", "Gia hạn năm"],
                },
                {
                  type: "textarea",
                  name: "pause_reason",
                  label: "Lý do tạm dừng",
                  span: "full",
                  rows: 2,
                  visible_when: { field: "stage", op: "eq", value: "tam_dung" },
                },
                { type: "textarea", name: "notes", label: "Ghi chú nhu cầu khách hàng", span: "full", rows: 3 },
              ],
            },
          ],
        },
      ],
    },
    infolist: {
      columns: 2,
      sections: [
        {
          title: "Thông tin doanh nghiệp",
          columns: 2,
          entries: [
            { type: "text", name: "code", label: "Mã cơ hội", mono: true, copyable: true },
            { type: "badge", name: "stage", label: "Giai đoạn", options: LEAD_STAGE_BADGES },
            { type: "text", name: "company_name", label: "Doanh nghiệp" },
            { type: "text", name: "contact_person", label: "Người liên hệ" },
            { type: "text", name: "phone", label: "Điện thoại", copyable: true },
            { type: "text", name: "email", label: "Thư điện tử", copyable: true },
            { type: "badge", name: "source", label: "Nguồn tiếp cận", options: LEAD_SOURCE_BADGES },
            { type: "text", name: "owner_name", label: "Chuyên viên phụ trách" },
            { type: "text", name: "address", label: "Địa chỉ", span: "full" },
            { type: "text", name: "notes", label: "Ghi chú trao đổi", span: "full" },
          ],
        },
        {
          title: "Chỉ số cơ hội",
          aside: true,
          entries: [
            { type: "money", name: "estimated_value", label: "Giá trị dự kiến", currency: "VND", in_words: true },
            { type: "number", name: "win_probability", label: "Xác suất chốt", suffix: "%" },
            { type: "boolean", name: "is_priority", label: "Cơ hội trọng điểm" },
            { type: "date", name: "last_contact_at", label: "Liên hệ gần nhất", format: "datetime" },
          ],
        },
      ],
    },
    relations: [
      {
        foreignKey: "lead_id",
        schema: {
          name: "bao-gia-da-gui",
          kind: "has_many",
          title: "Các bản báo giá đã lập",
          icon: "doc",
          resource: { slug: "bao-gia", label: "Báo giá", singular_label: "báo giá" },
          can: { create: false, attach: false, detach: false },
          table: {
            columns: [
              { type: "text", name: "code", label: "Mã BG", mono: true },
              { type: "badge", name: "package_tier", label: "Gói giải pháp", options: PACKAGE_TIER_BADGES },
              { type: "date", name: "valid_until", label: "Hiệu lực đến", format: "date" },
              { type: "money", name: "total_amount", label: "Tổng giá trị", currency: "VND" },
              { type: "badge", name: "status", label: "Trạng thái", options: QUOTE_STATUS_BADGES },
            ],
          },
        },
      },
    ],
  },

  // 2. Báo giá (56 rows, dependent options discount_policy -> package_tier, Repeater line_items, convert to Contract action)
  {
    slug: "bao-gia",
    label: "Báo giá",
    singularLabel: "báo giá",
    icon: "doc",
    titleField: "code",
    subtitleField: "lead.company_name",
    belongsTo: {
      "lead.company_name": { resource: "khach-tiem-nang", foreignKey: "lead_id", titleField: "company_name" },
      lead_id: { resource: "khach-tiem-nang", titleField: "company_name" },
    },
    dependentOptions: {
      discount_policy: (req) => {
        const tier = typeof req.form.package_tier === "string" ? req.form.package_tier : "co_ban";
        if (tier === "doanh_nghiep") {
          return [
            { value: "khong_chiet_khau", label: "Không áp dụng chiết khấu (0%)" },
            { value: "chiet_khau_5", label: "Ưu đãi ký nhanh (5%)" },
            { value: "chiet_khau_10", label: "Ưu đãi gói toàn doanh nghiệp (10%)" },
          ];
        }
        if (tier === "tieu_chuan") {
          return [
            { value: "khong_chiet_khau", label: "Không áp dụng chiết khấu (0%)" },
            { value: "chiet_khau_5", label: "Ưu đãi gói vận hành chuẩn (5%)" },
          ];
        }
        return [{ value: "khong_chiet_khau", label: "Giá niêm yết gói khởi đầu (0%)" }];
      },
    },
    rowUrls: (record, basePath) => ({
      code: `${basePath}/bao-gia/${encodeURIComponent(record._key)}`,
    }),
    canRecord: (record) => ({
      view: true,
      update: record.status !== "het_han",
      delete: record.status === "ban_nhap" || record.status === "het_han",
      actions: {
        "duyet-bao-gia": record.status === "da_gui" || record.status === "ban_nhap",
        "lap-hop-dong": record.status === "da_duyet",
      },
    }),
    beforeSave: (data) => {
      const items = Array.isArray(data.line_items) ? (data.line_items as RepeaterItem[]) : [];
      const gross = items.reduce(
        (sum, it) => sum + Number(it.quantity ?? 0) * Number(it.unit_price ?? 0),
        0,
      );
      const policy = String(data.discount_policy ?? "khong_chiet_khau");
      const pct = policy === "chiet_khau_10" ? 10 : policy === "chiet_khau_5" ? 5 : 0;
      return {
        ...data,
        discount_percent: pct,
        total_amount: roundVnd(gross * (1 - pct / 100), 1000),
      };
    },
    table: {
      per_page: 25,
      default_sort: { column: "issued_date", direction: "desc" },
      columns: [
        { type: "text", name: "code", label: "Mã báo giá", mono: true, link: "page", searchable: true, sortable: true },
        { type: "text", name: "lead.company_name", label: "Khách hàng", limit: 28, searchable: true, sortable: true },
        { type: "badge", name: "package_tier", label: "Gói giải pháp", sortable: true, options: PACKAGE_TIER_BADGES },
        { type: "date", name: "valid_until", label: "Hiệu lực đến", format: "date", sortable: true },
        { type: "number", name: "discount_percent", label: "Chiết khấu", suffix: "%", sortable: true, hide_below: "md" },
        {
          type: "money",
          name: "total_amount",
          label: "Tổng sau chiết khấu",
          currency: "VND",
          sortable: true,
          summaries: ["sum", "avg"],
        },
        { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: QUOTE_STATUS_BADGES },
      ],
      filters: [
        {
          type: "select",
          name: "status",
          label: "Trạng thái",
          display: "chips",
          options: QUOTE_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
        },
        { type: "select", name: "package_tier", label: "Gói giải pháp", options: TIER_CHOICES },
      ],
      actions: [
        { type: "view" },
        { type: "edit" },
        {
          type: "custom",
          name: "duyet-bao-gia",
          label: "Khách đồng ý",
          icon: "check",
          color: "success",
          confirm: {
            kind: "confirm",
            title: "Xác nhận khách hàng đã đồng ý báo giá này?",
            confirm_label: "Đã đồng ý",
          },
        },
        {
          type: "custom",
          name: "lap-hop-dong",
          label: "Lập hợp đồng",
          icon: "clipboard",
          color: "info",
          confirm: {
            kind: "confirm",
            title: "Khởi tạo hợp đồng mới từ báo giá đã duyệt?",
            confirm_label: "Tạo hợp đồng",
          },
        },
        { type: "delete" },
      ],
    },
    headerActions: [
      {
        type: "custom",
        name: "lap-hop-dong",
        label: "Lập hợp đồng từ báo giá",
        icon: "clipboard",
        color: "info",
        confirm: {
          kind: "confirm",
          title: "Khởi tạo hợp đồng mới từ báo giá đã duyệt?",
          confirm_label: "Tạo hợp đồng",
        },
      },
    ],
    actions: {
      "duyet-bao-gia": ({ record, updateRecord }) => {
        if (record) updateRecord("bao-gia", record._key, { status: "da_duyet" });
        return { notification: { status: "success", title: "Báo giá đã chuyển sang Khách đồng ý" } };
      },
      "lap-hop-dong": ({ db, record, createRecord }) => {
        if (!record) {
          return { notification: { status: "warning", title: "Không tìm thấy báo giá" } };
        }
        const count = db.records("hop-dong").length + 1;
        const created = createRecord("hop-dong", {
          code: demoCode("HD", 7100 + count, 4),
          lead_id: String(record.lead_id),
          quote_id: record._key,
          signed_date: db.anchorDate,
          end_date: addDays(db.anchorDate, 365),
          payment_schedule: "theo_tien_do",
          contract_value: Number(record.total_amount ?? 0),
          auto_renew: true,
          status: "cho_ky",
          owner_name: "Lê Hoàng Nam",
          sla_json: JSON.stringify({ phan_hoi_ho_tro_gio: 2, bao_tri_dinh_ky: "Hằng tháng" }, null, 2),
          attachments: [],
          terms_note: `Khởi tạo từ báo giá ${String(record.code)}.`,
        });
        return {
          notification: { status: "success", title: `Đã tạo hợp đồng ${String(created.code)}` },
          redirect: `hop-dong/${created._key}`,
        };
      },
    },
    form: {
      columns: 2,
      sections: [
        {
          title: "Thông tin báo giá",
          columns: 2,
          fields: [
            { type: "text", name: "code", label: "Mã báo giá", required: true, mono: true, default: "BG-6099" },
            { type: "select", name: "lead_id", label: "Khách hàng", required: true, searchable: true },
            { type: "select", name: "package_tier", label: "Gói giải pháp", required: true, default: "tieu_chuan", options: TIER_CHOICES },
            {
              type: "select",
              name: "discount_policy",
              label: "Chính sách chiết khấu",
              required: true,
              options_from_server: true,
              depends_on: ["package_tier"],
            },
            { type: "date", name: "issued_date", label: "Ngày phát hành", required: true },
            { type: "date", name: "valid_until", label: "Hiệu lực đến ngày", required: true },
            {
              type: "select",
              name: "status",
              label: "Trạng thái",
              required: true,
              default: "ban_nhap",
              options: QUOTE_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
            },
            {
              type: "repeater",
              name: "line_items",
              label: "Hạng mục báo giá chi tiết",
              span: "full",
              required: true,
              min_items: 1,
              max_items: 20,
              columns: 4,
              reorderable: true,
              cloneable: true,
              item_key: "line_id",
              item_label: "item_title",
              add_label: "Thêm hạng mục",
              fields: [
                { type: "text", name: "item_title", label: "Tên hạng mục", required: true, span: 2 },
                { type: "number", name: "quantity", label: "Số lượng", required: true, min: 1, max: 100, default: 1 },
                { type: "money", name: "unit_price", label: "Đơn giá", required: true, currency: "VND", min: 0, default: 10_000_000 },
              ],
            },
            { type: "textarea", name: "notes", label: "Điều kiện thương mại kèm theo", span: "full", rows: 2 },
          ],
        },
      ],
    },
    infolist: {
      columns: 2,
      sections: [
        {
          title: "Tổng hợp báo giá",
          columns: 2,
          entries: [
            { type: "text", name: "code", label: "Mã báo giá", mono: true, copyable: true },
            { type: "badge", name: "status", label: "Trạng thái", options: QUOTE_STATUS_BADGES },
            { type: "text", name: "lead.company_name", label: "Khách hàng" },
            { type: "badge", name: "package_tier", label: "Gói giải pháp", options: PACKAGE_TIER_BADGES },
            { type: "date", name: "issued_date", label: "Ngày phát hành", format: "date" },
            { type: "date", name: "valid_until", label: "Hiệu lực đến", format: "date" },
            { type: "number", name: "discount_percent", label: "Mức chiết khấu", suffix: "%" },
            { type: "money", name: "total_amount", label: "Tổng thành tiền", currency: "VND", in_words: true },
            { type: "text", name: "notes", label: "Ghi chú thương mại", span: "full" },
          ],
        },
      ],
    },
    relations: [
      {
        foreignKey: "quote_id",
        hiddenOnEdit: true,
        schema: {
          name: "hop-dong-tu-bao-gia",
          kind: "has_many",
          title: "Hợp đồng chuyển đổi từ báo giá",
          icon: "clipboard",
          resource: { slug: "hop-dong", label: "Hợp đồng", singular_label: "hợp đồng" },
          can: { create: false, attach: false, detach: false },
          table: {
            columns: [
              { type: "text", name: "code", label: "Số hợp đồng", mono: true },
              { type: "date", name: "signed_date", label: "Ngày ký", format: "date" },
              { type: "date", name: "end_date", label: "Hết hạn", format: "date" },
              { type: "money", name: "contract_value", label: "Giá trị", currency: "VND" },
              { type: "badge", name: "status", label: "Trạng thái", options: CONTRACT_STATUS_BADGES },
            ],
          },
        },
      },
    ],
  },

  // 3. Hợp đồng (42 rows, Radio cards, multiple FileUpload, JsonField/JsonEntry, has_many CongNo, date consistency validation)
  {
    slug: "hop-dong",
    label: "Hợp đồng",
    singularLabel: "hợp đồng",
    icon: "clipboard",
    titleField: "code",
    subtitleField: "lead.company_name",
    conflictCheck: true,
    belongsTo: {
      "lead.company_name": { resource: "khach-tiem-nang", foreignKey: "lead_id", titleField: "company_name" },
      "quote.code": { resource: "bao-gia", foreignKey: "quote_id", titleField: "code" },
      lead_id: { resource: "khach-tiem-nang", titleField: "company_name" },
      quote_id: { resource: "bao-gia", titleField: "code" },
    },
    validate: (input) => {
      const signed = typeof input.signed_date === "string" ? input.signed_date : "";
      const end = typeof input.end_date === "string" ? input.end_date : "";
      if (signed && end && end < signed) {
        return { end_date: ["Ngày hết hạn hợp đồng phải sau hoặc bằng ngày ký."] };
      }
      return undefined;
    },
    canRecord: (record) => ({
      view: true,
      update: record.status !== "thanh_ly",
      delete: record.status === "cho_ky",
      actions: {
        "kich-hoat-hop-dong": record.status === "cho_ky",
        "nghiem-thu-hop-dong": record.status === "hieu_luc",
      },
    }),
    table: {
      per_page: 25,
      default_sort: { column: "signed_date", direction: "desc" },
      customizable: {
        locked_columns: ["code", "lead.company_name"],
        default_hidden_columns: ["auto_renew"],
        default_density: "default",
      },
      csv_export: { filename: "danh-sach-hop-dong.csv", max_rows: 5000 },
      columns: [
        { type: "text", name: "code", label: "Số hợp đồng", mono: true, copyable: true, searchable: true, sortable: true },
        { type: "text", name: "lead.company_name", label: "Khách hàng", limit: 30, searchable: true, sortable: true },
        { type: "text", name: "quote.code", label: "Báo giá gốc", mono: true, hide_below: "lg" },
        { type: "date", name: "signed_date", label: "Ngày ký", format: "date", lunar: true, sortable: true },
        { type: "date", name: "end_date", label: "Hết hạn", format: "date", sortable: true, hide_below: "md" },
        {
          type: "money",
          name: "contract_value",
          label: "Giá trị hợp đồng",
          currency: "VND",
          sortable: true,
          summaries: ["sum", "avg", "max"],
        },
        { type: "toggle", name: "auto_renew", label: "Tự gia hạn", sortable: true, hide_below: "lg" },
        { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: CONTRACT_STATUS_BADGES },
      ],
      filters: [
        {
          type: "select",
          name: "status",
          label: "Trạng thái",
          display: "chips",
          options: CONTRACT_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
        },
        { type: "ternary", name: "auto_renew", label: "Gia hạn tự động" },
        { type: "date_range", name: "signed_date", label: "Ngày ký", presets: true },
      ],
      actions: [
        { type: "view" },
        { type: "edit" },
        {
          type: "custom",
          name: "kich-hoat-hop-dong",
          label: "Duyệt hiệu lực",
          icon: "check",
          color: "info",
          confirm: {
            kind: "confirm",
            title: "Kích hoạt hiệu lực thực hiện hợp đồng?",
            confirm_label: "Kích hoạt",
          },
        },
        {
          type: "custom",
          name: "nghiem-thu-hop-dong",
          label: "Nghiệm thu hoàn tất",
          icon: "check",
          color: "success",
          confirm: {
            kind: "confirm",
            title: "Xác nhận đã ký biên bản nghiệm thu hoàn tất hợp đồng?",
            confirm_label: "Đã nghiệm thu",
          },
        },
        { type: "delete" },
      ],
    },
    actions: {
      "kich-hoat-hop-dong": ({ record, updateRecord }) => {
        if (record) updateRecord("hop-dong", record._key, { status: "hieu_luc" });
        return { notification: { status: "success", title: "Hợp đồng đã chính thức có hiệu lực" } };
      },
      "nghiem-thu-hop-dong": ({ record, updateRecord }) => {
        if (record) updateRecord("hop-dong", record._key, { status: "hoan_thanh" });
        return { notification: { status: "success", title: "Đã hoàn tất nghiệm thu hợp đồng" } };
      },
    },
    form: {
      columns: 2,
      sections: [
        {
          title: "Điều khoản chính của hợp đồng",
          columns: 2,
          fields: [
            { type: "text", name: "code", label: "Số hợp đồng", required: true, mono: true, default: "HD-7099" },
            { type: "select", name: "lead_id", label: "Khách hàng", required: true, searchable: true },
            { type: "select", name: "quote_id", label: "Báo giá căn cứ", searchable: true },
            { type: "text", name: "owner_name", label: "Người phụ trách hợp đồng", required: true, default: "Lê Hoàng Nam" },
            { type: "date", name: "signed_date", label: "Ngày ký kết", required: true, lunar: true },
            { type: "date", name: "end_date", label: "Ngày kết thúc hiệu lực", required: true },
            {
              type: "money",
              name: "contract_value",
              label: "Tổng giá trị hợp đồng",
              required: true,
              currency: "VND",
              min: 0,
              default: 50_000_000,
              in_words: true,
            },
            {
              type: "select",
              name: "status",
              label: "Trạng thái",
              required: true,
              default: "cho_ky",
              options: CONTRACT_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
            },
            {
              type: "radio",
              name: "payment_schedule",
              label: "Lộ trình thanh toán",
              required: true,
              cards: true,
              span: "full",
              default: "theo_tien_do",
              options: [
                { value: "mot_dot", label: "Thanh toán một đợt", description: "Thu đủ 100% ngay sau khi nghiệm thu bàn giao" },
                { value: "theo_tien_do", label: "Chia theo tiến độ 50% / 50%", description: "Tạm ứng 50% khi ký và 50% khi nghiệm thu" },
                { value: "dinh_ky", label: "Thanh toán định kỳ hằng quý", description: "Đối soát và xuất hoá đơn vào đầu mỗi quý" },
              ],
            },
            { type: "toggle", name: "auto_renew", label: "Tự động gia hạn khi hết kỳ", default: true },
            {
              type: "file_upload",
              name: "attachments",
              label: "Phụ lục và biên bản đính kèm",
              span: "full",
              multiple: true,
              max_files: 5,
              max_kb: 4096,
              accept: ["application/pdf", "image/png", "image/jpeg"],
            },
            { type: "json", name: "sla_json", label: "Cam kết chất lượng phục vụ (JSON)", span: "full", rows: 5 },
            { type: "textarea", name: "terms_note", label: "Ghi chú nghiệm thu", span: "full", rows: 2 },
          ],
        },
      ],
    },
    infolist: {
      columns: 2,
      sections: [
        {
          title: "Chi tiết hợp đồng",
          columns: 2,
          entries: [
            { type: "text", name: "code", label: "Số hợp đồng", mono: true, copyable: true },
            { type: "badge", name: "status", label: "Trạng thái", options: CONTRACT_STATUS_BADGES },
            { type: "text", name: "lead.company_name", label: "Khách hàng" },
            { type: "text", name: "quote.code", label: "Báo giá gốc", mono: true },
            { type: "date", name: "signed_date", label: "Ngày ký kết", format: "date", lunar: true },
            { type: "date", name: "end_date", label: "Ngày hết hạn", format: "date" },
            { type: "money", name: "contract_value", label: "Giá trị hợp đồng", currency: "VND", in_words: true },
            { type: "boolean", name: "auto_renew", label: "Tự động gia hạn" },
            { type: "text", name: "terms_note", label: "Ghi chú nghiệm thu", span: "full" },
            { type: "json", name: "sla_json", label: "Cam kết phục vụ (JSON)", span: "full" },
          ],
        },
      ],
    },
    relations: [
      {
        foreignKey: "contract_id",
        schema: {
          name: "dot-thanh-toan",
          kind: "has_many",
          title: "Các đợt công nợ và thu tiền của hợp đồng",
          icon: "coins",
          resource: { slug: "cong-no", label: "Công nợ", singular_label: "khoản công nợ" },
          can: { create: false, attach: false, detach: false },
          table: {
            columns: [
              { type: "text", name: "code", label: "Mã đợt", mono: true },
              { type: "text", name: "installment_label", label: "Nội dung đợt thu" },
              { type: "date", name: "due_date", label: "Hạn thanh toán", format: "date" },
              { type: "money", name: "amount_due", label: "Phải thu", currency: "VND", summaries: ["sum"] },
              { type: "money", name: "balance_due", label: "Còn lại", currency: "VND", summaries: ["sum"] },
              { type: "badge", name: "status", label: "Trạng thái", options: RECEIVABLE_STATUS_BADGES },
            ],
          },
        },
      },
    ],
  },

  // 4. Công nợ (64 rows, balance_due = amount_due - amount_paid, record payment action with input dialog)
  {
    slug: "cong-no",
    label: "Công nợ",
    singularLabel: "khoản công nợ",
    icon: "coins",
    titleField: "code",
    subtitleField: "lead.company_name",
    belongsTo: {
      "contract.code": { resource: "hop-dong", foreignKey: "contract_id", titleField: "code" },
      "lead.company_name": { resource: "khach-tiem-nang", foreignKey: "lead_id", titleField: "company_name" },
      contract_id: { resource: "hop-dong", titleField: "code" },
      lead_id: { resource: "khach-tiem-nang", titleField: "company_name" },
    },
    belongsToMany: {
      related_contract_ids: { resource: "hop-dong", titleField: "code" },
    },
    infolistEntryVisible: (entryName, record) => {
      if (entryName === "note") return typeof record.note === "string" && record.note.trim().length > 0;
      return true;
    },
    tabFilter: {
      "qua-han": (r) => r.status === "qua_han",
      "sap-den-han": (r) => r.status === "sap_den_han",
      "da-thu-du": (r) => r.status === "da_thu_du",
    },
    canRecord: (record) => ({
      view: true,
      update: true,
      delete: Number(record.amount_paid ?? 0) === 0,
      actions: {
        "ghi-nhan-thu-tien": Number(record.balance_due ?? 0) > 0,
      },
    }),
    beforeSave: (data, { db }) => {
      const due = Math.max(0, Number(data.amount_due ?? 0));
      const paid = Math.max(0, Math.min(due, Number(data.amount_paid ?? 0)));
      const balance = due - paid;
      const dueDate = typeof data.due_date === "string" ? data.due_date : db.anchorDate;
      let status = String(data.status ?? "chua_den_han");
      if (balance === 0 && due > 0) {
        status = "da_thu_du";
      } else if (dueDate < db.anchorDate) {
        status = "qua_han";
      }
      return {
        ...data,
        amount_due: due,
        amount_paid: paid,
        balance_due: balance,
        status,
      };
    },
    listKpis: {
      spec: {
        items: [
          { id: "cn-kpi-overdue", label: "Khoản quá hạn", format: "number", icon: "warning", color: "danger", filter_tab: "qua-han" },
          { id: "cn-kpi-due-soon", label: "Sắp đến hạn", format: "number", icon: "clock", color: "warning", filter_tab: "sap-den-han" },
          { id: "cn-kpi-collected", label: "Đã thu đủ", format: "number", icon: "check", color: "success", filter_tab: "da-thu-du" },
          { id: "cn-kpi-balance", label: "Tổng dư nợ còn phải thu", format: "money", currency: "VND", icon: "coins", color: "danger" },
        ],
        charts_label: "Xem biểu đồ cơ cấu công nợ",
      },
      charts: [
        {
          type: "chart",
          schema: {
            type: "chart",
            id: "kd-list-chart-receivable-donut",
            title: "Tỷ trọng theo trạng thái thu",
            variant: "donut",
            format: "number",
          },
          compute: ({ db }) => {
            const all = db.records("cong-no");
            return {
              labels: RECEIVABLE_STATUS_BADGES.map((b) => b.label),
              series: [
                {
                  name: "Số đợt thu",
                  values: RECEIVABLE_STATUS_BADGES.map((b) => all.filter((r) => r.status === b.value).length),
                },
              ],
            };
          },
        },
      ],
      compute: (db) => {
        const all = db.records("cong-no");
        const overdueCount = all.filter((r) => r.status === "qua_han").length;
        const dueSoonCount = all.filter((r) => r.status === "sap_den_han").length;
        const paidCount = all.filter((r) => r.status === "da_thu_du").length;
        const totalBalance = all.reduce((sum, r) => sum + Number(r.balance_due ?? 0), 0);
        return [
          { id: "cn-kpi-overdue", value: overdueCount, note: "Cần đôn đốc thu hồi ngay" },
          { id: "cn-kpi-due-soon", value: dueSoonCount, note: "Đến hạn trong 7 ngày tới" },
          { id: "cn-kpi-collected", value: paidCount, note: "Đã đối soát đủ chứng từ" },
          { id: "cn-kpi-balance", value: totalBalance, note: "Cộng toàn bộ đợt chưa tất toán" },
        ];
      },
    },
    quickViewInfolist: {
      columns: 1,
      sections: [
        {
          title: "Tóm tắt đợt công nợ",
          columns: 1,
          entries: [
            { type: "text", name: "code", label: "Mã công nợ", mono: true, copyable: true },
            { type: "badge", name: "status", label: "Trạng thái", options: RECEIVABLE_STATUS_BADGES },
            { type: "text", name: "lead.company_name", label: "Khách hàng" },
            { type: "text", name: "contract.code", label: "Số hợp đồng", mono: true },
            { type: "text", name: "installment_label", label: "Đợt thanh toán" },
            { type: "date", name: "due_date", label: "Hạn thanh toán", format: "date" },
            { type: "money", name: "amount_due", label: "Số tiền phải thu", currency: "VND" },
            { type: "money", name: "balance_due", label: "Dư nợ còn lại", currency: "VND" },
          ],
        },
      ],
    },
    table: {
      quick_view: true,
      per_page: 25,
      default_sort: { column: "due_date", direction: "asc" },
      customizable: {
        locked_columns: ["code", "lead.company_name"],
        default_hidden_columns: ["amount_paid"],
        default_density: "default",
      },
      csv_export: { filename: "doi-soat-cong-no.csv", max_rows: 5000 },
      tabs: [
        { slug: "tat-ca", label: "Tất cả", is_all: true, badge: true },
        { slug: "qua-han", label: "Quá hạn", icon: "warning", badge: true, badge_color: "danger" },
        { slug: "sap-den-han", label: "Sắp đến hạn", icon: "clock", badge: true, badge_color: "warning" },
        { slug: "da-thu-du", label: "Đã thu đủ", icon: "check", badge: true, badge_color: "success" },
      ],
      default_tab: "tat-ca",
      columns: [
        { type: "text", name: "code", label: "Mã công nợ", mono: true, copyable: true, searchable: true, sortable: true },
        { type: "text", name: "lead.company_name", label: "Khách hàng", limit: 30, description: "installment_label", searchable: true, sortable: true },
        { type: "text", name: "contract.code", label: "Hợp đồng", mono: true, searchable: true, sortable: true, hide_below: "md" },
        { type: "date", name: "due_date", label: "Hạn thanh toán", format: "date", sortable: true },
        { type: "money", name: "amount_due", label: "Phải thu", currency: "VND", sortable: true, summaries: ["sum"], hide_below: "lg" },
        { type: "money", name: "amount_paid", label: "Đã thu", currency: "VND", sortable: true, summaries: ["sum"], hide_below: "md" },
        { type: "money", name: "balance_due", label: "Còn phải thu", currency: "VND", sortable: true, summaries: ["sum"] },
        { type: "badge", name: "status", label: "Trạng thái", sortable: true, options: RECEIVABLE_STATUS_BADGES },
      ],
      filters: [
        {
          type: "select",
          name: "status",
          label: "Trạng thái",
          display: "chips",
          options: RECEIVABLE_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
        },
        { type: "date_range", name: "due_date", label: "Hạn thanh toán", presets: true },
      ],
      actions: [
        { type: "view" },
        { type: "edit" },
        {
          type: "custom",
          name: "ghi-nhan-thu-tien",
          label: "Ghi nhận thu tiền",
          icon: "coins",
          color: "success",
          fields: [
            {
              type: "money",
              name: "received_amount",
              label: "Số tiền khách vừa thanh toán",
              required: true,
              currency: "VND",
              min: 1_000,
              in_words: true,
            },
          ],
        },
        { type: "delete" },
      ],
    },
    headerActions: [
      {
        type: "custom",
        name: "ghi-nhan-thu-tien",
        label: "Ghi nhận thu tiền",
        icon: "coins",
        color: "success",
        fields: [
          {
            type: "money",
            name: "received_amount",
            label: "Số tiền khách vừa thanh toán",
            required: true,
            currency: "VND",
            min: 1_000,
            in_words: true,
          },
        ],
      },
    ],
    actions: {
      "ghi-nhan-thu-tien": ({ db, record, data, updateRecord }) => {
        if (!record) return { notification: { status: "warning", title: "Không tìm thấy khoản công nợ" } };
        const received = Number(data.received_amount ?? 0);
        const due = Number(record.amount_due ?? 0);
        const prevPaid = Number(record.amount_paid ?? 0);
        const nextPaid = Math.min(due, prevPaid + received);
        const nextBalance = due - nextPaid;
        updateRecord("cong-no", record._key, {
          amount_paid: nextPaid,
          balance_due: nextBalance,
          ...(nextBalance === 0 ? { status: "da_thu_du", collected_date: db.anchorDate } : {}),
        });
        return {
          notification: {
            status: "success",
            title: nextBalance === 0 ? "Đã thu đủ toàn bộ khoản công nợ" : "Đã ghi nhận thu một phần công nợ",
          },
        };
      },
    },
    form: {
      columns: 2,
      sections: [
        {
          title: "Thông tin đợt thu công nợ",
          columns: 2,
          fields: [
            { type: "text", name: "code", label: "Mã đợt thu", required: true, mono: true, default: "CN-8099" },
            { type: "select", name: "contract_id", label: "Hợp đồng", required: true, searchable: true },
            { type: "select", name: "lead_id", label: "Khách hàng", required: true, searchable: true },
            { type: "text", name: "installment_label", label: "Nội dung đợt thanh toán", required: true },
            { type: "date", name: "due_date", label: "Hạn thanh toán", required: true },
            { type: "money", name: "amount_due", label: "Số tiền phải thu", required: true, currency: "VND", min: 0, in_words: true },
            { type: "money", name: "amount_paid", label: "Số tiền đã thu", required: true, currency: "VND", min: 0, default: 0 },
            {
              type: "select",
              name: "status",
              label: "Trạng thái",
              required: true,
              default: "chua_den_han",
              options: RECEIVABLE_STATUS_BADGES.map((b) => ({ value: b.value, label: b.label })),
            },
            { type: "textarea", name: "note", label: "Ghi chú đối soát kế toán", span: "full", rows: 2 },
          ],
        },
      ],
    },
    infolist: {
      columns: 2,
      sections: [
        {
          title: "Chi tiết khoản phải thu",
          columns: 2,
          entries: [
            { type: "text", name: "code", label: "Mã công nợ", mono: true, copyable: true },
            { type: "badge", name: "status", label: "Trạng thái", options: RECEIVABLE_STATUS_BADGES },
            { type: "text", name: "lead.company_name", label: "Khách hàng" },
            { type: "text", name: "contract.code", label: "Số hợp đồng", mono: true },
            { type: "text", name: "installment_label", label: "Đợt thanh toán" },
            { type: "date", name: "due_date", label: "Hạn thanh toán", format: "date" },
            { type: "money", name: "amount_due", label: "Số tiền phải thu", currency: "VND" },
            { type: "money", name: "amount_paid", label: "Số tiền đã thu", currency: "VND" },
            { type: "money", name: "balance_due", label: "Dư nợ còn lại", currency: "VND", in_words: true },
            { type: "text", name: "note", label: "Ghi chú đối soát", span: "full" },
          ],
        },
      ],
    },
    relations: [
      {
        fieldOnParent: "related_contract_ids",
        hiddenOnEdit: true,
        schema: {
          name: "hop-dong-goc",
          kind: "belongs_to_many",
          title: "Hợp đồng gốc của đợt công nợ",
          icon: "clipboard",
          resource: { slug: "hop-dong", label: "Hợp đồng", singular_label: "hợp đồng" },
          can: { create: false, attach: false, detach: false },
          table: {
            columns: [
              { type: "text", name: "code", label: "Số hợp đồng", mono: true },
              { type: "date", name: "signed_date", label: "Ngày ký", format: "date" },
              { type: "date", name: "end_date", label: "Hết hạn", format: "date" },
              { type: "money", name: "contract_value", label: "Giá trị hợp đồng", currency: "VND" },
              { type: "badge", name: "status", label: "Trạng thái", options: CONTRACT_STATUS_BADGES },
            ],
          },
        },
      },
    ],
  },
];
