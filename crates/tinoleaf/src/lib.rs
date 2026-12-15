//! Tinoleaf: admin panels for Laravel for Rust.
//!
//! The server describes each page as schema v1 JSON (`schema/v1/tinoleaf.schema.json`, the same for every
//! server language) and a renderer crate such as `tinoleaf-react` draws it in the browser. A panel lists
//! resources; each resource declares its table and form with builders that take typed model columns
//! (`TextColumn::make(Product::name)`), so a typo fails `cargo build`.

mod action;
mod column;
mod commands;
mod entry;
mod field;
mod filter;
mod form;
mod http;
mod i18n;
mod infolist;
mod label;
mod panel;
mod panel_check;
mod provider;
pub mod renderer;
mod resource;
pub mod schema;
mod search;
mod table;
pub mod value;
mod widget;

pub use action::{BulkDeleteAction, DeleteAction, EditAction, ViewAction};
pub use column::{BadgeColumn, DateColumn, MoneyColumn, NumberColumn, TableColumn, TextColumn, ToggleColumn};
pub use entry::{BadgeEntry, BooleanEntry, DateEntry, InfolistEntry, MoneyEntry, NumberEntry, TextEntry};
pub use field::{DatePicker, DateTimePicker, FormField, MoneyInput, NumberInput, Select, TextInput, Textarea, Toggle};
pub use filter::{SelectFilter, TableFilter, TernaryFilter};
pub use form::{Form, Section};
pub use infolist::{Infolist, InfolistSection};
pub use panel::Panel;
pub use panel_check::PanelError;
pub use provider::TinoleafServiceProvider;
pub use renderer::Renderer;
pub use resource::Resource;
pub use schema::SCHEMA_VERSION;
pub use table::Table;
pub use widget::{DashboardWidget, Stat, StatValue, StatsWidget, TableWidget, WidgetContext};

/// `use tinoleaf::prelude::*;` in a resource file.
pub mod prelude {
    pub use crate::schema::{Breakpoint, Color, Icon, Locale, SortDirection, WidgetSpan};
    pub use crate::{
        BadgeColumn, BadgeEntry, BooleanEntry, BulkDeleteAction, DateColumn, DateEntry, DatePicker, DateTimePicker,
        DeleteAction, EditAction, Form, Infolist, InfolistSection, MoneyColumn, MoneyEntry, MoneyInput, NumberColumn,
        NumberEntry, NumberInput, Panel, Resource, Section, Select, SelectFilter, Stat, StatValue, StatsWidget, Table,
        TableWidget, TernaryFilter, TextColumn, TextEntry, TextInput, Textarea, Toggle, ToggleColumn, ViewAction,
        WidgetContext,
    };
}
