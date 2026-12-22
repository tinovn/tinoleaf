// Typed declaration contract for every Tinoleaf browser-only demo industry (`demo/src/industries/<slug>/`).
// An industry declares only schema metadata, pure seed generators, and live aggregate calculators; it never renders
// React components or handles HTTP routes directly.
import type {
  ActionResult,
  Can,
  ChartWidget,
  ChartWidgetData,
  Choice,
  ContextOption,
  Corners,
  CustomAction,
  CustomPageBlock,
  DashboardPeriodSpec,
  DemoLogin,
  FieldName,
  FieldValue,
  Form,
  Icon,
  Infolist,
  ListKpiItemData,
  ListKpisSpec,
  Locale,
  Me,
  OptionsRequest,
  Palette,
  PanelArea,
  PanelFont,
  PanelNotificationItem,
  RelationManager,
  Row,
  RowCan,
  SavedViewItem,
  Scalar,
  Slug,
  Sort,
  StatsData,
  StatsWidget,
  Table,
  TableWidget,
} from "@renderer/schema";

/** One mutable record stored in the browser's in-memory database for a resource. */
export interface DemoStoredRecord {
  _key: string;
  _trashed?: boolean;
  _order?: number;
  [field: string]: FieldValue | undefined;
}

/** Read-only query view passed to dynamic badges, widgets, KPIs, validators, and tab predicates. */
export interface DemoDatabaseView {
  readonly anchorDate: string;
  readonly contextValue: string | null;
  /** Lists records of `resource`, applying active working-context scoping and soft-delete visibility by default. */
  records(
    resource: Slug,
    options?: { includeTrashed?: boolean; onlyTrashed?: boolean; ignoreContext?: boolean },
  ): readonly DemoStoredRecord[];
  /** Finds a single record by key within scope. */
  find(resource: Slug, key: string, options?: { includeTrashed?: boolean }): DemoStoredRecord | undefined;
  /** Resolves the display title of a related record (`null` when missing or soft-deleted). */
  relatedTitle(resource: Slug, key: unknown, titleField?: FieldName): string | null;
}

/** Resolved inclusive date window `[from, to]` (`YYYY-MM-DD` in `Asia/Ho_Chi_Minh`) for dashboard period queries. */
export interface DemoPeriodWindow {
  readonly kind: string;
  readonly from: string;
  readonly to: string;
  readonly days: number;
}

export interface DemoWidgetComputeContext {
  readonly db: DemoDatabaseView;
  readonly period: DemoPeriodWindow;
  readonly previousPeriod: DemoPeriodWindow;
  readonly compare: boolean;
  readonly anchorDate: string;
}

export interface DemoChartComputeContext extends DemoWidgetComputeContext {
  readonly range: string | undefined;
}

export type DemoWidgetSpec =
  | {
      readonly type: "stats";
      readonly schema: StatsWidget;
      readonly compute: (ctx: DemoWidgetComputeContext) => StatsData;
    }
  | {
      readonly type: "chart";
      readonly schema: ChartWidget;
      readonly compute: (ctx: DemoChartComputeContext) => ChartWidgetData;
    }
  | {
      readonly type: "table";
      readonly schema: TableWidget;
      /** Optional custom row projection; when omitted, projects top rows from `schema.resource`. */
      readonly compute?: (ctx: DemoWidgetComputeContext) => Row[];
      readonly filter?: (record: DemoStoredRecord, db: DemoDatabaseView) => boolean;
      readonly sort?: Sort;
      readonly limit?: number;
    };

export interface DemoBelongsToSpec {
  /** Target resource slug. */
  readonly resource: Slug;
  /** Underlying foreign-key field on this record (required for dotted columns like `"patient.name"`, defaults to field name otherwise). */
  readonly foreignKey?: FieldName;
  /** Display field on the target resource (defaults to target resource's `titleField`). */
  readonly titleField?: FieldName;
}

export interface DemoBelongsToManySpec {
  readonly resource: Slug;
  readonly titleField?: FieldName;
}

export interface DemoRelationSpec {
  readonly schema: RelationManager;
  /** Foreign-key field on the child resource (`has_many`). */
  readonly foreignKey?: FieldName;
  /** Array field of child keys stored on the parent record (`belongs_to_many`). */
  readonly fieldOnParent?: FieldName;
  /** When true, hide this relation manager on the edit page and show it only on the view page. */
  readonly hiddenOnEdit?: boolean;
}

export type DemoValidationErrors = Record<string, [string, ...string[]]>;

export interface DemoActionContext {
  readonly db: DemoDatabaseView;
  /** Target record for single-record row/header actions. */
  readonly record?: DemoStoredRecord;
  /** Target records for bulk actions. */
  readonly records?: readonly DemoStoredRecord[];
  /** Submitted action dialog form values. */
  readonly data: Record<string, FieldValue>;
  /** Trimmed confirmation reason when `confirm.kind === "reason"`. */
  readonly reason?: string;
  /** Mutates an existing record in memory and bumps its optimistic concurrency version. */
  updateRecord(resource: Slug, key: string, patch: Record<string, FieldValue>): DemoStoredRecord | undefined;
  /** Appends a new record in memory with the next sequential key. */
  createRecord(resource: Slug, values: Record<string, FieldValue>): DemoStoredRecord;
}

export type DemoActionHandlerResult = ActionResult | { readonly errors: DemoValidationErrors };

export type DemoActionHandler = (ctx: DemoActionContext) => DemoActionHandlerResult;

export interface DemoResourceSpec {
  readonly slug: Slug;
  /** Plural resource label, e.g. `"Lịch hẹn"`. */
  readonly label: string;
  /** Singular resource label, e.g. `"lịch hẹn"`. */
  readonly singularLabel: string;
  readonly icon?: Icon;
  /** Primary display field used for edit/view headings, relationship options, and global search titles. */
  readonly titleField: FieldName;
  /** Optional secondary field shown as subtitle in global search hits (and appended as `code · subtitle` on view/edit headings). */
  readonly subtitleField?: FieldName;
  /** Optional custom formatter for view, edit, and quick-view headings (e.g. `"LH-2001 · Hồ Hoàng Nam"`). */
  readonly recordTitle?: (record: DemoStoredRecord, db: DemoDatabaseView) => string;
  /** Include in panel-wide global search (`⌘K`); defaults to `true` when searchable columns exist. */
  readonly globalSearch?: boolean;
  /** Emit `RecordVersion` (`version` / `_version`) and enforce `409 RecordConflictError` on stale writes. */
  readonly conflictCheck?: boolean;
  /** Emit `Form.create_another: true` on the create page (schema 1.20). */
  readonly createAnother?: boolean;
  readonly can?: Partial<Can> & {
    readonly view?: boolean;
    readonly restore?: boolean;
    readonly forceDelete?: boolean;
  };
  /** Optional per-record permission override (e.g. locking completed/cancelled records or gating custom row actions). */
  readonly canRecord?: (record: DemoStoredRecord, db: DemoDatabaseView) => Partial<RowCan>;
  readonly table: Table;
  /** Predicates for declared `table.tabs` (`is_all` tabs need no entry). */
  readonly tabFilter?: Readonly<Record<Slug, (record: DemoStoredRecord, db: DemoDatabaseView) => boolean>>;
  /** Maps dotted table/infolist keys (`"patient.name"`) and form/filter foreign keys (`"patient_id"`) to target resources. */
  readonly belongsTo?: Readonly<Record<FieldName, DemoBelongsToSpec>>;
  /** Maps `multi_select` fields backed by another resource. */
  readonly belongsToMany?: Readonly<Record<FieldName, DemoBelongsToManySpec>>;
  /** Callbacks for `options_from_server: true` fields (supports dotted repeater paths like `"items.service_id"`). */
  readonly dependentOptions?: Readonly<Record<string, (req: OptionsRequest, db: DemoDatabaseView) => Choice[]>>;
  readonly form?: Form;
  readonly infolist?: Infolist;
  /** Optional compact infolist used for the list-page `quick_view` drawer (defaults to `infolist`). */
  readonly quickViewInfolist?: Infolist;
  /** Optional predicate hiding inapplicable infolist entries on a record's view page (e.g. hide `cancel_reason` unless cancelled). */
  readonly infolistEntryVisible?: (entryName: FieldName, record: DemoStoredRecord, db: DemoDatabaseView) => boolean;
  /** Record-level custom actions shown on view, edit, and quick-view headers. */
  readonly headerActions?: readonly CustomAction[];
  /** Optional scoped custom actions shown inside the `quick_view` drawer (defaults to `headerActions`). */
  readonly quickViewActions?: readonly CustomAction[];
  /** Schema 1.20 fixed KPI strip above the list table (`GET {path}/_list-kpis/{resource}`). */
  readonly listKpis?: {
    readonly spec: ListKpisSpec;
    readonly compute: (db: DemoDatabaseView) => ListKpiItemData[];
    /** Optional detail charts for `list_kpis.charts` served via `GET {path}/_widgets/{id}`. */
    readonly charts?: readonly Extract<DemoWidgetSpec, { readonly type: "chart" }>[];
  };
  readonly relations?: readonly DemoRelationSpec[];
  readonly actions?: Readonly<Record<Slug, DemoActionHandler>>;
  /** Domain-specific validation run after schema field rules pass. */
  readonly validate?: (
    input: Record<string, FieldValue>,
    ctx: { readonly mode: "create" | "update"; readonly current?: DemoStoredRecord; readonly db: DemoDatabaseView },
  ) => DemoValidationErrors | undefined;
  /** Normalizes or computes derived fields (such as invoice totals from repeater items) right before storing. */
  readonly beforeSave?: (
    data: Record<string, FieldValue>,
    ctx: { readonly mode: "create" | "update"; readonly current?: DemoStoredRecord; readonly db: DemoDatabaseView },
  ) => Record<string, FieldValue>;
  /** Builds `Row.media` thumbnail URLs (`^/`) for `ImageColumn` cells. */
  readonly rowMedia?: (record: DemoStoredRecord) => Record<string, string> | undefined;
  /** Builds `Row._urls` and `InfolistRecord._urls` for `link: "page" | "download"` columns and entries. */
  readonly rowUrls?: (record: DemoStoredRecord, basePath: string) => Record<string, string> | undefined;
  /** Builds `Row._action_urls` for row actions with `link: true`. */
  readonly rowActionUrls?: (record: DemoStoredRecord, basePath: string) => Record<string, string> | undefined;
  /** Masks sensitive text columns on `_rows` and default CSV export while keeping full values on `_infolist` / `_records`. */
  readonly maskColumn?: Readonly<Record<FieldName, (value: Scalar) => Scalar>>;
}

export interface DemoCustomPageSpec {
  readonly slug: Slug;
  readonly title: string;
  readonly description?: string;
  readonly icon?: Icon;
  readonly actions?: readonly CustomAction[];
  readonly actionHandlers?: Readonly<Record<Slug, DemoActionHandler>>;
  readonly blocks: readonly CustomPageBlock[];
  /** Widget calculators for `type: "widgets"` blocks declared on this custom page. */
  readonly widgets?: readonly DemoWidgetSpec[];
  /** Row predicates keyed by `CustomPageTableBlock.id`. */
  readonly tableFilters?: Readonly<Record<Slug, (record: DemoStoredRecord, db: DemoDatabaseView) => boolean>>;
  /** Dependent option resolvers keyed by `blockId` -> `fieldPath`. */
  readonly formDependentOptions?: Readonly<
    Record<Slug, Readonly<Record<string, (req: OptionsRequest, db: DemoDatabaseView) => Choice[]>>>
  >;
  /** Save handlers keyed by `CustomPageFormBlock.id`. */
  readonly onFormSave?: Readonly<
    Record<Slug, (data: Record<string, FieldValue>, db: DemoDatabaseView) => DemoActionHandlerResult>
  >;
}

export interface DemoClusterSpec {
  readonly slug: Slug;
  readonly label: string;
  readonly icon?: Icon;
  readonly sections: readonly {
    readonly label?: string;
    readonly pages: readonly Slug[];
  }[];
}

export interface DemoNavItemSpec {
  /** `""` for dashboard, resource slug, custom page slug, or cluster slug. */
  readonly page: string;
  readonly label: string;
  readonly icon?: Icon;
  readonly badge?: (db: DemoDatabaseView) => number | undefined;
}

export interface DemoNavGroupSpec {
  readonly label?: string;
  readonly items: readonly DemoNavItemSpec[];
}

export interface DemoContextPickerSpec {
  readonly label: string;
  readonly allLabel?: string;
  readonly initialValue: string | null;
  readonly options: readonly ContextOption[];
  /** Optional row-scoping filter when a non-null working context is active. */
  readonly filterRecord?: (resource: Slug, record: DemoStoredRecord, contextValue: string) => boolean;
}

export interface DemoSeedContext {
  /** Anchor calendar date `YYYY-MM-DD` in `Asia/Ho_Chi_Minh`. */
  readonly anchorDate: string;
}

export interface DemoSeedData {
  readonly records: Record<Slug, DemoStoredRecord[]>;
  readonly notifications?: PanelNotificationItem[];
  /** Initial values for `CustomPageFormBlock` keyed by `${pageSlug}/${blockId}`. */
  readonly customForms?: Record<string, Record<string, FieldValue>>;
  /** Initial preset saved views keyed by resource slug. */
  readonly savedViews?: Record<Slug, SavedViewItem[]>;
}

export interface DemoIndustryDefinition {
  readonly id: Slug;
  readonly name: string;
  /** Short sidebar brand name (<= 12 chars, e.g. `"Phòng khám"`) so the sidebar header never truncates. */
  readonly shortName?: string;
  readonly description: string;
  readonly icon: Icon;
  readonly locale?: Locale;
  readonly timezone?: string;
  readonly area?: PanelArea;
  readonly environmentLabel?: string;
  readonly compactTopbar?: true;
  readonly appearance: {
    readonly palette: Palette;
    readonly font: PanelFont;
    readonly corners?: Corners;
  };
  readonly me: Me;
  readonly demoLogins?: readonly DemoLogin[];
  readonly hasProfile?: boolean;
  readonly passwordReset?: boolean;
  readonly tablePreferences?: boolean;
  readonly savedViewsCanShare?: boolean;
  readonly contextPicker?: DemoContextPickerSpec;
  readonly notifications?: {
    readonly pollSeconds?: number;
  };
  readonly navigation: readonly DemoNavGroupSpec[];
  readonly clusters?: readonly DemoClusterSpec[];
  readonly dashboard: {
    readonly title?: string;
    readonly period?: DashboardPeriodSpec;
    readonly widgets: readonly DemoWidgetSpec[];
  };
  readonly resources: readonly DemoResourceSpec[];
  readonly customPages?: readonly DemoCustomPageSpec[];
  readonly seed: (ctx: DemoSeedContext) => DemoSeedData;
}

/** Type-safe identity helper for declaring a demo industry module. */
export function defineIndustry(definition: DemoIndustryDefinition): DemoIndustryDefinition {
  return definition;
}
