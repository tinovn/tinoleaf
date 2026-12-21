//! Per-user table customization preferences (`tinoleaf_table_preferences`, schema/v1 1.15).
//!
//! Every row is strictly isolated by `(panel_id, user_id, table_key)` where `user_id` comes only
//! from the authenticated session (`Authenticatable::auth_identifier`). Never expose a parameter
//! to read or write another user's preferences.
//!
//! ```ignore
//! // In an application migration:
//! pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
//!     tinoleaf::table_preferences::create_table(tx).await
//! }
//! ```

use std::collections::HashSet;

use laravel::db::Transaction;
use laravel::model::{create, model};
use laravel::time::Timestamp;

use crate::schema::{TableDensity, TablePreferencePayload};
use crate::table::TableSpec;

/// The database table created by [`create_table`].
pub const TABLE: &str = "tinoleaf_table_preferences";

/// Maximum request body size in UTF-8 bytes for `PUT /_table-preferences/{table_key}` (16 KB).
pub const MAX_BODY_BYTES: usize = 16 * 1024;

/// Maximum number of columns allowed in `column_order` or `hidden_columns`.
pub const MAX_COLUMNS: usize = 64;

/// Creates the `tinoleaf_table_preferences` table; call it from a migration of the app.
pub async fn create_table(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create(TABLE, |table| {
            table.id();
            table.string("panel_id");
            table.string("user_id");
            table.string("table_key");
            table.text("column_order");
            table.text("hidden_columns");
            table.string("density");
            table.timestamps();

            table.unique(["panel_id", "user_id", "table_key"]);
        })
        .await
}

/// Drops the `tinoleaf_table_preferences` table when rolling back a migration.
pub async fn drop_table(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema().drop_if_exists(TABLE).await
}

#[model(table = "tinoleaf_table_preferences")]
pub(crate) struct StoredTablePreference {
    pub id: u64,
    pub panel_id: String,
    pub user_id: String,
    pub table_key: String,
    pub column_order: String,
    pub hidden_columns: String,
    pub density: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

/// Returns the default `TablePreferencePayload` for a customizable table before any user save.
pub(crate) fn default_payload(spec: &TableSpec) -> TablePreferencePayload {
    TablePreferencePayload {
        column_order: spec.declared_column_names(),
        hidden_columns: spec.default_hidden.clone(),
        density: spec.default_density,
    }
}

/// Filters stored preferences against the table's current declared columns and `locked_columns`
/// so removing or adding columns across deploys never breaks `GET /_table-preferences/{table_key}`.
pub(crate) fn sanitize_stored(
    spec: &TableSpec,
    stored_order: &[String],
    stored_hidden: &[String],
    stored_density: &str,
) -> TablePreferencePayload {
    let declared = spec.declared_column_names();
    let declared_set: HashSet<&str> = declared.iter().map(String::as_str).collect();
    let locked: Vec<String> = spec.resolved_locked_columns();
    let locked_set: HashSet<&str> = locked.iter().map(String::as_str).collect();

    let mut seen_order = HashSet::new();
    let mut column_order = Vec::with_capacity(declared.len());
    for name in stored_order {
        if declared_set.contains(name.as_str()) && seen_order.insert(name.as_str()) {
            column_order.push(name.clone());
        }
    }
    for name in &declared {
        if seen_order.insert(name.as_str()) {
            column_order.push(name.clone());
        }
    }

    let mut seen_hidden = HashSet::new();
    let mut hidden_columns = Vec::new();
    for name in stored_hidden {
        if declared_set.contains(name.as_str())
            && !locked_set.contains(name.as_str())
            && seen_hidden.insert(name.as_str())
        {
            hidden_columns.push(name.clone());
        }
    }

    let density = match stored_density {
        "compact" => TableDensity::Compact,
        "default" => TableDensity::Default,
        _ => spec.default_density,
    };

    TablePreferencePayload {
        column_order,
        hidden_columns,
        density,
    }
}

/// Loads one user's preference for `(panel_id, user_id, table_key)`, falling back to the table's defaults.
pub(crate) async fn load(
    panel_id: &str,
    user_id: &str,
    table_key: &str,
    spec: &TableSpec,
) -> laravel::Result<TablePreferencePayload> {
    let row = StoredTablePreference::query()
        .filter(StoredTablePreference::panel_id.eq(panel_id))
        .filter(StoredTablePreference::user_id.eq(user_id))
        .filter(StoredTablePreference::table_key.eq(table_key))
        .first()
        .await?;
    let Some(row) = row else {
        return Ok(default_payload(spec));
    };
    let stored_order: Vec<String> = serde_json::from_str(&row.column_order).unwrap_or_default();
    let stored_hidden: Vec<String> = serde_json::from_str(&row.hidden_columns).unwrap_or_default();
    Ok(sanitize_stored(spec, &stored_order, &stored_hidden, &row.density))
}

/// Persists (insert or update) one user's validated preference for `(panel_id, user_id, table_key)`.
pub(crate) async fn save(
    panel_id: &str,
    user_id: &str,
    table_key: &str,
    payload: &TablePreferencePayload,
) -> laravel::Result<()> {
    let order_json = serde_json::to_string(&payload.column_order)?;
    let hidden_json = serde_json::to_string(&payload.hidden_columns)?;
    let density = match payload.density {
        TableDensity::Default => "default",
        TableDensity::Compact => "compact",
    };

    let existing = StoredTablePreference::query()
        .filter(StoredTablePreference::panel_id.eq(panel_id))
        .filter(StoredTablePreference::user_id.eq(user_id))
        .filter(StoredTablePreference::table_key.eq(table_key))
        .first()
        .await?;

    if let Some(row) = existing {
        StoredTablePreference::query()
            .filter(StoredTablePreference::id.eq(row.id))
            .update()
            .column_order(order_json)
            .hidden_columns(hidden_json)
            .density(density)
            .updated_at(Timestamp::now())
            .await?;
    } else {
        let now = Timestamp::now();
        create!(StoredTablePreference {
            panel_id: panel_id.to_owned(),
            user_id: user_id.to_owned(),
            table_key: table_key.to_owned(),
            column_order: order_json,
            hidden_columns: hidden_json,
            density: density.to_owned(),
            created_at: now,
            updated_at: now,
        })
        .await?;
    }
    Ok(())
}

/// Deletes one user's saved preference for `(panel_id, user_id, table_key)` (idempotent).
pub(crate) async fn delete(panel_id: &str, user_id: &str, table_key: &str) -> laravel::Result<()> {
    StoredTablePreference::query()
        .filter(StoredTablePreference::panel_id.eq(panel_id))
        .filter(StoredTablePreference::user_id.eq(user_id))
        .filter(StoredTablePreference::table_key.eq(table_key))
        .delete()
        .await?;
    Ok(())
}
