use serde::{Deserialize, Serialize};

use super::common::Icon;
use super::form::Form;
use super::page::ResourceMeta;
use super::table::Table;

/// Relationship cardinality managed by a [`RelationManager`].
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RelationKind {
    HasMany,
    BelongsToMany,
}

/// Where the view page draws a relation as a short list (`schema/v1` 1.23).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RelationCompact {
    /// Below the blocks of the main column.
    Main,
    /// In the narrow side column.
    Aside,
}

/// Permissions for a relation manager.
///
/// `create` applies only to `has_many`; `attach` and `detach` apply only to `belongs_to_many`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct RelationCan {
    pub create: bool,
    pub attach: bool,
    pub detach: bool,
}

/// Related-records manager rendered below an edit or view page.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct RelationManager {
    pub name: String,
    pub kind: RelationKind,
    pub title: String,
    pub resource: ResourceMeta,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<Icon>,
    pub can: RelationCan,
    pub table: Table,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub form: Option<Form>,
    /// Short list among the blocks of the view page instead of a table below them (`schema/v1` 1.23).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub compact: Option<RelationCompact>,
    /// The first rows of the table in the overview of the view page too, with `Infolist.relation_tabs` (`schema/v1` 1.23).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preview: Option<u8>,
}

/// React component of the host application as a section of its own on a view page (`schema/v1` 1.23): a tab with
/// `Infolist.relation_tabs`, else a card below the record. Its props are in `InfolistRecord._app_sections[name]`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AppSection {
    /// Unique among the sections and the relations of the page.
    pub name: String,
    pub title: String,
    pub component: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<Icon>,
    /// Its place, from 0, in the list of `Page.relations` and `Page.app_sections` together.
    pub position: usize,
}

/// Body of `POST {path}/_relations/{resource}/{key}/{relation}/_attach`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AttachRequest {
    pub id: String,
}

/// Body of `POST {path}/_relations/{resource}/{key}/{relation}/_detach`: 1 to 100 keys.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct DetachRequest {
    pub ids: Vec<String>,
}
