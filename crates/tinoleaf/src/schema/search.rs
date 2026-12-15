use serde::{Deserialize, Serialize};

use super::common::Icon;

/// Global search bar configuration; present on [`Page`](super::Page) only when the user can search
/// at least one resource.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct GlobalSearchConfig {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub placeholder: Option<String>,
}

/// One record returned by `GET {path}/_search`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct GlobalSearchHit {
    pub resource: String,
    pub resource_label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<Icon>,
    pub key: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtitle: Option<String>,
    pub href: String,
}

/// Response of `GET {path}/_search?q=`.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct GlobalSearchResponse {
    pub hits: Vec<GlobalSearchHit>,
}
