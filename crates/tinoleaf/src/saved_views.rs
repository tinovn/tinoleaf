//! Personal and team-shared table shortcuts (`tinoleaf_saved_views`, schema/v1 1.16).
//!
//! Security invariants:
//! - Shortcuts store only filter/sort/column parameters (`SavedViewState`), never record keys or row payloads.
//! - Applying any shortcut (personal or team-shared) always executes data queries through `R::query(viewer)`
//!   of the user currently viewing the table.
//! - Another user's personal shortcut (`is_shared = false`, `owner_id != user_id`) always answers `404` on
//!   every HTTP method, including for panel admins.
//! - Creating, updating, or deleting a team-shared shortcut (`is_shared = true`) requires
//!   `panel.can_share_views(user)` (deny by default, `403` before `422`).
//!
//! ```ignore
//! // In an application migration:
//! pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
//!     tinoleaf::saved_views::create_table(tx).await
//! }
//! ```

use std::collections::{BTreeMap, HashSet};
use std::fmt;
use std::sync::Arc;

use laravel::db::Transaction;
use laravel::model::{create, model};
use laravel::time::Timestamp;

use crate::panel::Panel;
use crate::schema::{FilterQuery, SavedViewItem, SavedViewState};
use crate::search::MAX_QUERY_CHARS;
use crate::table::TableSpec;

/// The database table created by [`create_table`].
pub const TABLE: &str = "tinoleaf_saved_views";

/// Maximum request body size in UTF-8 bytes for `POST`/`PATCH` on `/_views/{resource}` (16 KB).
pub const MAX_BODY_BYTES: usize = 16 * 1024;

/// Maximum Unicode character length of a shortcut name after trimming whitespace.
pub const MAX_NAME_CHARS: usize = 60;

/// Maximum shortcuts owned by one user on one `(panel_id, resource)`.
pub const MAX_VIEWS_PER_USER_RESOURCE: u64 = 50;

/// Maximum team-shared shortcuts on one `(panel_id, resource)`.
pub const MAX_SHARED_VIEWS_PER_RESOURCE: u64 = 50;

/// Maximum preset `TableTab` items declared on a single table.
pub const MAX_TABS_PER_TABLE: usize = 12;

type CanShareFn<U> = Arc<dyn Fn(&U) -> bool + Send + Sync>;

/// Panel-level configuration for user-saved table shortcuts (`Panel::saved_views`).
///
/// By default, `can_share` denies every user (`false`) until [`SavedViews::can_share`] is configured.
pub struct SavedViews<U> {
    can_share: Option<CanShareFn<U>>,
}

impl<U> Clone for SavedViews<U> {
    fn clone(&self) -> Self {
        Self {
            can_share: self.can_share.clone(),
        }
    }
}

impl<U> Default for SavedViews<U> {
    fn default() -> Self {
        Self { can_share: None }
    }
}

impl<U> fmt::Debug for SavedViews<U> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("SavedViews")
            .field("has_can_share", &self.can_share.is_some())
            .finish()
    }
}

impl<U: Send + Sync + 'static> SavedViews<U> {
    /// Creates a `SavedViews` configuration where personal shortcuts are enabled on opt-in tables
    /// and team sharing is denied by default (`false`).
    #[must_use]
    pub fn make() -> Self {
        Self::default()
    }

    /// Alias of [`SavedViews::make`].
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Sets the policy callback deciding who may create, update, or delete team-shared shortcuts.
    #[must_use]
    pub fn can_share(mut self, check: impl Fn(&U) -> bool + Send + Sync + 'static) -> Self {
        self.can_share = Some(Arc::new(check));
        self
    }

    pub(crate) fn allows_share(&self, user: &U) -> bool {
        self.can_share.as_ref().is_some_and(|check| check(user))
    }
}

/// Creates the `tinoleaf_saved_views` table; call it from a migration of the app.
pub async fn create_table(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create(TABLE, |table| {
            table.id();
            table.string("panel_id");
            table.string("resource");
            table.string("owner_id");
            table.string("name");
            table.boolean("is_shared").default(false);
            table.text("state");
            table.integer("position").default(0);
            table.timestamps();

            table.index(["panel_id", "resource", "is_shared", "position"]);
            table.index(["panel_id", "resource", "owner_id", "position"]);
        })
        .await
}

/// Drops the `tinoleaf_saved_views` table when rolling back a migration.
pub async fn drop_table(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema().drop_if_exists(TABLE).await
}

#[model(table = "tinoleaf_saved_views")]
pub(crate) struct StoredSavedView {
    pub id: u64,
    pub panel_id: String,
    pub resource: String,
    pub owner_id: String,
    pub name: String,
    pub is_shared: bool,
    pub state: String,
    pub position: i32,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

/// Sanitizes a stored `SavedViewState` against the table's current schema and `user`'s relationship
/// permissions so schema changes across deploys never break `GET /_views/{resource}`.
pub(crate) fn sanitize_stored_state<U: Send + Sync + 'static>(
    panel: &Panel<U>,
    user: &U,
    spec: &TableSpec,
    stored: SavedViewState,
) -> SavedViewState {
    let tab = stored
        .tab
        .filter(|slug| spec.tabs.iter().any(|t| t.schema.slug == *slug));

    let q = stored
        .q
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty() && s.chars().count() <= MAX_QUERY_CHARS);

    let declared_filters: HashSet<&str> = spec.filters.iter().map(|f| f.schema.name.as_str()).collect();
    let mut filters = BTreeMap::new();
    for (k, v) in stored.filters {
        if !v.is_empty() && v != ".." && v.chars().count() <= 200 && declared_filters.contains(k.as_str()) {
            filters.insert(k, v);
        }
    }

    let allowed_adv: HashSet<&str> = spec
        .advanced_filters
        .iter()
        .filter(|adv| {
            adv.relation
                .as_ref()
                .is_none_or(|rel| rel.target_can_view_any(panel, user))
        })
        .map(|adv| adv.schema.name.as_str())
        .collect();
    let rules = stored.rules.and_then(|fq| {
        let kept: Vec<_> = fq
            .rules
            .into_iter()
            .filter(|r| allowed_adv.contains(r.field.as_str()))
            .take(10)
            .collect();
        (!kept.is_empty()).then_some(FilterQuery {
            match_mode: fq.match_mode,
            rules: kept,
        })
    });

    let sort = stored.sort.and_then(|col_name| {
        let col = spec.columns.iter().find(|c| {
            c.schema.sortable && (c.schema.name == col_name || (c.relation.is_some() && c.source == col_name))
        })?;
        if let Some(rel) = &col.relation
            && !rel.target_can_view_any(panel, user)
        {
            return None;
        }
        Some(col.schema.name.clone())
    });
    let dir = if sort.is_some() { stored.dir } else { None };

    let declared_cols = spec.declared_column_names();
    let declared_set: HashSet<&str> = declared_cols.iter().map(String::as_str).collect();
    let locked = spec.resolved_locked_columns();
    let locked_set: HashSet<&str> = locked.iter().map(String::as_str).collect();

    let mut seen_order = HashSet::new();
    let column_order: Vec<String> = stored
        .column_order
        .into_iter()
        .filter(|name| declared_set.contains(name.as_str()) && seen_order.insert(name.clone()))
        .take(64)
        .collect();

    let mut seen_hidden = HashSet::new();
    let mut hidden_columns: Vec<String> = stored
        .hidden_columns
        .into_iter()
        .filter(|name| {
            declared_set.contains(name.as_str())
                && !locked_set.contains(name.as_str())
                && seen_hidden.insert(name.clone())
        })
        .take(64)
        .collect();
    if !declared_cols.is_empty() && hidden_columns.len() >= declared_cols.len() {
        hidden_columns.clear();
    }

    SavedViewState {
        tab,
        q,
        filters,
        rules,
        sort,
        dir,
        column_order,
        hidden_columns,
    }
}

pub(crate) fn to_item<U: Send + Sync + 'static>(
    panel: &Panel<U>,
    user: &U,
    user_id: &str,
    can_share_panel: bool,
    spec: &TableSpec,
    row: StoredSavedView,
) -> SavedViewItem {
    let parsed: SavedViewState = serde_json::from_str(&row.state).unwrap_or_default();
    let state = sanitize_stored_state(panel, user, spec, parsed);
    let can_manage = (!row.is_shared && row.owner_id == user_id) || (row.is_shared && can_share_panel);
    SavedViewItem {
        id: row.id.to_string(),
        name: row.name,
        is_shared: row.is_shared,
        can_manage,
        state,
    }
}

pub(crate) async fn list_for_user<U: Send + Sync + 'static>(
    panel: &Panel<U>,
    user: &U,
    user_id: &str,
    resource_slug: &str,
    spec: &TableSpec,
) -> laravel::Result<Vec<SavedViewItem>> {
    let can_share_panel = panel.can_share_views(user);
    let visibility = StoredSavedView::is_shared.eq(true)
        | (StoredSavedView::is_shared.eq(false) & StoredSavedView::owner_id.eq(user_id));
    let rows = StoredSavedView::query()
        .filter(StoredSavedView::panel_id.eq(&panel.id))
        .filter(StoredSavedView::resource.eq(resource_slug))
        .filter(visibility)
        .order_by(StoredSavedView::is_shared.desc())
        .order_by(StoredSavedView::position.asc())
        .order_by(StoredSavedView::id.asc())
        .get()
        .await?;
    Ok(rows
        .into_iter()
        .map(|row| to_item(panel, user, user_id, can_share_panel, spec, row))
        .collect())
}

pub(crate) async fn find_in_resource(
    panel_id: &str,
    resource_slug: &str,
    id: u64,
) -> laravel::Result<Option<StoredSavedView>> {
    StoredSavedView::query()
        .filter(StoredSavedView::panel_id.eq(panel_id))
        .filter(StoredSavedView::resource.eq(resource_slug))
        .filter(StoredSavedView::id.eq(id))
        .first()
        .await
}

pub(crate) async fn count_for_owner(panel_id: &str, resource_slug: &str, owner_id: &str) -> laravel::Result<u64> {
    StoredSavedView::query()
        .filter(StoredSavedView::panel_id.eq(panel_id))
        .filter(StoredSavedView::resource.eq(resource_slug))
        .filter(StoredSavedView::owner_id.eq(owner_id))
        .count()
        .await
}

pub(crate) async fn count_shared(panel_id: &str, resource_slug: &str) -> laravel::Result<u64> {
    StoredSavedView::query()
        .filter(StoredSavedView::panel_id.eq(panel_id))
        .filter(StoredSavedView::resource.eq(resource_slug))
        .filter(StoredSavedView::is_shared.eq(true))
        .count()
        .await
}

pub(crate) async fn next_position(
    panel_id: &str,
    resource_slug: &str,
    owner_id: &str,
    is_shared: bool,
) -> laravel::Result<i32> {
    let mut query = StoredSavedView::query()
        .filter(StoredSavedView::panel_id.eq(panel_id))
        .filter(StoredSavedView::resource.eq(resource_slug))
        .filter(StoredSavedView::is_shared.eq(is_shared));
    if !is_shared {
        query = query.filter(StoredSavedView::owner_id.eq(owner_id));
    }
    let last = query.order_by(StoredSavedView::position.desc()).first().await?;
    Ok(last.map_or(0, |row| row.position.saturating_add(1)))
}

pub(crate) async fn insert_view(
    panel_id: &str,
    resource_slug: &str,
    owner_id: &str,
    name: String,
    is_shared: bool,
    state: &SavedViewState,
) -> laravel::Result<StoredSavedView> {
    let state_json = serde_json::to_string(state)?;
    let position = next_position(panel_id, resource_slug, owner_id, is_shared).await?;
    let now = Timestamp::now();
    create!(StoredSavedView {
        panel_id: panel_id.to_owned(),
        resource: resource_slug.to_owned(),
        owner_id: owner_id.to_owned(),
        name,
        is_shared,
        state: state_json,
        position,
        created_at: now,
        updated_at: now,
    })
    .await
}

pub(crate) async fn update_view(
    id: u64,
    name: String,
    is_shared: bool,
    state_json: String,
    position: i32,
) -> laravel::Result<StoredSavedView> {
    StoredSavedView::query()
        .filter(StoredSavedView::id.eq(id))
        .update()
        .name(name.clone())
        .is_shared(is_shared)
        .state(state_json.clone())
        .position(position)
        .updated_at(Timestamp::now())
        .await?;
    StoredSavedView::find(id)
        .await?
        .ok_or_else(|| laravel::abort_with(404, "Not Found"))
}

pub(crate) async fn delete_view(id: u64) -> laravel::Result<()> {
    StoredSavedView::query()
        .filter(StoredSavedView::id.eq(id))
        .delete()
        .await?;
    Ok(())
}
