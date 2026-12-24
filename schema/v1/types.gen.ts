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
 * Opaque HMAC-signed record version token used for optimistic concurrency checks (schema/v1 1.19).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RecordVersion".
 */
export type RecordVersion = string;
/**
 * Vietnamese business or personal identifier format validated and normalized on the server (schema/v1 1.19).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "VnTextFormat".
 */
export type VnTextFormat = "tax_code" | "enterprise_tax_code" | "cccd" | "phone" | "phone_with_landline";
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
 * Hide a table column below this width: md = 768 px, lg = 1024 px, xl = 1280 px (schema/v1 1.25). xl is for tables: the column stays on the cards that phones show below 768 px, and shows again for a user who turns it on in the column menu.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Breakpoint".
 */
export type Breakpoint = "md" | "lg" | "xl";
/**
 * A value of a record cell or infolist entry. null only when the stored value is null.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Scalar".
 */
export type Scalar = string | number | boolean | null;
/**
 * Value of a form field: a scalar, a list of strings, or a list of repeater items.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "FieldValue".
 */
export type FieldValue = Scalar | string[] | RepeaterItem[];
/**
 * Initial value of a field on a create form.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "DefaultValue".
 */
export type DefaultValue = (string | number | boolean) | string[];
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
 * Named UI colour palette key (schema/v1 1.18). The server sends only the key; the renderer owns the palette table and falls back to the panel default on unknown keys.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Palette".
 */
export type Palette = "leaf" | "ocean" | "indigo" | "violet" | "lotus" | "amber" | "teal" | "slate";
/**
 * UI sans-serif font key (schema/v1 1.18). Absent or inter uses the default Inter font.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "PanelFont".
 */
export type PanelFont = "inter" | "nunito" | "plex" | "source" | "system";
/**
 * Corner radius style (schema/v1 1.18): round (default) or soft (tino-ui data-corner="soft").
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Corners".
 */
export type Corners = "round" | "soft";
/**
 * Frame of the panel: staff draws the staff area (badge, environment chip).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "PanelArea".
 */
export type PanelArea = "customer" | "staff";
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Column".
 */
export type Column = TextColumn | NumberColumn | MoneyColumn | BadgeColumn | ToggleColumn | DateColumn | ImageColumn;
/**
 * Inline cell editor input kind derived from the column and its matching form field.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "EditableCellKind".
 */
export type EditableCellKind = "text" | "number" | "money" | "select" | "toggle";
/**
 * Aggregate function declared on a NumberColumn or MoneyColumn.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SummaryKind".
 */
export type SummaryKind = "sum" | "avg" | "min" | "max";
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Filter".
 */
export type Filter = SelectFilter | TernaryFilter | DateRangeFilter | MonthFilter;
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RowAction".
 */
export type RowAction =
  | {
      type: "view" | "edit" | "delete" | "restore" | "force_delete";
    }
  | CustomAction;
/**
 * Server-declared custom action on a row, page header, or bulk selection.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CustomAction".
 */
export type CustomAction = {
  type: "custom";
  name: Slug;
  label: string;
  icon?: Icon;
  color?: Color;
  confirm?: ActionConfirm;
  /**
   * @minItems 1
   */
  fields?: [Field, ...Field[]];
  /**
   * True when the action is a plain link: the renderer draws <a href> loading the full page, with no dialog and no POST _action call. Omitted when false.
   */
  link?: true;
  /**
   * Address of a link action, in Page.actions and Table.header_actions: a safe relative URL (starts with '/', second character not '/'), or an absolute https URL without user info, always with new_tab (schema/v1 1.23). No backslash/whitespace/control characters, max 2048 chars.
   */
  url?: string;
  /**
   * True when a link action opens in a new browser tab. Omitted when false.
   */
  new_tab?: true;
  /**
   * True when a link action of a record opens another site: its url is then an absolute https URL, always with new_tab. Omitted when false (schema/v1 1.23).
   */
  external?: true;
};
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Field".
 */
export type Field =
  | TextField
  | TextareaField
  | SelectField
  | ToggleField
  | NumberField
  | MoneyField
  | DateField
  | DatetimeField
  | MultiSelectField
  | CheckboxListField
  | RadioField
  | TagsField
  | FileUploadField
  | JsonField
  | RepeaterField;
/**
 * Evaluates against a target field's JSON value in the same scope (true/false for toggle, string choice value for select/radio, number for number/money); filled means non-null, non-empty string, and non-empty array; blank is the opposite. For disabled_when: locks the field (as disabled: true) and ignores submitted values on save. For visible_when: the field is shown only while the condition holds; the renderer skips required on a hidden field, and while evaluating other conditions a hidden field's value counts as null; on save the server ignores a value sent for a hidden field: a form keeps the stored value (update) or uses default (create); inside a repeater item the key is dropped.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "FieldCondition".
 */
export type FieldCondition = {
  field: FieldName;
  op: "eq" | "neq" | "in" | "not_in" | "filled" | "blank";
  value?: string | number | boolean;
  /**
   * @minItems 1
   * @maxItems 50
   */
  values?: [string | number | boolean, ...(string | number | boolean)[]];
};
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "BulkAction".
 */
export type BulkAction =
  | {
      type: "bulk_delete" | "bulk_restore" | "bulk_force_delete";
    }
  | CustomAction;
/**
 * Ascending or descending sort order.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SortDirection".
 */
export type SortDirection = "asc" | "desc";
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "FilterFieldKind".
 */
export type FilterFieldKind = "text" | "number" | "money" | "date" | "select" | "boolean";
/**
 * Row density of a customizable table: default (~52 px/row) or compact (~40 px/row).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TableDensity".
 */
export type TableDensity = "default" | "compact";
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Form".
 */
export type Form = Form1 & {
  /**
   * Default 1.
   */
  columns?: 1 | 2 | 3 | 4;
  /**
   * @minItems 0
   */
  sections: Section[];
  /**
   * Form tabs; when present, sections is [].
   *
   * @minItems 1
   */
  tabs?: [FormTab, ...FormTab[]];
  /**
   * Offer the 'Save and add another' secondary submit action on a create page (schema/v1 1.20); emitted only when page.kind is 'create', page.can.create is true, and the resource opted in.
   */
  create_another?: true;
  /**
   * Disable the unsaved-changes leave confirmation on this form (schema/v1 1.20); omitted when the default warning is active.
   */
  no_unsaved_warning?: true;
  /**
   * Disable the floating SaveBar when the footer SaveBar scrolls out of view on a dirty form (schema/v1 1.20); omitted when active.
   */
  no_floating_save_bar?: true;
};
export type Form1 =
  | {
      sections?: {
        [k: string]: unknown;
      };
    }
  | {
      [k: string]: unknown;
    };
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Section".
 */
export type Section = Section1 & {
  title?: string;
  description?: string;
  /**
   * Draw in the narrow side column.
   */
  aside?: boolean;
  /**
   * Default inherits Form.columns.
   */
  columns?: 1 | 2 | 3 | 4;
  /**
   * @minItems 0
   */
  fields: Field[];
  /**
   * Mixed fields and fieldsets in declaration order; omitted when no fieldsets are used.
   *
   * @minItems 1
   */
  items?: [SectionItem, ...SectionItem[]];
};
export type Section1 =
  | {
      fields?: {
        [k: string]: unknown;
      };
    }
  | {
      [k: string]: unknown;
    };
/**
 * One item in Section.items: either a form field or a Fieldset.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SectionItem".
 */
export type SectionItem = Field | Fieldset;
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Entry".
 */
export type Entry =
  TextEntry | NumberEntry | MoneyEntry | BadgeEntry | BooleanEntry | DateEntry | ImageEntry | JsonEntry | AppEntry;
/**
 * Name of a React component registered by the host application through mount({ blocks }). An unregistered name draws the unsupported-node placeholder; the rest of the page keeps working (schema/v1 1.21).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "AppComponentName".
 */
export type AppComponentName = string;
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Widget".
 */
export type Widget = StatsWidget | TableWidget | ChartWidget;
/**
 * Visual presentation of a ChartWidget.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ChartVariant".
 */
export type ChartVariant = "bar" | "grouped_bar" | "line" | "area_hero" | "donut";
/**
 * How chart values are formatted in axis labels and tooltips.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ChartValueFormat".
 */
export type ChartValueFormat = "number" | "money" | "percent";
/**
 * Relationship cardinality managed by a RelationManager.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RelationKind".
 */
export type RelationKind = "has_many" | "belongs_to_many";
/**
 * On the view page, a short view-only list among the blocks of the record: below the main column, or in the side column. The edit page draws the table (schema/v1 1.23).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RelationCompact".
 */
export type RelationCompact = "main" | "aside";
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CustomPageBlock".
 */
export type CustomPageBlock = CustomPageWidgetGroup | CustomPageTableBlock | CustomPageFormBlock | CustomPageAppBlock;
/**
 * Built-in dashboard period preset identifier.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "PeriodPresetKind".
 */
export type PeriodPresetKind = "today" | "7d" | "30d" | "quarter" | "year";
/**
 * today, past, upcoming and next_days (schema/v1 1.22) are for date fields only. The server works out today in the panel's timezone: past = before today, upcoming = today or later, both without value; next_days = from today to value days later, value a whole number from 1 to 3650.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "FilterRuleOp".
 */
export type FilterRuleOp =
  | "eq"
  | "neq"
  | "contains"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "between"
  | "is_empty"
  | "is_not_empty"
  | "today"
  | "past"
  | "upcoming"
  | "next_days";
/**
 * Color of an icon tile: it tells kinds apart and says nothing about status (schema/v1 1.23).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Hue".
 */
export type Hue = "green" | "blue" | "violet" | "amber" | "red" | "teal" | "slate";
/**
 * Computed value or isolated failure state for one tile in ListKpisData (schema/v1 1.20).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ListKpiItemData".
 */
export type ListKpiItemData = {
  id: Slug;
  value?: number;
  note?: string;
  error?: true;
};

/**
 * Tinoleaf schema v1: the JSON a Tinoleaf server sends to its renderer, the same for every server language. See http-contract.md.
 */
export interface TinoleafSchemaV1 {
  [k: string]: unknown;
}
/**
 * One item of a repeater field value: sub-field names (plus optional server-owned item_key string and lock_field boolean) mapped to scalars, string lists, or nested repeater item lists.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RepeaterItem".
 */
export interface RepeaterItem {
  [k: string]: Scalar | string[] | RepeaterItem[];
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
 * One choice with an optional helper description (checkbox list and radio fields).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ChoiceWithDescription".
 */
export interface ChoiceWithDescription {
  value: string;
  label: string;
  description?: string;
  icon?: Icon;
  color?: Color;
}
/**
 * Custom same-origin hero artwork and optional copy for the sign-in page, replacing the 3D leaf scene and hero logo.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "LoginHero".
 */
export interface LoginHero {
  /**
   * Same-origin relative URL of the hero image (starts with '/', second character not '/', no backslash/whitespace/control characters, max 2048 chars).
   */
  image_url: string;
  /**
   * Accessible label for the hero aside; omitted uses the default label.
   */
  label?: string;
  /**
   * Heading shown over the hero image; omitted uses the default title, "" shows none (schema/v1 1.22).
   */
  title?: string;
  /**
   * Supporting paragraph shown below the hero heading; omitted uses the default text, "" shows none (schema/v1 1.22).
   */
  text?: string;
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
  /**
   * Brand colour of the panel as #rrggbb. The renderer derives the panel's brand tokens from it (fill, hover, text on light and dark surfaces, text on the fill) at AA contrast; absent means Tino green.
   */
  color?: string;
  /**
   * Frame background colour (sidebar and top bar) as #rrggbb. The renderer derives the frame tokens at AA contrast in light and dark modes; absent keeps the area's default frame.
   */
  chrome_color?: string;
  /**
   * Keep the 3D leaf scene in the sign-in hero even when logo_url is set; absent is the default (a same-origin logo replaces the scene in the hero).
   */
  login_scene?: true;
  login_hero?: LoginHero;
  /**
   * Line at the bottom of the sign-in pages; omitted uses the default line, "" shows none (schema/v1 1.22).
   */
  login_footer?: string;
}
/**
 * Top-bar working-context picker configuration pointing at an application-owned endpoint.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ContextPickerRef".
 */
export interface ContextPickerRef {
  /**
   * Accessible label for the picker button and listbox, such as "Đơn vị làm việc".
   */
  label: string;
  /**
   * Same-origin relative URL answering GET (ContextChoices) and PUT ({ value }).
   */
  endpoint: string;
}
/**
 * Per-panel appearance defaults and optional user self-customization toggle (schema/v1 1.18).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Appearance".
 */
export interface Appearance {
  palette?: Palette;
  font?: PanelFont;
  corners?: Corners;
  /**
   * Allow signed-in users to customize mode, palette, font, and corners from the account menu; omitted when false.
   */
  user_choice?: true;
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
  appearance?: Appearance;
  locale: Locale;
  /**
   * IANA time zone used to show dates, such as Asia/Ho_Chi_Minh.
   */
  timezone: string;
  area?: PanelArea;
  /**
   * Environment chip on the top bar of a staff area, such as "Sản xuất".
   */
  environment_label?: string;
  /**
   * True when the panel has a profile page ({path}/profile); the account menu links to it.
   */
  has_profile?: boolean;
  /**
   * Move the language switch, theme toggle, and environment label into the account menu at all viewport widths; omitted when false.
   */
  compact_topbar?: true;
  /**
   * Leave the staff badge out of the top bar and the sign-in page of a staff area, which keeps its dark frame (schema/v1 1.22); omitted when false.
   */
  hide_staff_badge?: true;
  /**
   * The panel is in `locale` only: no language switch, and a language stored in the browser is ignored (schema/v1 1.22); omitted when false.
   */
  single_locale?: true;
  /**
   * Draw every group of page tabs as a bar along the edges of the frame on each page that shows them (schema/v1 1.24); omitted when false.
   */
  flush_tabs?: true;
  /**
   * Text of entries without a value on record pages, such as "Chưa có"; the placeholder of an entry wins (schema/v1 1.23). Omitted: a dash.
   */
  empty_entry_text?: string;
  context_picker?: ContextPickerRef;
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
  /**
   * The panel offers "Forgot password?": the login page links to {path}/forgot-password, and POST _forgot-password and _reset-password exist. Omitted when the panel does not offer it (both endpoints then answer 404).
   */
  password_reset?: true;
  /**
   * The app checks sign-ins itself (Panel::sign_in): the login page hides "Remember me" and POST _login ignores remember. Omitted when the panel checks the stored password (schema/v1 1.21).
   */
  external_sign_in?: true;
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
   * Count shown next to the item, computed on each _schema request. badge_color (schema/v1 1.21) is its color, sent only with a count above 0; absent = the default color. The item of a menu cluster or tab group takes the strongest color among its counted pages: danger, warning, info, success, neutral.
   */
  badge?: number;
  badge_color?: Color;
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
 * One titled or untitled section inside a menu cluster's secondary navigation.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ClusterSection".
 */
export interface ClusterSection {
  label?: string;
  /**
   * @minItems 1
   */
  items: [NavItem, ...NavItem[]];
}
/**
 * Secondary navigation of a menu cluster, present on every list, create, edit, and view page of a resource in the cluster and on the cluster root page (kind = "cluster"); contains only resources the user may view.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ClusterNav".
 */
export interface ClusterNav {
  slug: Slug;
  label: string;
  icon?: Icon;
  /**
   * @minItems 1
   */
  sections: [ClusterSection, ...ClusterSection[]];
  /**
   * Absent = secondary navigation in a side column. "tabs" = one horizontal row of tabs above the content, declared with Panel::tabs (schema/v1 1.21).
   */
  layout?: "tabs";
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
  view?: boolean;
  update: boolean;
  delete: boolean;
  restore?: boolean;
  force_delete?: boolean;
  trashed?: boolean;
  /**
   * Per-row permission for each custom row action; omitted when the table has none.
   */
  actions?: {
    [k: string]: boolean;
  };
  /**
   * Columns the current user may edit inline on this row; omitted when none are editable.
   *
   * @minItems 1
   */
  editable_columns?: [FieldName, ...FieldName[]];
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
  /**
   * Page kind. "cluster" is the root page of a menu cluster; the renderer redirects to the first item of Page.cluster. "custom" is a standalone page composed of Page.blocks.
   */
  kind: "dashboard" | "list" | "create" | "edit" | "view" | "profile" | "cluster" | "custom";
  title: string;
  resource?: ResourceMeta;
  record_key?: Key;
  can: Can;
  /**
   * True when viewing or editing a soft-deleted record.
   */
  trashed?: boolean;
  /**
   * Absent = default page frame. "full" = no page header, no padding, the blocks fill the height left under the top bar (schema/v1 1.21).
   */
  layout?: "full";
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
  infolist?: Infolist;
  /**
   * Custom actions on a view or edit page header that the user may run.
   */
  actions?: CustomAction[];
  /**
   * Only widgets the user may see.
   */
  widgets?: Widget[];
  /**
   * Relation managers on an edit or view page that the user may view; omitted when none are visible.
   *
   * @minItems 1
   */
  relations?: [RelationManager, ...RelationManager[]];
  /**
   * The server answers GET {path}/_relation-counts/{resource}/{key}, the numbers of the relation tabs of this page; omitted when it does not (schema/v1 1.23).
   */
  relation_counts?: true;
  /**
   * React components of the host application among the relations of a view page, only those the user may see on this record (schema/v1 1.23).
   *
   * @minItems 1
   */
  app_sections?: [AppSection, ...AppSection[]];
  global_search?: GlobalSearchConfig;
  /**
   * Panels the current user may access; emitted only when the user can access 2 or more panels.
   *
   * @minItems 2
   */
  panels?: [PanelLink, PanelLink, ...PanelLink[]];
  notifications?: NotificationsConfig;
  profile?: ProfileCapabilities;
  cluster?: ClusterNav;
  /**
   * Subtitle shown below the page heading on custom pages.
   */
  description?: string;
  /**
   * Ordered widget groups, resource-backed tables, and standalone forms of a custom page.
   */
  blocks?: CustomPageBlock[];
  period?: DashboardPeriodSpec;
  list_kpis?: ListKpisSpec;
  /**
   * Page id to open instead of this page, only on the root page (page id "") of a panel with a home page chosen per user (schema/v1 1.21). The menu then has no dashboard item. Absent when the user may open no page.
   */
  redirect?: string;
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
  /**
   * Custom actions in the list page header that the user may run.
   */
  header_actions?: CustomAction[];
  default_sort?: Sort;
  /**
   * Default page size. Default 25.
   */
  per_page?: 10 | 25 | 50 | 100;
  empty_state?: EmptyState;
  /**
   * True when the resource supports soft deletes (deleted_at).
   */
  soft_deletes?: boolean;
  csv_export?: CsvExportSpec;
  csv_import?: CsvImportSpec;
  /**
   * Rows can be dragged into a new order, saved with POST _reorder. The renderer offers it only with no search, no filter value, no sort and every row on one page. Without sort, rows come ordered by the order column. Omitted when false.
   */
  reorderable?: true;
  /**
   * Fields available to the sentence-based advanced filter builder (?rules= JSON FilterQuery). Omitted when disabled.
   *
   * @minItems 1
   */
  advanced_filters?: [FilterFieldSpec, ...FilterFieldSpec[]];
  customizable?: TableCustomizableSpec;
  /**
   * Developer-defined preset filter tabs rendered in the table's shortcuts bar (?tab=<slug>). Omitted when none are declared.
   *
   * @minItems 1
   * @maxItems 12
   */
  tabs?:
    | [TableTabSpec]
    | [TableTabSpec, TableTabSpec]
    | [TableTabSpec, TableTabSpec, TableTabSpec]
    | [TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec]
    | [TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec]
    | [TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec]
    | [TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec]
    | [TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec, TableTabSpec]
    | [
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec
      ]
    | [
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec
      ]
    | [
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec
      ]
    | [
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec,
        TableTabSpec
      ];
  /**
   * Resource slug used in URLs.
   */
  default_tab?: string;
  saved_views?: SavedViewsCapability;
  /**
   * Enable the quick-view drawer on the resource list page via GET {path}/_infolist/{resource}/{key} (schema/v1 1.20); omitted when false.
   */
  quick_view?: true;
  /**
   * The server searches the table its own way (?q=): show the search box although no column is searchable (schema/v1 1.22). Omitted when false.
   */
  searchable?: true;
  /**
   * Text shown in the empty search box; omitted lists the searchable columns (schema/v1 1.22).
   */
  search_placeholder?: string;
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
   * Rows may carry a colored second line for this column in _notes (schema/v1 1.23); omitted when false.
   */
  note?: true;
  /**
   * Rows may carry an icon tile before this column in _tile: the first column only (schema/v1 1.23); omitted when false.
   */
  tile?: true;
  /**
   * Name of a column or field of the record, as sent in rows and request bodies.
   */
  description?: string;
  mono?: boolean;
  copyable?: boolean;
  /**
   * Show at most this many characters, then an ellipsis; the full text appears on hover and keyboard focus. Row data still carries the whole text.
   */
  limit?: number;
  /**
   * From the md breakpoint up, wrap by words up to this many lines, then an ellipsis; the full text appears on hover, tap, and keyboard focus (schema/v1 1.23). Omitted: one line.
   */
  lines?: number;
  /**
   * From the md breakpoint up, the text of this column is at least this many pixels wide, its second line too (schema/v1 1.24). Omitted: the width follows the text.
   */
  min_width?: number;
  /**
   * When present and Row._urls[name] holds a safe relative URL (starts with '/', second character not '/', no backslash/whitespace/control characters, max 2048 chars), the renderer draws a plain <a href> bypassing the SPA router (adding the download attribute for "download"). "external" (1.23): _urls holds a complete https:// address, or http:// when the server allows it, without user info; the renderer opens it in a new tab and marks it as leaving the panel.
   */
  link?: "page" | "download" | "external";
  editable?: EditableCellSpec;
  /**
   * The value is a month as YYYY-MM, shown as 11/2026 in the panel's language; sorting, filters and CSV keep the stored value (schema/v1 1.23). Omitted when false.
   */
  month?: true;
  /**
   * Server masks sensitive characters before emitting Row values (schema/v1 1.19); omitted when false.
   */
  masked?: true;
}
/**
 * Inline cell editing specification on a table column, derived from the matching form field.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "EditableCellSpec".
 */
export interface EditableCellSpec {
  kind: EditableCellKind;
  required?: true;
  min?: number;
  max?: number;
  step?: number;
  max_length?: number;
  /**
   * @minItems 1
   */
  options?: [Choice, ...Choice[]];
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
  /**
   * Rows may carry a colored second line for this column in _notes (schema/v1 1.23); omitted when false.
   */
  note?: true;
  decimals?: Decimals;
  /**
   * Unit after the number, such as cái.
   */
  suffix?: string;
  editable?: EditableCellSpec;
  /**
   * Server-computed aggregates across all filtered records for this column, plus instant browser-side selection summaries.
   *
   * @minItems 1
   * @maxItems 4
   */
  summaries?:
    | [SummaryKind]
    | [SummaryKind, SummaryKind]
    | [SummaryKind, SummaryKind, SummaryKind]
    | [SummaryKind, SummaryKind, SummaryKind, SummaryKind];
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
  /**
   * Rows may carry a colored second line for this column in _notes (schema/v1 1.23); omitted when false.
   */
  note?: true;
  currency: Currency;
  /**
   * Digits after the decimal point.
   */
  decimals?: number;
  editable?: EditableCellSpec;
  /**
   * Server-computed aggregates across all filtered records for this column, plus instant browser-side selection summaries.
   *
   * @minItems 1
   * @maxItems 4
   */
  summaries?:
    | [SummaryKind]
    | [SummaryKind, SummaryKind]
    | [SummaryKind, SummaryKind, SummaryKind]
    | [SummaryKind, SummaryKind, SummaryKind, SummaryKind];
  /**
   * Show the money amount spelled out in words below the number (schema/v1 1.19); omitted when false.
   */
  in_words?: true;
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
   * Rows may carry a colored second line for this column in _notes (schema/v1 1.23); omitted when false.
   */
  note?: true;
  /**
   * @minItems 1
   */
  options: [BadgeOption, ...BadgeOption[]];
  editable?: EditableCellSpec;
  /**
   * Show the label as plain text instead of a colored badge (schema/v1 1.22); omitted when false.
   */
  plain?: true;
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
 * Shows a boolean as a switch. Rows whose _can.editable_columns has the column let the user press it (schema/v1 1.22); the others only show it.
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
  /**
   * Rows may carry a colored second line for this column in _notes (schema/v1 1.23); omitted when false.
   */
  note?: true;
  editable?: EditableCellSpec;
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
  /**
   * Rows may carry a colored second line for this column in _notes (schema/v1 1.23); omitted when false.
   */
  note?: true;
  format: "date" | "datetime";
  /**
   * Show the Vietnamese lunar calendar date (UTC+7) beside the Gregorian date (schema/v1 1.19); omitted when false.
   */
  lunar?: true;
  /**
   * Show only this part of a datetime, in the panel time zone (schema/v1 1.23); the value stays whole. Only with format datetime.
   */
  part?: "date" | "time";
}
/**
 * Displays a thumbnail image loaded from Row.media.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ImageColumn".
 */
export interface ImageColumn {
  type: "image";
  name: FieldName;
  label: string;
  sortable?: boolean;
  /**
   * Searched by ?q= (accent and case insensitive).
   */
  searchable?: boolean;
  hide_below?: Breakpoint;
  /**
   * Rows may carry a colored second line for this column in _notes (schema/v1 1.23); omitted when false.
   */
  note?: true;
  rounded?: "md" | "full";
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
  /**
   * Applied by the renderer when the page URL has no filter[name]; the visitor can clear it, which the renderer keeps as filter[name]= (empty) in the URL.
   */
  default?: string;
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
  /**
   * Applied by the renderer when the page URL has no filter[name]; the visitor can clear it, which the renderer keeps as filter[name]= (empty) in the URL.
   */
  default?: boolean;
}
/**
 * Sent as filter[name]=YYYY-MM-DD..YYYY-MM-DD (also open-ended from.. or ..to).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "DateRangeFilter".
 */
export interface DateRangeFilter {
  type: "date_range";
  name: FieldName;
  label: string;
  default_from?: string;
  default_to?: string;
  min_date?: string;
  max_date?: string;
  presets?: true;
}
/**
 * Sent as filter[name]=YYYY-MM, chosen in a month picker (schema/v1 1.23).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "MonthFilter".
 */
export interface MonthFilter {
  type: "month";
  name: FieldName;
  label: string;
}
/**
 * Confirmation dialog shown before running a custom action.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ActionConfirm".
 */
export interface ActionConfirm {
  kind: "confirm" | "type_name" | "reason";
  title: string;
  description?: string;
  confirm_label?: string;
  cancel_label?: string;
  min_reason?: number;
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
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  input?: "text" | "email" | "tel" | "url";
  max_length?: number;
  mono?: boolean;
  suffix?: string;
  vn_format?: VnTextFormat;
  /**
   * Normalize validated Vietnamese phone numbers to +84... E.164 format instead of local 0... format (schema/v1 1.19); omitted when false.
   */
  phone_e164?: true;
  /**
   * Hide the live {count} / {max_length} counter when max_length is set (schema/v1 1.20); omitted when shown.
   */
  no_character_count?: true;
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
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
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  max_length?: number;
  rows?: number;
  /**
   * Hide the live {count} / {max_length} counter when max_length is set (schema/v1 1.20); omitted when shown.
   */
  no_character_count?: true;
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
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
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  /**
   * Static choices. Without options, the renderer loads choices from GET {path}/_options/{resource}/{name}, or from POST {path}/_options/{resource}/{field_path} when options_from_server is true.
   */
  options?: Choice[];
  searchable?: boolean;
  /**
   * Choices are computed on the server: the renderer fetches them via POST {path}/_options/{resource}/{field_path} (up to 200 choices) and re-fetches whenever a field in depends_on changes; the server re-validates submitted values on save.
   */
  options_from_server?: true;
  /**
   * Sibling field names in the same scope whose changes trigger the renderer to re-fetch choices via POST _options.
   *
   * @minItems 1
   * @maxItems 10
   */
  depends_on?:
    | [FieldName]
    | [FieldName, FieldName]
    | [FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName];
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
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
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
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
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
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
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  currency: Currency;
  decimals?: Decimals;
  min?: number;
  max?: number;
  /**
   * Show live money amount in words below the input (schema/v1 1.19); omitted when false.
   */
  in_words?: true;
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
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
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  /**
   * Show Vietnamese lunar dates (UTC+7) in the calendar picker and below the input (schema/v1 1.19); omitted when false.
   */
  lunar?: true;
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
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
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  /**
   * Show Vietnamese lunar dates (UTC+7) in the calendar picker and below the input (schema/v1 1.19); omitted when false.
   */
  lunar?: true;
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
}
/**
 * Select multiple values from static choices, remote relationship options, or server-computed options.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "MultiSelectField".
 */
export interface MultiSelectField {
  type: "multi_select";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  /**
   * Static choices. Without options, the renderer loads choices from GET {path}/_options/{resource}/{name}, or from POST {path}/_options/{resource}/{field_path} when options_from_server is true.
   */
  options?: Choice[];
  searchable?: boolean;
  min_items?: number;
  max_items?: number;
  /**
   * Choices are computed on the server: the renderer fetches them via POST {path}/_options/{resource}/{field_path} (up to 200 choices) and re-fetches whenever a field in depends_on changes; the server re-validates submitted values on save.
   */
  options_from_server?: true;
  /**
   * Sibling field names in the same scope whose changes trigger the renderer to re-fetch choices via POST _options.
   *
   * @minItems 1
   * @maxItems 10
   */
  depends_on?:
    | [FieldName]
    | [FieldName, FieldName]
    | [FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName]
    | [FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName, FieldName];
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
}
/**
 * Select multiple values from a checklist with optional descriptions.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CheckboxListField".
 */
export interface CheckboxListField {
  type: "checkbox_list";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  /**
   * @minItems 1
   */
  options: [ChoiceWithDescription, ...ChoiceWithDescription[]];
  /**
   * Default 1.
   */
  columns?: 1 | 2 | 3;
  bulk_toggleable?: boolean;
  min_items?: number;
  max_items?: number;
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
}
/**
 * Select one value from a radio list or radio cards.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RadioField".
 */
export interface RadioField {
  type: "radio";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  /**
   * @minItems 1
   */
  options: [ChoiceWithDescription, ...ChoiceWithDescription[]];
  /**
   * When true, draw as RadioCards.
   */
  cards?: boolean;
  /**
   * When true, draw choices as ChoiceButtons with optional icon and color (schema/v1 1.20); mutually exclusive with cards.
   */
  buttons?: true;
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
}
/**
 * Free-text tag list with optional suggestions.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TagsField".
 */
export interface TagsField {
  type: "tags";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  suggestions?: string[];
  max_items?: number;
  max_tag_length?: number;
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
}
/**
 * Upload one or more files or images via private staging endpoints.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "FileUploadField".
 */
export interface FileUploadField {
  type: "file_upload";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  image?: boolean;
  multiple?: boolean;
  max_files?: number;
  max_kb: number;
  /**
   * @minItems 1
   */
  accept: [string, ...string[]];
  /**
   * Hide the automatic file count, format, and size summary below the dropzone (schema/v1 1.20); omitted when shown.
   */
  no_constraints_hint?: true;
}
/**
 * Monospace JSON text field. Its value in Record and RecordInput is a JSON text string (FieldValue string): the server validates syntax, caps size at 65536 bytes, and returns 2-space indented JSON.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "JsonField".
 */
export interface JsonField {
  type: "json";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  placeholder?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  default?: DefaultValue;
  /**
   * Visible text rows. Default 8.
   */
  rows?: number;
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
}
/**
 * Repeatable list of structured sub-field items. Maximum nesting depth is 2 levels (a child repeater cannot contain another repeater); when max_items is omitted the server caps items at 200. item_key is server-owned to match existing items on update (new items have no key until set by the application). item_label names a non-repeater sub-field shown as the item heading. lock_field is server-owned (client values are ignored) and locked items cannot be removed.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RepeaterField".
 */
export interface RepeaterField {
  type: "repeater";
  name: FieldName;
  label: string;
  required?: boolean;
  disabled?: boolean;
  disabled_when?: FieldCondition;
  visible_when?: FieldCondition;
  hint?: string;
  /**
   * Columns occupied in a multi-column form (1..4 or full row).
   */
  span?: "full" | 1 | 2 | 3 | 4;
  /**
   * Initial list of repeater items on a create form.
   */
  default?: RepeaterItem[];
  /**
   * Sub-fields declared for each item. Maximum nesting depth is 2 levels.
   *
   * @minItems 1
   * @maxItems 30
   */
  fields: [Field, ...Field[]];
  /**
   * Label of the button that appends a new item.
   */
  add_label?: string;
  item_key?: FieldName;
  item_label?: FieldName;
  lock_field?: FieldName;
  /**
   * Items can be reordered by dragging or move buttons; omitted when false.
   */
  reorderable?: true;
  /**
   * Items can be collapsed and expanded; omitted when false.
   */
  collapsible?: true;
  /**
   * Items can be cloned; omitted when false.
   */
  cloneable?: true;
  /**
   * Minimum number of items required on save (0..200).
   */
  min_items?: number;
  /**
   * Maximum number of items allowed on save (1..200). When omitted, the server enforces a cap of 200 items.
   */
  max_items?: number;
  /**
   * Grid columns for sub-fields inside each item (1..4). Default 1.
   */
  columns?: 1 | 2 | 3 | 4;
  /**
   * Retain the current value when resetting the create form after 'Save and add another' (schema/v1 1.20); omitted when false.
   */
  keep_on_create_another?: true;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Sort".
 */
export interface Sort {
  column: FieldName;
  direction: SortDirection;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "EmptyState".
 */
export interface EmptyState {
  title: string;
  description?: string;
  action?: EmptyStateAction;
}
/**
 * Primary link button shown below the empty-state description when a table is genuinely empty (no search, no filter value, not in trash mode).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "EmptyStateAction".
 */
export interface EmptyStateAction {
  label: string;
  url: string;
}
/**
 * CSV export configuration for a table when the current user may export.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CsvExportSpec".
 */
export interface CsvExportSpec {
  filename?: string;
  max_rows: number;
  /**
   * Current user may request unmasked PII values via ?unmasked=1 on CSV export (schema/v1 1.19); omitted when false or when the table has no masked columns.
   */
  can_export_unmasked?: true;
}
/**
 * CSV import configuration for a table when the current user may import and create.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CsvImportSpec".
 */
export interface CsvImportSpec {
  max_rows: number;
  max_kb: number;
  /**
   * @minItems 1
   */
  columns: [CsvImportColumn, ...CsvImportColumn[]];
}
/**
 * One column accepted by a table's CSV importer.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CsvImportColumn".
 */
export interface CsvImportColumn {
  name: FieldName;
  label: string;
  required?: boolean;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "FilterFieldSpec".
 */
export interface FilterFieldSpec {
  name: FieldName;
  label: string;
  kind: FilterFieldKind;
  currency?: Currency;
  /**
   * @minItems 1
   */
  options?: [Choice, ...Choice[]];
}
/**
 * Table customization configuration (column visibility, drag-and-drop column order, and row density).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TableCustomizableSpec".
 */
export interface TableCustomizableSpec {
  /**
   * True when the panel persists preferences on the server via /_table-preferences/{table_key}. Omitted when false.
   */
  persisted?: true;
  /**
   * Columns that cannot be hidden; defaults to the first declared non-image column (or the first column if all are images).
   *
   * @minItems 1
   * @maxItems 64
   */
  locked_columns?: [FieldName, ...FieldName[]];
  /**
   * Declared columns hidden by default until the user turns them on. Omitted when empty.
   *
   * @minItems 1
   * @maxItems 64
   */
  default_hidden_columns?: [FieldName, ...FieldName[]];
  default_density?: TableDensity;
}
/**
 * One developer-defined preset tab in a table's shortcuts bar (?tab=<slug>).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TableTabSpec".
 */
export interface TableTabSpec {
  slug: Slug;
  label: string;
  icon?: Icon;
  /**
   * True when the renderer loads the live record count asynchronously from GET {path}/_tab-counts/{resource}. Omitted when false.
   */
  badge?: true;
  badge_color?: Color;
  /**
   * Marks the unfiltered 'all records' tab (does not narrow R::query(user)). Omitted when false.
   */
  is_all?: true;
  default_sort?: Sort1;
}
/**
 * Order of the rows while this tab is open and the user has not sorted by a column, instead of Table.default_sort (schema/v1 1.22). Absent = the order of the table.
 */
export interface Sort1 {
  column: FieldName;
  direction: SortDirection;
}
/**
 * Capability flags for user-saved shortcuts on a table; present only when both the panel and the table enable saved_views.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SavedViewsCapability".
 */
export interface SavedViewsCapability {
  /**
   * True when the current user may create, update, or delete team-shared shortcuts on this panel.
   */
  can_share: boolean;
}
/**
 * Lightweight titled group of fields inside a form section.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Fieldset".
 */
export interface Fieldset {
  type: "fieldset";
  title: string;
  /**
   * Default inherits the section or form columns.
   */
  columns?: 1 | 2 | 3 | 4;
  /**
   * @minItems 1
   */
  fields: [Field, ...Field[]];
}
/**
 * One tab of a multi-tab form.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "FormTab".
 */
export interface FormTab {
  id: Slug;
  label: string;
  icon?: Icon;
  /**
   * @minItems 1
   */
  sections: [Section, ...Section[]];
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Infolist".
 */
export interface Infolist {
  /**
   * Default 1.
   */
  columns?: 1 | 2 | 3;
  /**
   * @minItems 1
   */
  sections: [InfolistSection, ...InfolistSection[]];
  badge?: BadgeEntry1;
  /**
   * Values in a strip under the page title: text, number, money, badge, boolean or date entries. Their notes are in InfolistRecord._notes (schema/v1 1.23).
   *
   * @minItems 3
   * @maxItems 5
   */
  facts?: [Entry, Entry, Entry] | [Entry, Entry, Entry, Entry] | [Entry, Entry, Entry, Entry, Entry];
  /**
   * Entries without a value are left out, and sections with nothing left too. Omitted when false (schema/v1 1.23).
   */
  hide_empty?: true;
  /**
   * Two or more relations without compact become tabs of the view page, after a first tab with the record itself. Omitted when false (schema/v1 1.23).
   */
  relation_tabs?: true;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "InfolistSection".
 */
export interface InfolistSection {
  title?: string;
  description?: string;
  /**
   * Draw in the narrow side column.
   */
  aside?: boolean;
  /**
   * Default 1.
   */
  columns?: 1 | 2 | 3;
  /**
   * Name of a column or field of the record, as sent in rows and request bodies.
   */
  name?: string;
  /**
   * Text of the link at the end of the title row, drawn when InfolistRecord._sections has its url (schema/v1 1.23).
   */
  link?: string;
  /**
   * @minItems 1
   */
  entries: [Entry, ...Entry[]];
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TextEntry".
 */
export interface TextEntry {
  type: "text";
  name: FieldName;
  label: string;
  mono?: boolean;
  copyable?: boolean;
  /**
   * Take the whole row of a multi-column infolist section.
   */
  span?: "full";
  placeholder?: string;
  /**
   * When present and InfolistRecord._urls[name] holds a safe relative URL (starts with '/', second character not '/', no backslash/whitespace/control characters, max 2048 chars), the renderer draws a plain <a href> bypassing the SPA router (adding the download attribute for "download"). "external" (1.23): _urls holds a complete https:// address, or http:// when the server allows it, without user info; the renderer opens it in a new tab and marks it as leaving the panel.
   */
  link?: "page" | "download" | "external";
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "NumberEntry".
 */
export interface NumberEntry {
  type: "number";
  name: FieldName;
  label: string;
  decimals?: Decimals;
  /**
   * Unit after the number, such as món.
   */
  suffix?: string;
  /**
   * Take the whole row of a multi-column infolist section.
   */
  span?: "full";
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "MoneyEntry".
 */
export interface MoneyEntry {
  type: "money";
  name: FieldName;
  label: string;
  currency: Currency;
  /**
   * Digits after the decimal point.
   */
  decimals?: number;
  /**
   * Take the whole row of a multi-column infolist section.
   */
  span?: "full";
  /**
   * Show the money amount spelled out in words below the number (schema/v1 1.19); omitted when false.
   */
  in_words?: true;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "BadgeEntry".
 */
export interface BadgeEntry {
  type: "badge";
  name: FieldName;
  label: string;
  /**
   * @minItems 1
   */
  options: [BadgeOption, ...BadgeOption[]];
  /**
   * Take the whole row of a multi-column infolist section.
   */
  span?: "full";
  /**
   * Show the label as plain text instead of a colored badge (schema/v1 1.22); omitted when false.
   */
  plain?: true;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "BooleanEntry".
 */
export interface BooleanEntry {
  type: "boolean";
  name: FieldName;
  label: string;
  true_label?: string;
  false_label?: string;
  /**
   * Take the whole row of a multi-column infolist section.
   */
  span?: "full";
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "DateEntry".
 */
export interface DateEntry {
  type: "date";
  name: FieldName;
  label: string;
  format: "date" | "datetime";
  /**
   * Take the whole row of a multi-column infolist section.
   */
  span?: "full";
  /**
   * Show the Vietnamese lunar calendar date (UTC+7) beside the Gregorian date (schema/v1 1.19); omitted when false.
   */
  lunar?: true;
  /**
   * Show only this part of a datetime, in the panel time zone (schema/v1 1.23); the value stays whole. Only with format datetime.
   */
  part?: "date" | "time";
}
/**
 * Displays a read-only image or image grid on a record view page.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ImageEntry".
 */
export interface ImageEntry {
  type: "image";
  name: FieldName;
  label: string;
  multiple?: boolean;
  /**
   * Take the whole row of a multi-column infolist section.
   */
  span?: "full";
}
/**
 * Displays a read-only formatted JSON string in a monospace block; value in InfolistRecord is a formatted JSON string or null.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "JsonEntry".
 */
export interface JsonEntry {
  type: "json";
  name: FieldName;
  label: string;
  /**
   * Take the whole row of a multi-column infolist section.
   */
  span?: "full";
  placeholder?: string;
}
/**
 * A React component of the host application on a record view page. Always takes the whole row; its props come from InfolistRecord._props[name] (schema/v1 1.21).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "AppEntry".
 */
export interface AppEntry {
  type: "app";
  name: FieldName;
  /**
   * Optional heading above the component; absent = no heading.
   */
  label?: string;
  component: AppComponentName;
}
/**
 * Status beside the page title; its value is in InfolistRecord.data (schema/v1 1.23).
 */
export interface BadgeEntry1 {
  type: "badge";
  name: FieldName;
  label: string;
  /**
   * @minItems 1
   */
  options: [BadgeOption, ...BadgeOption[]];
  /**
   * Take the whole row of a multi-column infolist section.
   */
  span?: "full";
  /**
   * Show the label as plain text instead of a colored badge (schema/v1 1.22); omitted when false.
   */
  plain?: true;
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
 * Data: GET {path}/_widgets/{id}?range=<key> returns ChartWidgetData.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ChartWidget".
 */
export interface ChartWidget {
  type: "chart";
  id: Slug;
  title: string;
  subtitle?: string;
  /**
   * Default full.
   */
  span?: "full" | "main" | "side";
  variant: ChartVariant;
  format?: ChartValueFormat;
  currency?: Currency;
  y_axis?: boolean;
  highlight_last?: boolean;
  every?: number;
  /**
   * @maxItems 6
   */
  ranges?:
    | []
    | [ChartRangeOption]
    | [ChartRangeOption, ChartRangeOption]
    | [ChartRangeOption, ChartRangeOption, ChartRangeOption]
    | [ChartRangeOption, ChartRangeOption, ChartRangeOption, ChartRangeOption]
    | [ChartRangeOption, ChartRangeOption, ChartRangeOption, ChartRangeOption, ChartRangeOption]
    | [ChartRangeOption, ChartRangeOption, ChartRangeOption, ChartRangeOption, ChartRangeOption, ChartRangeOption];
  default_range?: Slug;
  /**
   * Enable the Chart | Table toggle in the widget header (schema/v1 1.19); omitted when false.
   */
  table_view?: true;
  /**
   * Enable the client-side CSV download button in the widget header (schema/v1 1.19); omitted when false.
   */
  csv_download?: true;
}
/**
 * One selectable time range option for a ChartWidget.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ChartRangeOption".
 */
export interface ChartRangeOption {
  key: Slug;
  label: string;
}
/**
 * Related-records manager rendered below an edit or view page.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RelationManager".
 */
export interface RelationManager {
  name: Slug;
  kind: RelationKind;
  title: string;
  resource: ResourceMeta;
  icon?: Icon;
  can: RelationCan;
  table: Table;
  form?: Form;
  compact?: RelationCompact;
  /**
   * With Infolist.relation_tabs, the first rows of the table in the overview of the view page too, with the count and a button that opens the tab (schema/v1 1.23).
   */
  preview?: number;
}
/**
 * Permissions for a relation manager. create applies only to has_many; attach and detach apply only to belongs_to_many.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RelationCan".
 */
export interface RelationCan {
  /**
   * Whether the user may create child records (meaningful only for has_many).
   */
  create: boolean;
  /**
   * Whether the user may attach existing records (meaningful only for belongs_to_many).
   */
  attach: boolean;
  /**
   * Whether the user may detach linked records (meaningful only for belongs_to_many).
   */
  detach: boolean;
}
/**
 * A React component of the host application as a section of its own on a view page: a tab with Infolist.relation_tabs, else a card with a heading below the record. Its props are in InfolistRecord._app_sections[name] (schema/v1 1.23).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "AppSection".
 */
export interface AppSection {
  name: Slug;
  title: string;
  component: AppComponentName;
  icon?: Icon;
  /**
   * Place, from 0, in the list of Page.relations and Page.app_sections together.
   */
  position: number;
}
/**
 * Global search bar configuration; present on Page only when the current user can search at least one resource.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "GlobalSearchConfig".
 */
export interface GlobalSearchConfig {
  placeholder?: string;
}
/**
 * One panel the current user may switch to in a multi-panel application.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "PanelLink".
 */
export interface PanelLink {
  id: Slug;
  name: string;
  path: string;
  current?: boolean;
}
/**
 * Notification center configuration; present on Page only when the panel enables database notifications.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "NotificationsConfig".
 */
export interface NotificationsConfig {
  unread_count: number;
  poll_seconds?: number;
}
/**
 * What the profile page offers this user (Page.profile when page.kind is profile).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ProfileCapabilities".
 */
export interface ProfileCapabilities {
  change_password: boolean;
  password_min_length: number;
  /**
   * Two-step sign-in (TOTP) can be turned on.
   */
  two_factor: boolean;
  /**
   * Two-step sign-in is on for this user.
   */
  two_factor_enabled: boolean;
  /**
   * Unused recovery codes, sent when two_factor_enabled is true.
   */
  recovery_codes_left?: number;
  /**
   * Signed-in sessions can be listed and ended.
   */
  sessions: boolean;
}
/**
 * A group of KPI, table, or chart widgets embedded inside a custom page.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CustomPageWidgetGroup".
 */
export interface CustomPageWidgetGroup {
  type: "widgets";
  id: Slug;
  title?: string;
  /**
   * @minItems 1
   */
  widgets: [Widget, ...Widget[]];
}
/**
 * A resource-backed table block embedded inside a custom page, inheriting the target resource's can_view_any and query(user).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CustomPageTableBlock".
 */
export interface CustomPageTableBlock {
  type: "table";
  id: Slug;
  title: string;
  description?: string;
  resource: Slug;
  table: Table;
}
/**
 * A standalone typed form block embedded inside a custom page, loaded and saved via GET/PUT {path}/_pages/{page}/_forms/{block}.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CustomPageFormBlock".
 */
export interface CustomPageFormBlock {
  type: "form";
  id: Slug;
  title: string;
  description?: string;
  form: Form;
  submit_label?: string;
  can_save: boolean;
}
/**
 * A React component of the host application embedded inside a custom page (schema/v1 1.21).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CustomPageAppBlock".
 */
export interface CustomPageAppBlock {
  type: "app";
  id: Slug;
  component: AppComponentName;
  props: AppProps;
}
/**
 * JSON props built by the server for the current user; never carries data the user may not see (schema/v1 1.21).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "AppProps".
 */
export interface AppProps {
  [k: string]: unknown;
}
/**
 * Page-level period picker configuration emitted on a dashboard Page.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "DashboardPeriodSpec".
 */
export interface DashboardPeriodSpec {
  /**
   * @minItems 1
   * @maxItems 6
   */
  presets:
    | [PeriodPreset]
    | [PeriodPreset, PeriodPreset]
    | [PeriodPreset, PeriodPreset, PeriodPreset]
    | [PeriodPreset, PeriodPreset, PeriodPreset, PeriodPreset]
    | [PeriodPreset, PeriodPreset, PeriodPreset, PeriodPreset, PeriodPreset]
    | [PeriodPreset, PeriodPreset, PeriodPreset, PeriodPreset, PeriodPreset, PeriodPreset];
  default_period: PeriodPresetKind;
  allow_custom?: true;
  allow_compare?: true;
  default_compare?: true;
  max_days?: number;
}
/**
 * One selectable period preset on the dashboard header.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "PeriodPreset".
 */
export interface PeriodPreset {
  value: PeriodPresetKind;
  label: string;
}
/**
 * Fixed business KPI strip and optional collapsed detail charts declared on Page.list_kpis (schema/v1 1.20).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ListKpisSpec".
 */
export interface ListKpisSpec {
  /**
   * @minItems 1
   * @maxItems 6
   */
  items:
    | [ListKpiSpec]
    | [ListKpiSpec, ListKpiSpec]
    | [ListKpiSpec, ListKpiSpec, ListKpiSpec]
    | [ListKpiSpec, ListKpiSpec, ListKpiSpec, ListKpiSpec]
    | [ListKpiSpec, ListKpiSpec, ListKpiSpec, ListKpiSpec, ListKpiSpec]
    | [ListKpiSpec, ListKpiSpec, ListKpiSpec, ListKpiSpec, ListKpiSpec, ListKpiSpec];
  /**
   * Detail ChartWidgets rendered inside a closed-by-default Collapsible; not fetched until expanded.
   *
   * @minItems 1
   * @maxItems 2
   */
  charts?: [ChartWidget] | [ChartWidget, ChartWidget];
  charts_label?: string;
}
/**
 * Static definition of one KPI tile in Page.list_kpis, allowing the renderer to reserve exact tile slots without CLS while GET {path}/_list-kpis/{resource} loads (schema/v1 1.20).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ListKpiSpec".
 */
export interface ListKpiSpec {
  id: Slug;
  label: string;
  format: "number" | "money" | "percent";
  currency?: Currency;
  decimals?: Decimals;
  icon?: Icon;
  color?: Color;
  /**
   * Resource slug used in URLs.
   */
  filter_tab?: string;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "FilterRule".
 */
export interface FilterRule {
  field: FieldName;
  op: FilterRuleOp;
  value?: Scalar;
  value_to?: Scalar;
}
/**
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "FilterQuery".
 */
export interface FilterQuery {
  match: "all" | "any";
  /**
   * @minItems 1
   * @maxItems 10
   */
  rules:
    | [FilterRule]
    | [FilterRule, FilterRule]
    | [FilterRule, FilterRule, FilterRule]
    | [FilterRule, FilterRule, FilterRule, FilterRule]
    | [FilterRule, FilterRule, FilterRule, FilterRule, FilterRule]
    | [FilterRule, FilterRule, FilterRule, FilterRule, FilterRule, FilterRule]
    | [FilterRule, FilterRule, FilterRule, FilterRule, FilterRule, FilterRule, FilterRule]
    | [FilterRule, FilterRule, FilterRule, FilterRule, FilterRule, FilterRule, FilterRule, FilterRule]
    | [FilterRule, FilterRule, FilterRule, FilterRule, FilterRule, FilterRule, FilterRule, FilterRule, FilterRule]
    | [
        FilterRule,
        FilterRule,
        FilterRule,
        FilterRule,
        FilterRule,
        FilterRule,
        FilterRule,
        FilterRule,
        FilterRule,
        FilterRule
      ];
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
  /**
   * Formatted value from the previous comparison period when comparison is active.
   */
  previous_value?: string;
  /**
   * Optional trend points drawn as a compact sparkline inside the KPI tile (schema/v1 1.19).
   *
   * @minItems 2
   * @maxItems 60
   */
  sparkline?: [number, number, ...number[]];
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
 * One record of a list: _key, _can, optional media URLs for image columns, optional _urls links for text columns, optional _action_urls for row link actions, and the declared columns only.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Row".
 */
export interface Row {
  _key: Key;
  _can: RowCan;
  /**
   * Same-origin thumbnail URLs for ImageColumn cells (column name -> relative URL).
   */
  media?: {
    [k: string]: string;
  };
  /**
   * Same-origin relative URLs for TextColumn cells with link (column name -> safe relative URL starting with '/', second character not '/', no backslash/whitespace/control characters, max 2048 chars), or, for link "external" (1.23), complete https:// or http:// addresses without user info.
   */
  _urls?: {
    [k: string]: string;
  };
  /**
   * URLs of row link actions the current user may follow (action slug -> safe relative URL starting with '/', second character not '/', no backslash/whitespace/control characters, max 2048 chars; or, for an action that opens another site, an absolute https URL without user info (1.23)); a link action absent here is hidden on that row.
   */
  _action_urls?: {
    [k: string]: string;
  };
  /**
   * Second lines computed for the record, for the columns with note (column name -> note) (schema/v1 1.23).
   */
  _notes?: {
    [k: string]: CellNote;
  };
  _tile?: RowTile;
  /**
   * The record's name, when its first cell does not say it: a date, a related record, or a title the resource declares (schema/v1 1.23).
   */
  _title?: string;
  /**
   * Opaque record version token emitted when optimistic concurrency checking is enabled and the row can be modified (schema/v1 1.19).
   */
  _version?: string;
  [k: string]:
    | Scalar
    | Key
    | RowCan
    | {
        [k: string]: string;
      }
    | {
        [k: string]: CellNote;
      }
    | RowTile
    | undefined;
}
/**
 * Short text under a cell, computed for the record (schema/v1 1.23).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CellNote".
 */
export interface CellNote {
  text: string;
  color?: Color;
}
/**
 * Icon tile before the first cell of a row (schema/v1 1.23).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RowTile".
 */
export interface RowTile {
  icon: Icon;
  hue: Hue;
}
/**
 * One named numeric series of a ChartWidget.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ChartSeriesData".
 */
export interface ChartSeriesData {
  name: string;
  color?: Color;
  /**
   * @maxItems 366
   */
  values: number[];
}
/**
 * Response of GET {path}/_widgets/{id}?range=<key> for a ChartWidget.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ChartWidgetData".
 */
export interface ChartWidgetData {
  /**
   * @maxItems 366
   */
  labels: string[];
  /**
   * @maxItems 8
   */
  series:
    | []
    | [ChartSeriesData]
    | [ChartSeriesData, ChartSeriesData]
    | [ChartSeriesData, ChartSeriesData, ChartSeriesData]
    | [ChartSeriesData, ChartSeriesData, ChartSeriesData, ChartSeriesData]
    | [ChartSeriesData, ChartSeriesData, ChartSeriesData, ChartSeriesData, ChartSeriesData]
    | [ChartSeriesData, ChartSeriesData, ChartSeriesData, ChartSeriesData, ChartSeriesData, ChartSeriesData]
    | [
        ChartSeriesData,
        ChartSeriesData,
        ChartSeriesData,
        ChartSeriesData,
        ChartSeriesData,
        ChartSeriesData,
        ChartSeriesData
      ]
    | [
        ChartSeriesData,
        ChartSeriesData,
        ChartSeriesData,
        ChartSeriesData,
        ChartSeriesData,
        ChartSeriesData,
        ChartSeriesData,
        ChartSeriesData
      ];
  summary?: string;
  delta?: string;
  delta_tone?: Color;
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
  /**
   * Server-computed aggregates across all filtered records (before pagination) for declared summary columns; omitted when no column declares summaries or total is 0.
   */
  summaries?: {
    [k: string]: ColumnSummaryValue;
  };
}
/**
 * Computed aggregate values across all filtered records for one numeric or money column.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ColumnSummaryValue".
 */
export interface ColumnSummaryValue {
  sum?: number;
  avg?: number;
  min?: number;
  max?: number;
}
/**
 * Metadata and same-origin URL of a stored or staged file; also the 200 response of POST {path}/_uploads/{resource}/{field}.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "FileItem".
 */
export interface FileItem {
  value: string;
  url: string;
  name?: string;
  mime?: string;
  size?: number;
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
    [k: string]: FieldValue;
  };
  /**
   * Label of the current value of select fields without static options.
   */
  labels?: {
    [k: string]: string;
  };
  /**
   * Labels of current values of multi_select fields without static options (field -> { value: label }).
   */
  multi_labels?: {
    [k: string]: {
      [k: string]: string;
    };
  };
  /**
   * Same-origin preview metadata for file_upload fields (field -> FileItem[]).
   */
  files?: {
    [k: string]: FileItem[];
  };
  can: RowCan;
  /**
   * Opaque record version token emitted when optimistic concurrency checking is enabled on the resource (schema/v1 1.19).
   */
  version?: string;
}
/**
 * What a section of an infolist shows besides its entries, computed for the record (schema/v1 1.23).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SectionHead".
 */
export interface SectionHead {
  lead?: SectionLead;
  /**
   * Address of InfolistSection.link: a safe relative URL.
   */
  url?: string;
}
/**
 * The record a section is about, drawn with its initials (schema/v1 1.23).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SectionLead".
 */
export interface SectionLead {
  name: string;
  sub?: string;
}
/**
 * Response of GET {path}/_infolist/{resource}/{key}.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "InfolistRecord".
 */
export interface InfolistRecord {
  key: Key;
  /**
   * Values of the declared infolist entries. An entry read from another record has no key when that record does not exist or the user may not view it; a fact without a key is not drawn (schema/v1 1.23).
   */
  data: {
    [k: string]: Scalar;
  };
  /**
   * Same-origin relative URLs for TextEntry entries with link (entry name -> safe relative URL starting with '/', second character not '/', no backslash/whitespace/control characters, max 2048 chars), or, for link "external" (1.23), complete https:// or http:// addresses without user info.
   */
  _urls?: {
    [k: string]: string;
  };
  can: RowCan;
  /**
   * Opaque record version token emitted when optimistic concurrency checking is enabled on the resource (schema/v1 1.19).
   */
  version?: string;
  /**
   * Record display title resolved via Resource::RECORD_TITLE when quick_view is enabled (schema/v1 1.20).
   */
  title?: string;
  /**
   * Authorized record-level header actions (with per-record link URLs resolved) when quick_view is enabled (schema/v1 1.20); omitted when quick_view is off or no actions are permitted.
   */
  actions?: CustomAction[];
  /**
   * Props of AppEntry entries (entry name -> JSON built by the server for this record and user); omitted when the infolist has no app entry (schema/v1 1.21).
   */
  _props?: {
    [k: string]: AppProps;
  };
  /**
   * Props of Page.app_sections (section name -> JSON built by the server for this record and user). A section without props here is not drawn; omitted when there is none (schema/v1 1.23).
   */
  _app_sections?: {
    [k: string]: AppProps;
  };
  _tile?: RowTile;
  /**
   * Line under the page title, computed for the record (schema/v1 1.23).
   */
  _subtitle?: string;
  /**
   * Colored notes computed for the record, for entries in Infolist.facts (entry name -> note) (schema/v1 1.23).
   */
  _notes?: {
    [k: string]: CellNote;
  };
  /**
   * Colors of entry values, computed for the record (entry name -> color) (schema/v1 1.23).
   */
  _colors?: {
    [k: string]: Color;
  };
  /**
   * What sections with a name show besides their entries (section name -> head). A section about another record is absent when that record does not exist or the user may not view it, and so are its entries in data (schema/v1 1.23).
   */
  _sections?: {
    [k: string]: SectionHead;
  };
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
 * Response of GET {path}/_options/{resource}/{field} (at most 50 choices) and POST {path}/_options/{resource}/{field_path} (at most 200 choices).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "Options".
 */
export interface Options {
  /**
   * @maxItems 200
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
   * Page id inside the panel to open next.
   */
  redirect?: string;
  /**
   * Unsaved field values for the record edit form. Emitted only by single-record resource actions (server drops unknown form keys and strips fill_form on non-record actions). The renderer applies it only when triggered from that record's edit page header, marks the form dirty without auto-saving, and offers a one-step undo.
   */
  fill_form?: {
    [k: string]: FieldValue;
  };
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
  /**
   * Role label shown in the account menu, such as "Chủ cửa hàng".
   */
  roles?: string;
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
 * Body of HTTP 409 Conflict when an optimistic concurrency check fails (schema/v1 1.19).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RecordConflictError".
 */
export interface RecordConflictError {
  message: string;
  current_version: RecordVersion;
  current_data?: {
    [k: string]: FieldValue;
  };
  current_labels?: {
    [k: string]: string;
  };
  current_multi_labels?: {
    [k: string]: {
      [k: string]: string;
    };
  };
  /**
   * @maxItems 128
   */
  changed_fields?: FieldName[];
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
 * Body of POST {path}/_forgot-password. The answer is the same 200 ActionResult whether or not an account has this email.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ForgotPasswordRequest".
 */
export interface ForgotPasswordRequest {
  email: string;
}
/**
 * Body of POST {path}/_reset-password: the email and token of the reset link, and the new password twice.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ResetPasswordRequest".
 */
export interface ResetPasswordRequest {
  email: string;
  token: string;
  password: string;
  password_confirmation: string;
}
/**
 * Body of POST {path}/_action/{resource}/bulk_delete, bulk_restore, or bulk_force_delete.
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
 * Body of POST {path}/_records/{resource}/_reorder and POST {path}/_relations/{resource}/{key}/{relation}/_reorder: record keys in the new order.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ReorderRequest".
 */
export interface ReorderRequest {
  /**
   * @minItems 1
   * @maxItems 200
   */
  keys: [Key, ...Key[]];
}
/**
 * Body of POST {path}/_action/{resource}/{action} for custom and bulk actions.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ActionRequest".
 */
export interface ActionRequest {
  /**
   * Record key, always a string (integer, UUID and ULID keys alike).
   */
  key?: string;
  /**
   * @minItems 1
   * @maxItems 100
   */
  ids?: [Key, ...Key[]];
  reason?: string;
  data?: RecordInput;
  /**
   * Opaque HMAC-signed record version token used for optimistic concurrency checks (schema/v1 1.19).
   */
  expected_version?: string;
}
/**
 * Body of POST and PATCH on _records: form field values.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RecordInput".
 */
export interface RecordInput {
  [k: string]: FieldValue;
}
/**
 * Body of POST {path}/_options/{resource}/{field_path} for server-computed select options. record is the key of the record being edited or acted on; action is the custom action name when inside an action dialog; form holds the current form or dialog values; item and item_index hold the enclosing repeater item and its 0-based path (at most 2 levels); q is the optional search text.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "OptionsRequest".
 */
export interface OptionsRequest {
  record?: Key;
  action?: string;
  form: {
    [k: string]: unknown;
  };
  item?: {
    [k: string]: unknown;
  };
  /**
   * @minItems 1
   * @maxItems 2
   */
  item_index?: [number] | [number, number];
  q?: string;
}
/**
 * Body of PATCH {path}/_records/{resource}/{key}/_cell.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CellUpdateRequest".
 */
export interface CellUpdateRequest {
  column: FieldName;
  value: Scalar;
  /**
   * Opaque HMAC-signed record version token used for optimistic concurrency checks (schema/v1 1.19).
   */
  expected_version?: string;
}
/**
 * Body of POST {path}/_relations/{resource}/{key}/{relation}/_attach.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "AttachRequest".
 */
export interface AttachRequest {
  id: Key;
}
/**
 * Body of POST {path}/_relations/{resource}/{key}/{relation}/_detach.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "DetachRequest".
 */
export interface DetachRequest {
  /**
   * @minItems 1
   * @maxItems 100
   */
  ids: [Key, ...Key[]];
}
/**
 * Body of 200 on POST {path}/_import/{resource} when every row succeeded.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CsvImportResult".
 */
export interface CsvImportResult {
  imported: number;
  notification: Notification;
}
/**
 * Validation errors for one row of an imported CSV file (line 1 is the header).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CsvImportRowError".
 */
export interface CsvImportRowError {
  line: number;
  errors: {
    /**
     * @minItems 1
     */
    [k: string]: [string, ...string[]];
  };
}
/**
 * Body of 422 on POST {path}/_import/{resource} when one or more rows failed validation; nothing is written.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CsvImportFailed".
 */
export interface CsvImportFailed {
  message: string;
  /**
   * @minItems 1
   * @maxItems 50
   */
  row_errors: [CsvImportRowError, ...CsvImportRowError[]];
  total_errors: number;
}
/**
 * One record returned by GET {path}/_search.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "GlobalSearchHit".
 */
export interface GlobalSearchHit {
  resource: Slug;
  resource_label: string;
  icon?: Icon;
  key: Key;
  title: string;
  subtitle?: string;
  href: string;
}
/**
 * Response of GET {path}/_search?q=.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "GlobalSearchResponse".
 */
export interface GlobalSearchResponse {
  /**
   * @maxItems 20
   */
  hits:
    | []
    | [GlobalSearchHit]
    | [GlobalSearchHit, GlobalSearchHit]
    | [GlobalSearchHit, GlobalSearchHit, GlobalSearchHit]
    | [GlobalSearchHit, GlobalSearchHit, GlobalSearchHit, GlobalSearchHit]
    | [GlobalSearchHit, GlobalSearchHit, GlobalSearchHit, GlobalSearchHit, GlobalSearchHit]
    | [GlobalSearchHit, GlobalSearchHit, GlobalSearchHit, GlobalSearchHit, GlobalSearchHit, GlobalSearchHit]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ]
    | [
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit,
        GlobalSearchHit
      ];
}
/**
 * One persistent notification item in a user's panel inbox.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "PanelNotificationItem".
 */
export interface PanelNotificationItem {
  id: string;
  status: "success" | "warning" | "danger" | "info";
  title: string;
  body?: string;
  href?: string;
  read: boolean;
  created_at: string;
}
/**
 * Response of GET {path}/_notifications.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "NotificationsListResponse".
 */
export interface NotificationsListResponse {
  unread_count: number;
  /**
   * @maxItems 50
   */
  items: PanelNotificationItem[];
}
/**
 * Response of POST {path}/_notifications/{id}/read and POST {path}/_notifications/read-all.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "NotificationsUnreadCount".
 */
export interface NotificationsUnreadCount {
  unread_count: number;
}
/**
 * One signed-in session of the user. id is a digest of the session id, never the session id itself.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SessionItem".
 */
export interface SessionItem {
  id: string;
  /**
   * Browser and system, such as "Chrome trên macOS".
   */
  device: string;
  ip?: string;
  last_active_at: string;
  /**
   * The session of this request.
   */
  current: boolean;
}
/**
 * Response of GET {path}/_profile/sessions, most recent first.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SessionsResponse".
 */
export interface SessionsResponse {
  /**
   * @maxItems 100
   */
  sessions: SessionItem[];
}
/**
 * 200 of POST {path}/_login when the password is right and the account has two-step sign-in: the code goes to POST {path}/_login/2fa.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "LoginChallengeResponse".
 */
export interface LoginChallengeResponse {
  two_factor_required: true;
}
/**
 * Body of POST {path}/_login/2fa: the 6-digit code of the authenticator app, or one recovery code.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TwoFactorLoginRequest".
 */
export interface TwoFactorLoginRequest {
  code: string;
}
/**
 * Body of POST {path}/_profile/password.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "PasswordChangeRequest".
 */
export interface PasswordChangeRequest {
  current_password: string;
  password: string;
  password_confirmation: string;
}
/**
 * Body of the profile requests that ask for the current password again.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "CurrentPasswordRequest".
 */
export interface CurrentPasswordRequest {
  current_password: string;
}
/**
 * 200 of POST {path}/_profile/2fa/setup: a new secret, not yet on until confirmed.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TwoFactorSetupResponse".
 */
export interface TwoFactorSetupResponse {
  qr_svg_data_url: string;
  /**
   * Base32 secret for typing into the app by hand, in groups of four.
   */
  secret: string;
}
/**
 * Body of POST {path}/_profile/2fa/confirm.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TwoFactorConfirmRequest".
 */
export interface TwoFactorConfirmRequest {
  code: string;
}
/**
 * Recovery codes, shown once: each one signs in once in place of a 6-digit code.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "RecoveryCodesResponse".
 */
export interface RecoveryCodesResponse {
  /**
   * @minItems 8
   * @maxItems 8
   */
  recovery_codes: [string, string, string, string, string, string, string, string];
}
/**
 * One selectable working-context item returned by an application's context_picker endpoint.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ContextOption".
 */
export interface ContextOption {
  value: string;
  label: string;
  note?: string;
}
export interface ContextChoices {
  value: string | null;
  all_label?: string;
  /**
   * @maxItems 500
   */
  options: ContextOption[];
}
/**
 * A user's saved column order, hidden columns, and row density for one customizable table.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TablePreferencePayload".
 */
export interface TablePreferencePayload {
  /**
   * @maxItems 64
   */
  column_order: FieldName[];
  /**
   * @maxItems 64
   */
  hidden_columns: FieldName[];
  density: TableDensity;
}
/**
 * Captured list state stored in a personal or team-shared shortcut.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SavedViewState".
 */
export interface SavedViewState {
  tab?: Slug;
  q?: string;
  filters?: {
    [k: string]: string;
  };
  rules?: FilterQuery;
  sort?: FieldName;
  dir?: SortDirection;
  /**
   * @maxItems 64
   */
  column_order?: FieldName[];
  /**
   * @maxItems 64
   */
  hidden_columns?: FieldName[];
}
/**
 * One personal or team-shared shortcut returned by /_views/{resource}.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SavedViewItem".
 */
export interface SavedViewItem {
  id: Key;
  name: string;
  is_shared: boolean;
  can_manage: boolean;
  state: SavedViewState;
}
/**
 * Response of GET {path}/_views/{resource}.
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "SavedViewsListResponse".
 */
export interface SavedViewsListResponse {
  items: SavedViewItem[];
}
/**
 * Response of GET {path}/_tab-counts/{resource}: live scoped record counts keyed by tab slug for tabs with badge: true; and of GET {path}/_relation-counts/{resource}/{key}: rows of each relation keyed by its name (schema/v1 1.23).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "TabCountsResponse".
 */
export interface TabCountsResponse {
  counts: {
    [k: string]: number;
  };
}
/**
 * 200 JSON body of GET {path}/_list-kpis/{resource} (schema/v1 1.20).
 *
 * This interface was referenced by `TinoleafSchemaV1`'s JSON-Schema
 * via the `definition` "ListKpisData".
 */
export interface ListKpisData {
  /**
   * @minItems 1
   * @maxItems 6
   */
  items:
    | [ListKpiItemData]
    | [ListKpiItemData, ListKpiItemData]
    | [ListKpiItemData, ListKpiItemData, ListKpiItemData]
    | [ListKpiItemData, ListKpiItemData, ListKpiItemData, ListKpiItemData]
    | [ListKpiItemData, ListKpiItemData, ListKpiItemData, ListKpiItemData, ListKpiItemData]
    | [ListKpiItemData, ListKpiItemData, ListKpiItemData, ListKpiItemData, ListKpiItemData, ListKpiItemData];
}
