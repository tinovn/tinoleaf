//! Tinoleaf: admin panels for Laravel for Rust.
//!
//! The server describes each page as schema v1 JSON (`schema/v1/tinoleaf.schema.json`, the same for every
//! server language) and a renderer crate such as `tinoleaf-react` draws it in the browser. A panel lists
//! resources; each resource declares its table and form with builders that take typed model columns
//! (`TextColumn::make(Product::name)`), so a typo fails `cargo build`.

mod action;
mod app_component;
mod app_relation;
mod column;
mod commands;
mod content_sources;
mod csv;
mod custom_page;
mod entry;
mod field;
mod filter;
mod form;
mod http;
mod i18n;
mod infolist;
mod join;
mod label;
mod link_url;
mod list_kpis;
pub mod notifications;
mod panel;
mod panel_check;
mod password_reset;
mod profile;
mod provider;
mod record_title;
mod relation_manager;
pub mod renderer;
mod request_context;
mod resource;
mod row_extra;
pub mod saved_views;
pub mod schema;
mod search;
mod sign_in;
mod table;
pub mod table_preferences;
pub mod two_factor;
mod upload_security;
mod user_message;
mod validation_text;
pub mod value;
pub mod vn_rules;
mod widget;

pub use action::{
    Action, ActionContext, ActionOutcome, BulkCustomAction, BulkDeleteAction, BulkForceDeleteAction, BulkRestoreAction,
    DeleteAction, EditAction, ForceDeleteAction, HeaderAction, NoInput, ResourceAction, RestoreAction, TableBulkAction,
    TableHeaderAction, TableRowAction, TypedInput, ViewAction,
};
pub use app_relation::AppRelation;
pub use column::{
    BadgeColumn, DateColumn, ImageColumn, MoneyColumn, NumberColumn, TableColumn, TextColumn, ToggleColumn,
};
pub use content_sources::ContentSources;
pub use csv::{CsvExport, CsvImport, ExportReport};
pub use custom_page::{CustomPage, PageForm, PageFormContext, PageTable};
pub use entry::{
    AppEntry, BadgeEntry, BooleanEntry, DateEntry, ImageEntry, InfolistEntry, JsonEntry, MoneyEntry, NumberEntry,
    TextEntry,
};
pub use field::{
    ActionField, CheckboxList, DatePicker, DateTimePicker, FileUpload, FormField, IntoConditionValue, JsonInput,
    MoneyInput, MultiSelect, NumberInput, OptionsContext, Radio, Repeater, Select, TagsInput, TextInput, Textarea,
    Toggle, Untyped, When,
};
pub use filter::{DateRangeFilter, FilterField, MonthFilter, SelectFilter, TableFilter, TernaryFilter};
pub use form::{Fieldset, Form, Section, Tab, Tabs};
pub use infolist::{Fact, Infolist, InfolistSection, RelatedFact};
pub use list_kpis::{ListKpi, ListKpiValue, ListKpis};
pub use panel::{ContextPicker, Panel};
pub use panel_check::PanelError;
pub use password_reset::PasswordReset;
pub use profile::Profile;
pub use provider::TinoleafServiceProvider;
pub use record_title::RecordTitle;
pub use relation_manager::{
    BelongsToManyRelation, ForeignKeyColumn, HasManyRelation, RelationManager, SiblingRelation, TitleColumn,
};
pub use renderer::Renderer;
pub use request_context::RequestContext;
pub use resource::Resource;
pub use saved_views::SavedViews;
pub use schema::{
    Appearance, CellNote, Choice, ChoiceWithDescription, ColumnSummaryValue, ContextChoices, ContextOption, Corners,
    Hue, LoginHero, Palette, PanelFont, RepeaterItem, SCHEMA_VERSION, SavedViewItem, SavedViewState,
    SavedViewsCapability, SavedViewsListResponse, SummaryKind, TabCountsResponse, TableCustomizableSpec, TableDensity,
    TablePreferencePayload, TableTabSpec,
};
pub use sign_in::{SignIn, SignInProvider, SignInRequest};
pub use table::{Table, TableTab};
pub use user_message::UserMessage;
pub use widget::{
    ChartData, ChartSeries, ChartWidget, DashboardPeriod, DashboardWidget, PeriodKind, PeriodQuery, ResolvedPeriod,
    Stat, StatValue, StatsWidget, TableWidget, WidgetContext,
};

/// `use tinoleaf::prelude::*;` in a resource file.
pub mod prelude {
    pub use crate::schema::{
        ActionConfirm, ActionConfirmKind, Appearance, Breakpoint, CellNote, ChartRangeOption, ChartValueFormat,
        ChartVariant, Choice, ChoiceWithDescription, Color, ContextChoices, ContextOption, Corners,
        DashboardPeriodSpec, FilterFieldKind, FilterFieldSpec, FilterMatch, FilterQuery, FilterRule, FilterRuleOp, Hue,
        Icon, Locale, LoginHero, Palette, PanelFont, PeriodPreset, PeriodPresetKind, RelationCan, RelationKind,
        RepeaterItem, SortDirection, SummaryKind, TableDensity, WidgetSpan,
    };
    pub use crate::{
        Action, ActionContext, ActionField, ActionOutcome, AppEntry, BadgeColumn, BadgeEntry, BooleanEntry,
        BulkCustomAction, BulkDeleteAction, BulkForceDeleteAction, BulkRestoreAction, ChartData, ChartSeries,
        ChartWidget, CheckboxList, ContentSources, ContextPicker, CsvExport, CsvImport, CustomPage, DashboardPeriod,
        DateColumn, DateEntry, DatePicker, DateRangeFilter, DateTimePicker, DeleteAction, EditAction, ExportReport,
        Fact, Fieldset, FileUpload, FilterField, ForceDeleteAction, Form, HeaderAction, ImageColumn, ImageEntry,
        Infolist, InfolistSection, JsonEntry, JsonInput, ListKpi, ListKpiValue, ListKpis, MoneyColumn, MoneyEntry,
        MoneyInput, MonthFilter, MultiSelect, NoInput, NumberColumn, NumberEntry, NumberInput, OptionsContext,
        PageForm, PageFormContext, PageTable, Panel, PasswordReset, PeriodKind, Profile, Radio, RecordTitle,
        RelationManager, Repeater, ResolvedPeriod, Resource, ResourceAction, RestoreAction, SavedViews, Section,
        Select, SelectFilter, SignIn, SignInProvider, SignInRequest, Stat, StatValue, StatsWidget, Tab, Table,
        TableTab, TableWidget, Tabs, TagsInput, TernaryFilter, TextColumn, TextEntry, TextInput, Textarea, Toggle,
        ToggleColumn, TypedInput, Untyped, UserMessage, ViewAction, When, WidgetContext,
    };
}
