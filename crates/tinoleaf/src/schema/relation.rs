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
