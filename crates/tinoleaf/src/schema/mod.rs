//! Rust types of schema v1.
//!
//! The contract is `schema/v1/tinoleaf.schema.json`; these types follow it, and the `schema_v1` test checks
//! that every fixture passes the JSON Schema and reads into these types and back unchanged. Conventions,
//! the same for every server language: the node kind is in `type`; an optional field is left out rather
//! than sent as `null`; a `false` flag and an empty optional list are left out; record keys are strings.

mod common;
mod form;
mod page;
mod response;
mod table;
mod widget;

pub use common::{Breakpoint, Choice, Color, Icon, Locale};
pub use form::{Field, FieldKind, FieldSpan, Form, Section, TextInputType};
pub use page::{Boot, Brand, Can, DemoLogin, NavGroup, NavItem, Page, PageKind, PageMeta, PanelInfo, ResourceMeta};
pub use response::{
    ActionResult, BulkActionRequest, ErrorBody, LoginRequest, Me, Notification, NotificationStatus, Options, Record,
    RecordInput, Row, RowCan, Rows, Saved, ValidationError,
};
pub use table::{
    BadgeOption, BulkAction, Column, ColumnKind, DateFormat, EmptyState, Filter, FilterDisplay, FilterKind, RowAction,
    Sort, SortDirection, Table,
};
pub use widget::{Stat, StatBadge, StatFormat, StatsData, TableWidgetData, Widget, WidgetKind, WidgetSpan};

/// Version of the schema this crate sends. A renderer built for another version must not be used.
pub const SCHEMA_VERSION: u32 = 1;
