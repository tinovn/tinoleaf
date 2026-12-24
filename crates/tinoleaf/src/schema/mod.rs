//! Rust types of schema v1.
//!
//! The contract is `schema/v1/tinoleaf.schema.json`; these types follow it, and the `schema_v1` test checks
//! that every fixture passes the JSON Schema and reads into these types and back unchanged. Conventions,
//! the same for every server language: the node kind is in `type`; an optional field is left out rather
//! than sent as `null`; a `false` flag and an empty optional list are left out; record keys are strings.

mod action;
mod common;
mod csv;
mod form;
mod infolist;
mod notification;
mod page;
mod profile;
mod relation;
mod response;
mod search;
mod table;
mod widget;

pub use action::{ActionConfirm, ActionConfirmKind, BulkAction, CustomAction, RowAction};
pub use common::{Breakpoint, Choice, ChoiceWithDescription, Color, Hue, Icon, Locale};
pub use csv::{CsvExportSpec, CsvImportColumn, CsvImportFailed, CsvImportResult, CsvImportRowError, CsvImportSpec};
pub use form::{
    ConditionOp, ConditionValue, Field, FieldCondition, FieldKind, FieldSpan, Fieldset, Form, FormTab, RepeaterField,
    RepeaterItem, Section, SectionItem, TextInputType, VnTextFormat,
};
pub use infolist::{Entry, EntryKind, EntrySpan, Infolist, InfolistSection};
pub use notification::{
    NotificationsConfig, NotificationsListResponse, NotificationsUnreadCount, PanelNotificationItem,
};
pub use page::{
    Appearance, Boot, Brand, Can, ClusterLayout, ClusterNav, ClusterSection, ContextPickerRef, Corners,
    CustomPageAppBlock, CustomPageBlock, CustomPageFormBlock, CustomPageTableBlock, CustomPageWidgetGroup, DemoLogin,
    LoginHero, NavGroup, NavItem, Page, PageKind, PageLayout, PageMeta, Palette, PanelFont, PanelInfo, PanelLink,
    ResourceMeta,
};
pub use profile::{
    CurrentPasswordRequest, LoginChallengeResponse, PanelArea, PasswordChangeRequest, ProfileCapabilities,
    RecoveryCodesResponse, SessionItem, SessionsResponse, TwoFactorConfirmRequest, TwoFactorLoginRequest,
    TwoFactorSetupResponse,
};
pub use relation::{
    AppSection, AttachRequest, DetachRequest, RelationCan, RelationCompact, RelationKind, RelationManager,
};
pub use response::{
    ActionRequest, ActionResult, BulkActionRequest, CellNote, CellUpdateRequest, ContextChoices, ContextOption,
    ErrorBody, FileItem, ForgotPasswordRequest, InfolistRecord, LoginRequest, Me, Notification, NotificationStatus,
    Options, OptionsRequest, Record, RecordConflictError, RecordInput, ReorderRequest, ResetPasswordRequest, Row,
    RowCan, RowTile, Rows, Saved, SectionHead, SectionLead, ValidationError,
};
pub use search::{GlobalSearchConfig, GlobalSearchHit, GlobalSearchResponse};
pub use table::{
    BadgeOption, Column, ColumnKind, ColumnSummaryValue, DateFormat, DatePart, EditableCellKind, EditableCellSpec,
    EmptyState, EmptyStateAction, Filter, FilterDisplay, FilterFieldKind, FilterFieldSpec, FilterKind, FilterMatch,
    FilterQuery, FilterRule, FilterRuleOp, ImageRounded, SavedViewItem, SavedViewState, SavedViewsCapability,
    SavedViewsListResponse, Sort, SortDirection, SummaryKind, TabCountsResponse, Table, TableCustomizableSpec,
    TableDensity, TablePreferencePayload, TableTabSpec, TextLink,
};
pub use widget::{
    ChartRangeOption, ChartSeriesData, ChartValueFormat, ChartVariant, ChartWidgetData, DashboardPeriodSpec,
    ListKpiItemData, ListKpiSpec, ListKpisData, ListKpisSpec, PeriodPreset, PeriodPresetKind, Stat, StatBadge,
    StatFormat, StatsData, TableWidgetData, Widget, WidgetKind, WidgetSpan,
};

/// Version of the schema this crate sends. A renderer built for another version must not be used.
pub const SCHEMA_VERSION: u32 = 1;
