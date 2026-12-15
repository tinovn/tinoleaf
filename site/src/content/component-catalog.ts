// Catalog of all 22 real Tinoleaf 0.1 components (from schema/v1/tinoleaf.schema.json, crates/tinoleaf, and go/).
// Drives the visual Component Library gallery (`:::gallery`) and Markdown `.md` exports.
import type { Lang } from "../i18n";
import type { DocEdition, DocGalleryScope, DocShowcaseKind } from "../lib/docs-types";

export type ComponentGroupKey = "fields" | "layout" | "columns" | "filters" | "actions" | "widgets";

export interface ComponentCatalogItem {
  id: DocShowcaseKind;
  slug: string;
  group: ComponentGroupKey;
  schemaType: string;
  rustName: string;
  goName: string;
  title: Record<Lang, string>;
  summary: Record<Lang, string>;
}

export const COMPONENT_GROUP_LABELS: Record<ComponentGroupKey, Record<Lang, string>> = {
  fields: { vi: "Trường biểu mẫu (Fields)", en: "Form fields" },
  layout: { vi: "Bố cục biểu mẫu (Layout)", en: "Form layout" },
  columns: { vi: "Cột bảng (Columns)", en: "Table columns" },
  filters: { vi: "Bộ lọc bảng (Filters)", en: "Table filters" },
  actions: { vi: "Thao tác dòng và hàng loạt (Actions)", en: "Row and bulk actions" },
  widgets: { vi: "Widget bảng điều khiển (Widgets)", en: "Dashboard widgets" },
};

export const COMPONENT_CATALOG: readonly ComponentCatalogItem[] = [
  {
    id: "field-text",
    slug: "forms/text-input",
    group: "fields",
    schemaType: "text",
    rustName: "TextInput",
    goName: "NewTextInput",
    title: { vi: "Ô chữ một dòng", en: "Text input" },
    summary: { vi: "Chữ, email, điện thoại, URL, mã đơn cách và hậu tố đơn vị.", en: "Single-line text, email, phone, URL, monospace codes, and unit suffix." },
  },
  {
    id: "field-textarea",
    slug: "forms/textarea",
    group: "fields",
    schemaType: "textarea",
    rustName: "Textarea",
    goName: "NewTextarea",
    title: { vi: "Ô chữ nhiều dòng", en: "Textarea" },
    summary: { vi: "Văn bản dài chiếm trọn hàng, kèm bộ đếm ký tự khi đặt giới hạn.", en: "Full-width multi-line text with live character counter when capped." },
  },
  {
    id: "field-select",
    slug: "forms/select",
    group: "fields",
    schemaType: "select",
    rustName: "Select",
    goName: "NewSelect",
    title: { vi: "Ô chọn & quan hệ", en: "Select" },
    summary: { vi: "Danh sách tĩnh hoặc Combobox tìm kiếm từ xa theo quan hệ belongs_to.", en: "Static option list or searchable remote belongs_to Combobox." },
  },
  {
    id: "field-toggle",
    slug: "forms/toggle",
    group: "fields",
    schemaType: "toggle",
    rustName: "Toggle",
    goName: "NewToggle",
    title: { vi: "Công tắc bật tắt", en: "Toggle" },
    summary: { vi: "Trường boolean gắn nhãn ngang, chú thích và trạng thái khoá.", en: "Horizontal boolean switch row with label, hint, and disabled state." },
  },
  {
    id: "field-number",
    slug: "forms/number-input",
    group: "fields",
    schemaType: "number",
    rustName: "NumberInput",
    goName: "NewNumberInput",
    title: { vi: "Ô nhập số", en: "Number input" },
    summary: { vi: "Số nguyên hoặc thập phân theo ngôn ngữ panel, có ngưỡng và hậu tố.", en: "Locale-grouped integer or decimal input with bounds, step, and unit." },
  },
  {
    id: "field-money",
    slug: "forms/money-input",
    group: "fields",
    schemaType: "money",
    rustName: "MoneyInput",
    goName: "NewMoneyInput",
    title: { vi: "Ô nhập tiền", en: "Money input" },
    summary: { vi: "Tiền tệ lưu số nguyên đơn vị nhỏ nhất, mặc định VND an toàn với bộ gõ.", en: "Minor-unit integer currency input, defaulting to IME-safe VND." },
  },
  {
    id: "field-date",
    slug: "forms/date-picker",
    group: "fields",
    schemaType: "date",
    rustName: "DatePicker",
    goName: "NewDatePicker",
    title: { vi: "Ô chọn ngày", en: "Date picker" },
    summary: { vi: "Chọn ngày lịch chuẩn ISO YYYY-MM-DD không lệch múi giờ.", en: "Calendar date control exchanging timezone-free YYYY-MM-DD strings." },
  },
  {
    id: "field-datetime",
    slug: "forms/date-time-picker",
    group: "fields",
    schemaType: "datetime",
    rustName: "DateTimePicker",
    goName: "NewDateTimePicker",
    title: { vi: "Ô chọn ngày giờ", en: "Date-time picker" },
    summary: { vi: "Nhập giờ theo múi giờ panel và gửi chuỗi RFC 3339 có độ lệch.", en: "Wall-clock input in the panel timezone emitting RFC 3339 timestamps." },
  },
  {
    id: "layout-section",
    slug: "forms/section",
    group: "layout",
    schemaType: "section",
    rustName: "Section",
    goName: "NewSection",
    title: { vi: "Khu biểu mẫu", en: "Form section" },
    summary: { vi: "Thẻ gom nhóm trường có tiêu đề, mô tả và cột phụ aside hai cột.", en: "Titled card grouping fields into main and aside two-column layouts." },
  },
  {
    id: "column-text",
    slug: "tables/text-column",
    group: "columns",
    schemaType: "text",
    rustName: "TextColumn",
    goName: "NewTextColumn",
    title: { vi: "Cột chữ", en: "Text column" },
    summary: { vi: "Hiển thị chữ, dòng phụ, chữ đơn cách, nút sao chép và tiêu đề quan hệ.", en: "Text cell with subtitle line, monospace, copy button, and relation title." },
  },
  {
    id: "column-number",
    slug: "tables/number-column",
    group: "columns",
    schemaType: "number",
    rustName: "NumberColumn",
    goName: "NewNumberColumn",
    title: { vi: "Cột số", en: "Number column" },
    summary: { vi: "Số căn phải đều chữ số theo ngôn ngữ panel, có chữ số lẻ và đơn vị.", en: "Right-aligned tabular numeric cell with locale separators and unit suffix." },
  },
  {
    id: "column-money",
    slug: "tables/money-column",
    group: "columns",
    schemaType: "money",
    rustName: "MoneyColumn",
    goName: "NewMoneyColumn",
    title: { vi: "Cột tiền tệ", en: "Money column" },
    summary: { vi: "Định dạng số nguyên tiền tệ sang 390.000 đ, ₫390,000 hoặc ngoại tệ.", en: "Formats integer minor-unit amounts as 390.000 đ, ₫390,000, or ISO currencies." },
  },
  {
    id: "column-badge",
    slug: "tables/badge-column",
    group: "columns",
    schemaType: "badge",
    rustName: "BadgeColumn",
    goName: "NewBadgeColumn",
    title: { vi: "Cột nhãn trạng thái", en: "Badge column" },
    summary: { vi: "Ánh xạ giá trị trạng thái sang nhãn rõ chữ và 5 màu ngữ nghĩa.", en: "Maps raw status values to explicit labels across five semantic tones." },
  },
  {
    id: "column-toggle",
    slug: "tables/toggle-column",
    group: "columns",
    schemaType: "toggle",
    rustName: "ToggleColumn",
    goName: "NewToggleColumn",
    title: { vi: "Cột công tắc chỉ đọc", en: "Toggle column" },
    summary: { vi: "Công tắc chỉ đọc căn giữa kèm tên trợ năng Có/Không rõ ràng.", en: "Centered read-only switch cell announcing explicit Yes/No accessibility state." },
  },
  {
    id: "column-date",
    slug: "tables/date-column",
    group: "columns",
    schemaType: "date",
    rustName: "DateColumn",
    goName: "NewDateColumn",
    title: { vi: "Cột ngày & ngày giờ", en: "Date column" },
    summary: { vi: "Thẻ <time> định dạng ngày hoặc ngày giờ theo múi giờ panel.", en: "Semantic <time> cell formatting dates or timestamps in the panel timezone." },
  },
  {
    id: "filter-select",
    slug: "tables/select-filter",
    group: "filters",
    schemaType: "select",
    rustName: "SelectFilter",
    goName: "NewSelectFilter",
    title: { vi: "Bộ lọc danh sách & chip", en: "Select filter" },
    summary: { vi: "Lọc theo danh sách thả xuống, dải nút chip hoặc quan hệ từ xa.", en: "Dropdown, pill chip strip, or remote relationship filter on list tables." },
  },
  {
    id: "filter-ternary",
    slug: "tables/ternary-filter",
    group: "filters",
    schemaType: "ternary",
    rustName: "TernaryFilter",
    goName: "NewTernaryFilter",
    title: { vi: "Bộ lọc ba trạng thái", en: "Ternary filter" },
    summary: { vi: "Lọc cột boolean theo Tất cả, nhãn Đúng tuỳ chọn hoặc nhãn Sai.", en: "Three-state boolean filter switching between All, custom True, and False." },
  },
  {
    id: "action-edit",
    slug: "actions/edit-action",
    group: "actions",
    schemaType: "edit",
    rustName: "EditAction",
    goName: "EditAction",
    title: { vi: "Thao tác sửa dòng", en: "Edit action" },
    summary: { vi: "Mở trang sửa bản ghi trên từng dòng được policy cho phép cập nhật.", en: "Opens the record edit form on rows permitted by the resource update policy." },
  },
  {
    id: "action-delete",
    slug: "actions/delete-action",
    group: "actions",
    schemaType: "delete",
    rustName: "DeleteAction",
    goName: "DeleteAction",
    title: { vi: "Thao tác xoá dòng", en: "Delete action" },
    summary: { vi: "Hộp thoại xác nhận xoá một bản ghi, ẩn tự động khi không có quyền.", en: "Confirmation dialog deleting one record, hidden when row policy denies." },
  },
  {
    id: "action-bulk-delete",
    slug: "actions/bulk-delete-action",
    group: "actions",
    schemaType: "bulk_delete",
    rustName: "BulkDeleteAction",
    goName: "BulkDeleteAction",
    title: { vi: "Xoá hàng loạt", en: "Bulk delete action" },
    summary: { vi: "Chọn nhiều dòng (1–100), xoá trong giao dịch và báo số dòng bỏ qua.", en: "Multi-row transactional delete (1–100 keys) reporting exact skipped counts." },
  },
  {
    id: "widget-stats",
    slug: "widgets/stats-widget",
    group: "widgets",
    schemaType: "stats",
    rustName: "StatsWidget",
    goName: "NewStatsWidget",
    title: { vi: "Widget thẻ số liệu", en: "Stats widget" },
    summary: { vi: "Lưới thẻ KPI số, tiền tệ rút gọn và phần trăm kèm chip xu hướng.", en: "KPI card grid formatting numbers, compact money, percentages, and trend chips." },
  },
  {
    id: "widget-table",
    slug: "widgets/table-widget",
    group: "widgets",
    schemaType: "table",
    rustName: "TableWidget",
    goName: "NewTableWidget",
    title: { vi: "Widget bảng mới nhất", en: "Table widget" },
    summary: { vi: "Bảng gọn hiển thị N bản ghi mới nhất theo phạm vi dòng của người dùng.", en: "Compact dashboard table showing the latest N scoped records of a resource." },
  },
];

const SCOPE_GROUPS: Record<DocGalleryScope, readonly ComponentGroupKey[]> = {
  all: ["fields", "layout", "columns", "filters", "actions", "widgets"],
  forms: ["fields", "layout"],
  tables: ["columns", "filters"],
  actions: ["actions"],
  widgets: ["widgets"],
};

export function getGalleryGroups(scope: DocGalleryScope): Array<{
  key: ComponentGroupKey;
  items: ComponentCatalogItem[];
}> {
  return SCOPE_GROUPS[scope].map((key) => ({
    key,
    items: COMPONENT_CATALOG.filter((item) => item.group === key),
  }));
}

export function componentDisplayName(item: ComponentCatalogItem, edition: DocEdition): string {
  return edition === "go" ? item.goName : item.rustName;
}
