//! Checks a panel once, when the app boots: a mistake stops the app with a message saying how to fix it,
//! instead of failing on a request later.

use std::collections::HashSet;
use std::fmt;

use crate::column::Relation;
use crate::field::FieldSpec;
use crate::panel::Panel;
use crate::schema::FieldKind;
use crate::value::MAX_ARRAY_ITEMS;

/// Why a panel cannot boot.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PanelError(String);

impl fmt::Display for PanelError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for PanelError {}

const PER_PAGE: [u32; 4] = [10, 25, 50, 100];

impl<U: Send + Sync + 'static> Panel<U> {
    /// Checks what types cannot: `access` is set, the path and slugs are valid and unique, each model has
    /// one resource, every relationship points to a model with a resource in this panel, widget ids are valid
    /// and unique, a table widget's resource is in the panel and it shows 1 to 100 rows, page sizes and form columns are
    /// allowed, relationship columns are neither sortable nor searchable (0.1.0), and at most five demo logins
    /// each have a label, an email and a password.
    pub fn check(&self) -> Result<(), PanelError> {
        let panel = &self.id;
        let fail = |message: String| Err(PanelError(format!("Tinoleaf panel `{panel}`: {message}")));
        if self.access.is_none() {
            return fail(
                "no `access(..)`. Add `.access(AdminPolicy::view_panel)`: it decides who may use the panel.".into(),
            );
        }
        if !valid_path(&self.path) {
            return fail(format!(
                "path `{}` must look like `/admin` (lowercase letters, digits, `-`, `_`).",
                self.path
            ));
        }
        if !self.asset_prefix.is_empty() && !valid_asset_prefix(&self.asset_prefix) {
            return fail(format!(
                "asset_prefix `{}` must start with `/`, not end with `/`, and contain no `?`, `#`, `\"`, `\\`, `//` or whitespace.",
                self.asset_prefix
            ));
        }
        if self.demo_logins.len() > 5 {
            return fail(format!("{} demo logins; at most 5.", self.demo_logins.len()));
        }
        for login in &self.demo_logins {
            if login.label.trim().is_empty() || login.label.chars().count() > 60 {
                return fail("each demo login needs a label of 1 to 60 characters.".into());
            }
            if login.email.trim().is_empty() || login.password.is_empty() {
                return fail(format!("demo login `{}` needs an email and a password.", login.label));
            }
        }
        let mut slugs = HashSet::new();
        let mut models = HashSet::new();
        for resource in self.resources() {
            let slug = resource.slug();
            if !valid_slug(slug) {
                return fail(format!("slug `{slug}` must use lowercase letters, digits and `-`."));
            }
            if !slugs.insert(slug) {
                return fail(format!("two resources use the slug `{slug}`."));
            }
            // Related titles and choices are found by model, so a model has one resource (0.1.0).
            let (model, model_name) = resource.model();
            if !models.insert(model) {
                return fail(format!(
                    "two resources use the model `{model_name}`; 0.1.0 has one resource per model."
                ));
            }
        }
        for resource in self.resources() {
            let slug = resource.slug();
            let table = resource.table();
            if let Some(per_page) = table.schema.per_page
                && !PER_PAGE.contains(&per_page)
            {
                return fail(format!(
                    "`{slug}` table: per_page({per_page}) must be 10, 25, 50 or 100."
                ));
            }
            let form = resource.form();
            if let Some(columns) = form.schema.columns
                && !(1..=2).contains(&columns)
            {
                return fail(format!("`{slug}` form: columns({columns}) must be 1 or 2."));
            }
            for field in &form.fields {
                check_field(slug, field).or_else(fail)?;
            }
            for column in &table.columns {
                if column.schema.searchable && !crate::search::sql::plain_identifier(column.source) {
                    return fail(format!(
                        "`{slug}` table: the searchable column `{}` must have a plain name (letters, digits, `_`).",
                        column.source
                    ));
                }
                if column.relation.is_some() && (column.schema.sortable || column.schema.searchable) {
                    return fail(format!(
                        "`{slug}` table: the relationship column `{}` cannot be sortable or searchable in 0.1.0.",
                        column.schema.name
                    ));
                }
            }
            let relations = table
                .columns
                .iter()
                .filter_map(|c| c.relation.as_ref())
                .chain(table.filters.iter().filter_map(|f| f.relation.as_ref()))
                .chain(form.fields.iter().filter_map(|f| f.relation.as_ref()));
            for relation in relations {
                check_relation(slug, relation, &models).or_else(fail)?;
            }
        }
        let mut widgets = HashSet::new();
        for widget in &self.widgets {
            let id = widget.0.id();
            if !valid_slug(id) {
                return fail(format!("widget id `{id}` must use lowercase letters, digits and `-`."));
            }
            if !widgets.insert(id) {
                return fail(format!("two widgets use the id `{id}`."));
            }
            if let Some((slug, model)) = widget.0.resource()
                && !self
                    .resources()
                    .any(|resource| resource.slug() == slug && resource.model().0 == model)
            {
                return fail(format!(
                    "widget `{id}` reads the resource `{slug}`, which the panel does not have."
                ));
            }
            if let Some(limit) = widget.0.limit()
                && !(1..=100).contains(&limit)
            {
                return fail(format!("widget `{id}` shows {limit} rows; use 1 to 100."));
            }
            for relation in widget.0.columns().iter().filter_map(|column| column.relation.as_ref()) {
                check_relation(&format!("widget {id}"), relation, &models).or_else(fail)?;
            }
        }
        Ok(())
    }
}

fn check_field(slug: &str, field: &FieldSpec) -> Result<(), String> {
    let name = &field.schema.name;
    match &field.schema.kind {
        FieldKind::MultiSelect {
            options,
            min_items,
            max_items,
            ..
        } => {
            if field.relation.is_none() && options.as_ref().is_none_or(Vec::is_empty) {
                return Err(format!(
                    "`{slug}` form: multi_select `{name}` needs static `options(..)` or a relationship."
                ));
            }
            check_item_bounds(slug, name, *min_items, *max_items)?;
        }
        FieldKind::CheckboxList {
            options,
            columns,
            min_items,
            max_items,
            ..
        } => {
            if options.is_empty() {
                return Err(format!(
                    "`{slug}` form: checkbox_list `{name}` needs at least one option."
                ));
            }
            if let Some(cols) = columns
                && !(1..=3).contains(cols)
            {
                return Err(format!(
                    "`{slug}` form: checkbox_list `{name}` columns({cols}) must be 1, 2 or 3."
                ));
            }
            check_item_bounds(slug, name, *min_items, *max_items)?;
        }
        FieldKind::Radio { options, .. } => {
            if options.is_empty() {
                return Err(format!("`{slug}` form: radio `{name}` needs at least one option."));
            }
        }
        FieldKind::Tags {
            max_items,
            max_tag_length,
            ..
        } => {
            check_item_bounds(slug, name, None, *max_items)?;
            if let Some(max_len) = max_tag_length
                && *max_len == 0
            {
                return Err(format!(
                    "`{slug}` form: tags `{name}` max_tag_length must be at least 1."
                ));
            }
        }
        _ => {}
    }
    Ok(())
}

fn check_item_bounds(slug: &str, name: &str, min_items: Option<u16>, max_items: Option<u16>) -> Result<(), String> {
    if let Some(min) = min_items
        && (min == 0 || usize::from(min) > MAX_ARRAY_ITEMS)
    {
        return Err(format!(
            "`{slug}` form: field `{name}` min_items({min}) must be between 1 and {MAX_ARRAY_ITEMS}."
        ));
    }
    if let Some(max) = max_items
        && (max == 0 || usize::from(max) > MAX_ARRAY_ITEMS)
    {
        return Err(format!(
            "`{slug}` form: field `{name}` max_items({max}) must be between 1 and {MAX_ARRAY_ITEMS}."
        ));
    }
    if let (Some(min), Some(max)) = (min_items, max_items)
        && min > max
    {
        return Err(format!(
            "`{slug}` form: field `{name}` min_items({min}) cannot exceed max_items({max})."
        ));
    }
    Ok(())
}

fn check_relation(slug: &str, relation: &Relation, models: &HashSet<std::any::TypeId>) -> Result<(), String> {
    if models.contains(&relation.model) {
        return Ok(());
    }
    Err(format!(
        "`{slug}` uses a relationship to `{}` through `{}`, but the panel has no resource for `{}`. Add one with \
         `.resource::<..>()`: its `query(user)` and policy decide which records the relationship may show.",
        relation.model_name, relation.foreign_key, relation.model_name
    ))
}

fn valid_path(path: &str) -> bool {
    path.len() > 1
        && path.starts_with('/')
        && path[1..].split('/').all(|segment| {
            !segment.is_empty()
                && segment
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
        })
}

fn valid_asset_prefix(prefix: &str) -> bool {
    prefix.starts_with('/')
        && !prefix.ends_with('/')
        && !prefix.contains("//")
        && !prefix.contains('\\')
        && !prefix
            .chars()
            .any(|c| c.is_whitespace() || c.is_control() || matches!(c, '?' | '#' | '"'))
}

fn valid_slug(slug: &str) -> bool {
    !slug.is_empty()
        && slug.len() <= 64
        && !slug.starts_with('-')
        && slug
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}
