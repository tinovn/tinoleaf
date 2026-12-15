/* Generated from schema/v1/tinoleaf.schema.json by json-schema-to-typescript (pnpm schema:types). Do not edit. */

/**
 * Schema version. v1 only ever gains optional fields and new node types.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SchemaVersion".
 */
export type SchemaVersion = 1;
/**
 * Record key, always a string (integer, UUID and ULID keys alike).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Key".
 */
export type Key = string;
/**
 * Resource slug used in URLs.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Slug".
 */
export type Slug = string;
/**
 * Name of a column or field of the record, as sent in rows and request bodies.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "FieldName".
 */
export type FieldName = string;
/**
 * Language of the panel.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Locale".
 */
export type Locale = "vi" | "en";
/**
 * Semantic color; the renderer maps it to its palette.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Color".
 */
export type Color = "success" | "warning" | "danger" | "info" | "neutral";
/**
 * Two-layer icon of Tino Design System v2.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Icon".
 */
export type Icon =
  | "activity"
  | "badge"
  | "bars"
  | "bell"
  | "blocks"
  | "bolt"
  | "bot"
  | "calendar"
  | "card"
  | "chat"
  | "check"
  | "clipboard"
  | "clock"
  | "code"
  | "coins"
  | "cpu"
  | "crown"
  | "cube"
  | "doc"
  | "filter"
  | "flag"
  | "flow"
  | "gauge"
  | "gear"
  | "globe"
  | "grid"
  | "help"
  | "hourglass"
  | "inbox"
  | "key"
  | "layers"
  | "list"
  | "lock"
  | "mail"
  | "moon"
  | "pie"
  | "plug"
  | "radar"
  | "send"
  | "server"
  | "shield"
  | "sliders"
  | "sun"
  | "tag"
  | "template"
  | "user"
  | "users"
  | "warning";
/**
 * Hide below this width: md = 768 px, lg = 1024 px.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Breakpoint".
 */
export type Breakpoint = "md" | "lg";
/**
 * A value of a record field. null only when the stored value is null.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Scalar".
 */
export type Scalar = string | number | boolean | null;
/**
 * Initial value of a field on a create form.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "DefaultValue".
 */
export type DefaultValue = string | number | boolean;
/**
 * ISO 4217 code.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Currency".
 */
export type Currency = string;
/**
 * Digits after the decimal point.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Decimals".
 */
export type Decimals = number;
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Column".
 */
export type Column = TextColumn | NumberColumn | MoneyColumn | BadgeColumn | ToggleColumn | DateColumn;
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Filter".
 */
export type Filter = SelectFilter | TernaryFilter;
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Field".
 */
export type Field =
  TextField | TextareaField | SelectField | ToggleField | NumberField | MoneyField | DateField | DatetimeField;
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Widget".
 */
export type Widget = StatsWidget | TableWidget;

/**
 * Tinoleaf schema v1: the JSON a Tinoleaf server sends to its renderer, the same for every server language. See http-contract.md.
 */
export interface TinoleafSchemaV1 {
  [k: string]: unknown;
}
/**
 * One choice of a select field or filter.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Choice".
 */
export interface Choice {
  value: string;
  label: string;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Brand".
 */
export interface Brand {
  name: string;
  /**
   * Same-origin URL of the logo image.
   */
  logo_url?: string;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "PanelInfo".
 */
export interface PanelInfo {
  id: string;
  /**
   * URL prefix of the panel.
   */
  path: string;
  brand: Brand;
  locale: Locale;
  /**
   * IANA time zone used to show dates, such as Asia/Ho_Chi_Minh.
   */
  timezone: string;
}
/**
 * JSON in the data-boot attribute of the HTML shell. Enough to draw the login page without a request.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Boot".
 */
export interface Boot {
  schema: SchemaVersion;
  panel: PanelInfo;
  /**
   * Public demo only: sign-in accounts shown on the login page; the first one fills the form. Never set on a real panel.
   *
   * @minItems 1
   * @maxItems 5
   */
  demo_logins?:
    | [DemoLogin]
    | [DemoLogin, DemoLogin]
    | [DemoLogin, DemoLogin, DemoLogin]
    | [DemoLogin, DemoLogin, DemoLogin, DemoLogin]
    | [DemoLogin, DemoLogin, DemoLogin, DemoLogin, DemoLogin];
}
/**
 * One demo account on the login page.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "DemoLogin".
 */
export interface DemoLogin {
  /**
   * Who the account is, such as Quản trị Shop.
   */
  label: string;
  email: string;
  password: string;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "NavItem".
 */
export interface NavItem {
  label: string;
  /**
   * Page id, see Page.
   */
  page: string;
  icon?: Icon;
  /**
   * Count shown next to the item, computed on each _schema request.
   */
  badge?: number;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "NavGroup".
 */
export interface NavGroup {
  label?: string;
  /**
   * @minItems 1
   */
  items: [NavItem, ...NavItem[]];
}
/**
 * What the current user may do on this page. Hidden in the interface AND refused by the server.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Can".
 */
export interface Can {
  create: boolean;
  update: boolean;
  delete: boolean;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RowCan".
 */
export interface RowCan {
  update: boolean;
  delete: boolean;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ResourceMeta".
 */
export interface ResourceMeta {
  slug: Slug;
  /**
   * Plural label, such as Sản phẩm.
   */
  label: string;
  /**
   * Such as sản phẩm.
   */
  singular_label: string;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "PageMeta".
 */
export interface PageMeta {
  kind: "dashboard" | "list" | "create" | "edit";
  title: string;
  resource?: ResourceMeta;
  record_key?: Key;
  can: Can;
}
/**
 * Response of GET {path}/_schema?page=<page id>.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Page".
 */
export interface Page {
  schema: SchemaVersion;
  panel: PanelInfo;
  /**
   * Menu, only with items the user may open.
   */
  navigation: NavGroup[];
  page: PageMeta;
  table?: Table;
  form?: Form;
  /**
   * Only widgets the user may see.
   */
  widgets?: Widget[];
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Table".
 */
export interface Table {
  /**
   * @minItems 1
   */
  columns: [Column, ...Column[]];
  filters?: Filter[];
  actions?: RowAction[];
  bulk_actions?: BulkAction[];
  default_sort?: Sort;
  /**
   * Default page size. Default 25.
   */
  per_page?: 10 | 25 | 50 | 100;
  empty_state?: EmptyState;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TextColumn".
 */
export interface TextColumn {
  type: "text";
  name: FieldName;
  label: string;
  sortable?: boolean;
  /**
   * Searched by ?q= (accent and case insensitive).
   */
  searchable?: boolean;
  hide_below?: Breakpoint;
  /**
   * Name of a column or field of the record, as sent in rows and request bodies.
   */
  description?: string;
  mono?: boolean;
  copyable?: boolean;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "NumberColumn".
 */
export interface NumberColumn {
  type: "number";
  name: FieldName;
  label: string;
  sortable?: boolean;
  /**
   * Searched by ?q= (accent and case insensitive).
   */
  searchable?: boolean;
  hide_below?: Breakpoint;
  decimals?: Decimals;
  /**
   * Unit after the number, such as cái.
   */
  suffix?: string;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "MoneyColumn".
 */
export interface MoneyColumn {
  type: "money";
  name: FieldName;
  label: string;
  sortable?: boolean;
  /**
   * Searched by ?q= (accent and case insensitive).
   */
  searchable?: boolean;
  hide_below?: Breakpoint;
  currency: Currency;
  /**
   * Digits after the decimal point.
   */
  decimals?: number;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "BadgeColumn".
 */
export interface BadgeColumn {
  type: "badge";
  name: FieldName;
  label: string;
  sortable?: boolean;
  /**
   * Searched by ?q= (accent and case insensitive).
   */
  searchable?: boolean;
  hide_below?: Breakpoint;
  /**
   * @minItems 1
   */
  options: [BadgeOption, ...BadgeOption[]];
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "BadgeOption".
 */
export interface BadgeOption {
  value: string;
  label: string;
  color: Color;
}
/**
 * Shows a boolean; not editable in the row.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ToggleColumn".
 */
export interface ToggleColumn {
  type: "toggle";
  name: FieldName;
  label: string;
  sortable?: boolean;
  /**
   * Searched by ?q= (accent and case insensitive).
   */
  searchable?: boolean;
  hide_below?: Breakpoint;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "DateColumn".
 */
export interface DateColumn {
  type: "date";
  name: FieldName;
  label: string;
  sortable?: boolean;
  /**
   * Searched by ?q= (accent and case insensitive).
   */
  searchable?: boolean;
  hide_below?: Breakpoint;
  format: "date" | "datetime";
}
/**
 * Sent as filter[name]=<value>.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SelectFilter".
 */
export interface SelectFilter {
  type: "select";
  name: FieldName;
  label: string;
  /**
   * Static choices. Without options, the renderer loads choices from GET {path}/_options/{resource}/{name}.
   */
  options?: Choice[];
  searchable?: boolean;
  display?: "dropdown" | "chips";
}
/**
 * Sent as filter[name]=true or false.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TernaryFilter".
 */
export interface TernaryFilter {
  type: "ternary";
  name: FieldName;
  label: string;
  true_label?: string;
  false_label?: string;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RowAction".
 */
export interface RowAction {
  type: "edit" | "delete";
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "BulkAction".
 */
export interface BulkAction {
  type: "bulk_delete";
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Sort".
 */
export interface Sort {
  column: FieldName;
  direction: "asc" | "desc";
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "EmptyState".
 */
export interface EmptyState {
  title: string;
  description?: string;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Form".
 */
export interface Form {
  /**
   * Default 1.
   */
  columns?: 1 | 2;
  /**
   * @minItems 1
   */
  sections: [Section, ...Section[]];
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Section".
 */
export interface Section {
  title?: string;
  description?: string;
  /**
   * Draw in the narrow side column.
   */
  aside?: boolean;
  /**
   * @minItems 1
   */
  fields: [Field, ...Field[]];
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TextField".
 */
export interface TextField {
  type: "text";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  hint?: string;
  placeholder?: string;
  /**
   * Take the whole row of a two-column form.
   */
  span?: "full";
  default?: DefaultValue;
  input?: "text" | "email" | "tel" | "url";
  max_length?: number;
  mono?: boolean;
  suffix?: string;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TextareaField".
 */
export interface TextareaField {
  type: "textarea";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  hint?: string;
  placeholder?: string;
  /**
   * Take the whole row of a two-column form.
   */
  span?: "full";
  default?: DefaultValue;
  max_length?: number;
  rows?: number;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SelectField".
 */
export interface SelectField {
  type: "select";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  hint?: string;
  placeholder?: string;
  /**
   * Take the whole row of a two-column form.
   */
  span?: "full";
  default?: DefaultValue;
  /**
   * Static choices. Without options, the renderer loads choices from GET {path}/_options/{resource}/{name}.
   */
  options?: Choice[];
  searchable?: boolean;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ToggleField".
 */
export interface ToggleField {
  type: "toggle";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  hint?: string;
  placeholder?: string;
  /**
   * Take the whole row of a two-column form.
   */
  span?: "full";
  default?: DefaultValue;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "NumberField".
 */
export interface NumberField {
  type: "number";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  hint?: string;
  placeholder?: string;
  /**
   * Take the whole row of a two-column form.
   */
  span?: "full";
  default?: DefaultValue;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "MoneyField".
 */
export interface MoneyField {
  type: "money";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  hint?: string;
  placeholder?: string;
  /**
   * Take the whole row of a two-column form.
   */
  span?: "full";
  default?: DefaultValue;
  currency: Currency;
  decimals?: Decimals;
  min?: number;
  max?: number;
}
/**
 * Value YYYY-MM-DD.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "DateField".
 */
export interface DateField {
  type: "date";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  hint?: string;
  placeholder?: string;
  /**
   * Take the whole row of a two-column form.
   */
  span?: "full";
  default?: DefaultValue;
}
/**
 * Value RFC 3339 with offset; shown in the panel time zone.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "DatetimeField".
 */
export interface DatetimeField {
  type: "datetime";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  hint?: string;
  placeholder?: string;
  /**
   * Take the whole row of a two-column form.
   */
  span?: "full";
  default?: DefaultValue;
}
/**
 * Data: GET {path}/_widgets/{id} returns StatsData.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "StatsWidget".
 */
export interface StatsWidget {
  type: "stats";
  id: string;
  title?: string;
  /**
   * Default full.
   */
  span?: "full" | "main" | "side";
}
/**
 * Data: GET {path}/_widgets/{id} returns TableWidgetData.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TableWidget".
 */
export interface TableWidget {
  type: "table";
  id: string;
  title?: string;
  /**
   * Default full.
   */
  span?: "full" | "main" | "side";
  resource: Slug;
  /**
   * @minItems 1
   */
  columns: [Column, ...Column[]];
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "StatBadge".
 */
export interface StatBadge {
  label: string;
  color: Color;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Stat".
 */
export interface Stat {
  label: string;
  value: number;
  format: "number" | "money" | "percent";
  currency?: Currency;
  decimals?: Decimals;
  description?: string;
  badge?: StatBadge;
  icon?: Icon;
  color?: Color;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "StatsData".
 */
export interface StatsData {
  stats: Stat[];
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TableWidgetData".
 */
export interface TableWidgetData {
  data: Row[];
}
/**
 * One record of a list: _key, _can and the declared columns only.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Row".
 */
export interface Row {
  _key: Key;
  _can: RowCan;
  [k: string]: Scalar | Key | RowCan;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "PaginatorLink".
 */
export interface PaginatorLink {
  url: string | null;
  label: string;
  page?: number | null;
  active: boolean;
}
/**
 * Response of GET {path}/_rows/{resource}: the paginator JSON of the framework.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Rows".
 */
export interface Rows {
  current_page: number;
  data: Row[];
  from: number | null;
  to: number | null;
  last_page: number;
  per_page: number;
  total: number;
  path?: string | null;
  first_page_url?: string | null;
  last_page_url?: string | null;
  next_page_url?: string | null;
  prev_page_url?: string | null;
  links?: PaginatorLink[];
}
/**
 * Response of GET {path}/_records/{resource}/{key}.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Record".
 */
export interface Record {
  key: Key;
  /**
   * Values of the form fields.
   */
  data: {
    [k: string]: Scalar;
  };
  /**
   * Label of the current value of select fields without static options.
   */
  labels?: {
    [k: string]: string;
  };
  can: RowCan;
}
/**
 * Response of POST (201) and PATCH (200) on _records.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Saved".
 */
export interface Saved {
  key: Key;
}
/**
 * Response of GET {path}/_options/{resource}/{field}.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Options".
 */
export interface Options {
  /**
   * @maxItems 50
   */
  data: Choice[];
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Notification".
 */
export interface Notification {
  status: "success" | "warning" | "danger" | "info";
  title: string;
  body?: string;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ActionResult".
 */
export interface ActionResult {
  notification: Notification;
  /**
   * Page id to open next.
   */
  redirect?: string;
}
/**
 * Response of GET {path}/_me.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Me".
 */
export interface Me {
  id: Key;
  name: string;
  email: string;
}
/**
 * Body of 401, 403, 404, 429 and 500. Do not show message as is: the renderer has its own text per status.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Error".
 */
export interface Error {
  message: string;
}
/**
 * Body of 422. errors maps a field name (dotted when nested) to its messages.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ValidationError".
 */
export interface ValidationError {
  message: string;
  errors: {
    /**
     * @minItems 1
     */
    [k: string]: [string, ...string[]];
  };
}
/**
 * Body of POST {path}/_login.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "LoginRequest".
 */
export interface LoginRequest {
  email: string;
  password: string;
  remember?: boolean;
}
/**
 * Body of POST {path}/_action/{resource}/bulk_delete.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "BulkActionRequest".
 */
export interface BulkActionRequest {
  /**
   * @minItems 1
   * @maxItems 100
   */
  ids: [Key, ...Key[]];
}
/**
 * Body of POST and PATCH on _records: form field values.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RecordInput".
 */
export interface RecordInput {
  [k: string]: Scalar;
}
