//! Checks a panel once, when the app boots: a mistake stops the app with a message saying how to fix it,
//! instead of failing on a request later.

use std::collections::{HashMap, HashSet};
use std::fmt;

use crate::action::{ActionCheckInfo, ActionSlot};
use crate::app_component::{component_error, valid_component};
use crate::app_relation::AppRelationCheckInfo;
use crate::column::{ColumnSpec, Relation};
use crate::commands::{Lang, sensitive_fields};
use crate::csv::{MAX_CSV_IMPORT_KB, MAX_CSV_ROWS};
use crate::custom_page::CustomPageBlockEntry;
use crate::entry::EntrySpec;
use crate::field::FieldSpec;
use crate::filter::FilterSpec;
use crate::form::FormSpec;
use crate::infolist::{InfolistSpec, SecondLine};
use crate::panel::Panel;
use crate::relation_manager::RelationCheckInfo;
use crate::schema::{
    BulkAction, ClusterLayout, ColumnKind, ConditionOp, ConditionValue, CustomAction, DateFormat, DatePart, EntryKind,
    FieldCondition, FieldKind, FieldSpan, FilterKind, RelationKind, RepeaterField, RowAction, Section as SchemaSection,
    SectionItem, TextLink, VnTextFormat,
};
use crate::table::TableSpec;
use crate::upload_security::{MAX_KB, RASTER_IMAGES, refused_type, valid_directory};
use crate::value::{MAX_ARRAY_ITEMS, MAX_JSON_BYTES};
use crate::vn_rules::MaskMode;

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

const RESERVED_ACTION_NAMES: [&str; 8] = [
    "bulk_delete",
    "edit",
    "delete",
    "view",
    "restore",
    "force_delete",
    "bulk_restore",
    "bulk_force_delete",
];

impl<U: Send + Sync + 'static> Panel<U> {
    /// Checks what types cannot: `access` is set, the id, path and slugs are valid and unique, each model has
    /// one resource, every relationship points to a model with a resource in this panel, widget ids are valid
    /// and unique, a table widget's resource is in the panel and it shows 1 to 100 rows, page sizes and form columns are
    /// allowed, relationship columns are neither sortable nor searchable, and at most five demo logins
    /// each have a label, an email and a password.
    pub fn check(&self) -> Result<(), PanelError> {
        let panel = &self.id;
        let fail = |message: String| Err(PanelError(format!("Tinoleaf panel `{panel}`: {message}")));
        if self.access.is_none() {
            return fail(
                "no `access(..)`. Add `.access(AdminPolicy::view_panel)`: it decides who may use the panel.".into(),
            );
        }
        if !valid_slug(&self.id) {
            return fail("the id must use lowercase letters, digits and `-`, such as `admin`.".into());
        }
        if !valid_path(&self.path) {
            return fail(format!(
                "path `{}` must look like `/admin` (lowercase letters, digits, `-`, `_`).",
                self.path
            ));
        }
        if self.path == "/vendor" || self.path.starts_with("/vendor/") {
            return fail(format!(
                "path `{}` is under `/vendor`, where the app serves Tinoleaf's assets; pick another path.",
                self.path
            ));
        }
        if let Some(color) = &self.brand.color
            && !valid_color(color)
        {
            return fail(format!(
                "brand_color `{color}` must be `#` and six hex digits, such as `#1a40a0`."
            ));
        }
        if let Some(color) = &self.brand.chrome_color
            && !valid_color(color)
        {
            return fail(format!(
                "chrome_color `{color}` must be `#` and six hex digits, such as `#0f2a6e`."
            ));
        }
        if let Some(appearance) = &self.appearance
            && appearance.palette.is_some()
            && (self.brand.color.is_some() || self.brand.chrome_color.is_some())
        {
            return fail(
                "cannot combine appearance palette with brand_color or chrome_color; remove one of them.".into(),
            );
        }
        if self.brand.login_scene && self.brand.login_hero.is_some() {
            return fail("cannot combine `.login_hero(..)` with `.login_scene()`; choose one of them.".into());
        }
        if let Some(hero) = &self.brand.login_hero {
            if !crate::link_url::is_safe_relative_url(&hero.image_url) {
                return fail(format!(
                    "login_hero image_url `{}` must start with `/` (not `//`), contain no `\\`, whitespace or \
                     control characters, and be at most 2048 characters.",
                    hero.image_url
                ));
            }
            if let Some(label) = &hero.label
                && (label.trim().is_empty() || label.chars().count() > 40)
            {
                return fail("login_hero label must be 1 to 40 characters.".into());
            }
            if let Some(title) = &hero.title
                && (blank_not_empty(title) || title.chars().count() > 120)
            {
                return fail("login_hero title must be empty (no title) or 1 to 120 characters.".into());
            }
            if let Some(text) = &hero.text
                && (blank_not_empty(text) || text.chars().count() > 240)
            {
                return fail("login_hero text must be empty (no text) or 1 to 240 characters.".into());
            }
        }
        if let Some(footer) = &self.brand.login_footer
            && (blank_not_empty(footer) || footer.chars().count() > 200)
        {
            return fail("login_footer must be `None` (no line) or 1 to 200 characters.".into());
        }
        if !self.asset_prefix.is_empty() && !valid_asset_prefix(&self.asset_prefix) {
            return fail(format!(
                "asset_prefix `{}` must start with `/`, not end with `/`, and contain no `?`, `#`, `\"`, `\\`, `//` or whitespace.",
                self.asset_prefix
            ));
        }
        if let Some(placeholder) = self.global_search_placeholder_text()
            && placeholder.trim().is_empty()
        {
            return fail(
                "global_search_placeholder cannot be empty. Pass a non-empty string or omit \
                 `.global_search_placeholder(..)` to use the default placeholder."
                    .into(),
            );
        }
        if let Some(seconds) = self.notifications_poll_seconds {
            if !self.database_notifications {
                return fail(
                    "notifications_poll_seconds without database_notifications(); add `.database_notifications()`."
                        .into(),
                );
            }
            if !(30..=300).contains(&seconds) {
                return fail(format!("notifications_poll_seconds({seconds}) must be 30 to 300."));
            }
        }
        if let Some(label) = &self.environment_label
            && (label.trim().is_empty() || label.chars().count() > 40)
        {
            return fail("environment_label must be 1 to 40 characters.".into());
        }
        if let Some(text) = &self.empty_entry_text
            && (text.trim().is_empty() || text.chars().count() > 40)
        {
            return fail("empty_entry_text must be 1 to 40 characters.".into());
        }
        if let Some(picker) = &self.context_picker {
            if picker.label.trim().is_empty() || picker.label.chars().count() > 40 {
                return fail("context_picker label must be 1 to 40 characters.".into());
            }
            if !crate::link_url::is_safe_relative_url(&picker.endpoint) {
                return fail(format!(
                    "context_picker endpoint `{}` must start with `/` (not `//`), contain no `\\`, whitespace or \
                     control characters, and be at most 2048 characters.",
                    picker.endpoint
                ));
            }
        }
        if let Some(profile) = &self.profile {
            if !(8..=128).contains(&profile.password_min_length) {
                return fail(format!(
                    "password_min_length({}) must be 8 to 128.",
                    profile.password_min_length
                ));
            }
            if let Some(issuer) = &profile.two_factor_issuer
                && (issuer.trim().is_empty() || issuer.chars().count() > 60 || issuer.contains(':'))
            {
                return fail("two_factor(issuer) needs 1 to 60 characters without `:`.".into());
            }
        }
        if let Some(setup) = &self.password_reset {
            let reset = &setup.config;
            if !(15..=120).contains(&reset.ttl_minutes) {
                return fail(format!(
                    "password_reset ttl_minutes({}) must be 15 to 120.",
                    reset.ttl_minutes
                ));
            }
            let min = reset.min_length(self.profile.as_ref());
            if !(8..=128).contains(&min) {
                return fail(format!("password_reset min_password_length({min}) must be 8 to 128."));
            }
            if let Some(profile) = &self.profile
                && min < profile.password_min_length
            {
                return fail(format!(
                    "password_reset min_password_length({min}) is below the profile's password_min_length({}); \
                     a reset must not allow a weaker password than the profile page.",
                    profile.password_min_length
                ));
            }
            if let Some(url) = &reset.base_url
                && !crate::password_reset::valid_base_url(url)
            {
                return fail(format!(
                    "password_reset base_url `{url}` must be an absolute http(s) URL without query or fragment."
                ));
            }
            let pages = self
                .resources()
                .map(|resource| resource.slug())
                .chain(self.clusters().map(|cluster| cluster.slug.as_str()))
                .chain(self.custom_pages().map(|page| page.slug.as_str()));
            for slug in pages {
                if matches!(slug, "forgot-password" | "reset-password") {
                    return fail(format!(
                        "the slug `{slug}` is the password reset page's; give the page another slug."
                    ));
                }
            }
        }
        if self.login_ip_limit == 0 {
            return fail("login_ip_limit(0) would refuse every sign-in; pass at least 1.".into());
        }
        self.content_sources.check().or_else(fail)?;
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
        let mut registered = HashMap::new();
        for resource in self.resources() {
            let slug = resource.slug();
            if !valid_slug(slug) {
                return fail(format!("slug `{slug}` must use lowercase letters, digits and `-`."));
            }
            if !slugs.insert(slug) {
                return fail(format!("two resources use the slug `{slug}`."));
            }
            if slug == "profile" && self.profile.is_some() {
                return fail("the slug `profile` is the profile page's; give the resource another slug.".into());
            }
            // Related titles and choices are found by model, so a model has one resource in a panel.
            let (model, model_name) = resource.model();
            if !models.insert(model) {
                return fail(format!(
                    "two resources use the model `{model_name}`; a model has one resource in a panel."
                ));
            }
            registered.insert(slug, model);
        }
        if self.stray_cluster_section.is_some() {
            return fail(
                "`cluster_section(..)` was called outside a menu cluster; call `.cluster(slug, label, icon)` first \
                 and place `.cluster_section(..)` before the next `.navigation_group(..)`."
                    .into(),
            );
        }
        let mut cluster_slugs = HashSet::new();
        for cluster in self.clusters() {
            let slug = cluster.slug.as_str();
            let call = match cluster.layout {
                Some(ClusterLayout::Tabs) => "tabs",
                None => "cluster",
            };
            if matches!(slug, "profile" | "login" | "logout") || slug.starts_with('_') {
                return fail(format!(
                    "cluster slug `{slug}` is reserved (`profile`, `login`, `logout`, or starting with `_`); \
                     choose another slug."
                ));
            }
            if !valid_slug(slug) {
                return fail(format!(
                    "cluster slug `{slug}` must use lowercase letters, digits and `-` without leading `-`."
                ));
            }
            if !cluster_slugs.insert(slug) {
                return fail(format!(
                    "two clusters use the slug `{slug}`; give each cluster a unique slug."
                ));
            }
            if slugs.contains(slug) {
                return fail(format!(
                    "cluster slug `{slug}` collides with resource `{slug}`; rename the cluster or resource slug."
                ));
            }
            if cluster.label.trim().is_empty() {
                return fail(format!(
                    "cluster `{slug}` label cannot be empty; pass a non-empty label to `.{call}(..)`."
                ));
            }
            if cluster.members().next().is_none() {
                return fail(format!(
                    "cluster `{slug}` has no resource; add at least one `.resource::<R>()` after `.{call}(..)`."
                ));
            }
            for section in &cluster.sections {
                if let Some(label) = &section.label
                    && label.trim().is_empty()
                {
                    return fail(format!(
                        "cluster `{slug}` has a `cluster_section(..)` with an empty label; pass a non-empty label \
                         or remove `.cluster_section(..)`."
                    ));
                }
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
            check_form(
                slug,
                resource.user_type(),
                Some(resource.key_column()),
                resource.model().0 == resource.user_type().0,
                true,
                &form,
            )
            .or_else(fail)?;
            let infolist = resource.infolist();
            for column in &table.columns {
                if matches!(column.schema.kind, ColumnKind::Image { .. }) {
                    check_image_source(slug, "table column", &column.schema.name, &form).or_else(fail)?;
                }
            }
            let mut entry_names = HashSet::new();
            let app_names: HashSet<&str> = infolist
                .entries
                .iter()
                .filter(|entry| entry.props.is_some())
                .map(|entry| entry.schema.name.as_str())
                .collect();
            for entry in &infolist.entries {
                let name = entry.schema.name.as_str();
                if !entry_names.insert(name) && app_names.contains(name) {
                    return fail(format!(
                        "`{slug}` infolist: two entries use the name `{name}`; give the app entry another \
                         `.name(..)`."
                    ));
                }
                let same_name = |other: &&EntrySpec| other.schema.name == name;
                if entry.display.is_some() && infolist.entries.iter().filter(same_name).count() > 1 {
                    return fail(format!(
                        "`{slug}` infolist: `{name}` uses `.display(..)`, so no other entry or fact may show that column; \
                         make the other one from another column."
                    ));
                }
                if entry.display.is_some() && entry.relation.is_some() {
                    return fail(format!(
                        "`{slug}` infolist: text entry `{name}` uses both `.display(..)` and `.relationship(..)`; remove \
                         one of them."
                    ));
                }
                if entry.related.is_some() && matches!(entry.schema.kind, EntryKind::Image { .. }) {
                    return fail(format!(
                        "`{slug}` infolist: image entry `{name}` is in a section of a related record, which takes every \
                         entry but an image."
                    ));
                }
                if let EntryKind::App { component } = &entry.schema.kind {
                    if !valid_component(component) {
                        return fail(format!("`{slug}` infolist: {}.", component_error(component)));
                    }
                    if !valid_field_name(name) {
                        return fail(format!(
                            "`{slug}` infolist: app entry name `{name}` must use letters, digits, `_` and `.`."
                        ));
                    }
                    if entry
                        .schema
                        .label
                        .as_deref()
                        .is_some_and(|label| label.trim().is_empty())
                    {
                        return fail(format!(
                            "`{slug}` infolist: app entry `{name}` has an empty label; leave `.label(..)` out."
                        ));
                    }
                }
                if let Some(props) = &entry.props
                    && props.user.0 != resource.user_type().0
                {
                    return fail(format!(
                        "`{slug}` infolist: the props of app entry `{name}` take the user `{}`, but the panel's is `{}`.",
                        props.user.1,
                        resource.user_type().1
                    ));
                }
                if matches!(entry.schema.kind, EntryKind::Image { .. }) {
                    check_image_source(slug, "infolist entry", &entry.schema.name, &form).or_else(fail)?;
                }
                if let EntryKind::Text { link: Some(link), .. } = &entry.schema.kind
                    && entry.url.is_none()
                {
                    let option = link_option(*link);
                    return fail(format!(
                        "`{slug}` infolist: text entry `{}` uses `{option}` without `.url(..)`; add \
                         `.url(|record| ...)` or remove `{option}`.",
                        entry.schema.name
                    ));
                }
            }
            let facts = &infolist.schema.facts;
            if !facts.is_empty() && !(3..=5).contains(&facts.len()) {
                return fail(format!(
                    "`{slug}` infolist: facts([..]) takes 3 to 5 values, not {}.",
                    facts.len()
                ));
            }
            for entry in infolist.entries.iter().map(|entry| &entry.schema).chain(facts) {
                if let EntryKind::Date { format, lunar, part } = entry.kind {
                    check_date_part(&format!("`{slug}` infolist"), "entry", &entry.name, format, lunar, part)
                        .or_else(fail)?;
                }
            }
            if let Some(fact) = facts.iter().find(|fact| {
                matches!(
                    fact.kind,
                    EntryKind::Image { .. } | EntryKind::Json { .. } | EntryKind::App { .. }
                )
            }) {
                return fail(format!(
                    "`{slug}` infolist: fact `{}` must be a text, number, money, badge, boolean or date entry.",
                    fact.name
                ));
            }
            if let Some(columns) = infolist.schema.columns
                && !(1..=3).contains(&columns)
            {
                return fail(format!("`{slug}` infolist: columns({columns}) must be 1, 2 or 3."));
            }
            for (index, section) in infolist.schema.sections.iter().enumerate() {
                if section.entries.is_empty() {
                    return fail(format!("`{slug}` infolist: section {} has no entry.", index + 1));
                }
                if let Some(columns) = section.columns
                    && !(1..=3).contains(&columns)
                {
                    return fail(format!(
                        "`{slug}` infolist: section {} columns({columns}) must be 1, 2 or 3.",
                        index + 1
                    ));
                }
            }
            for section in &infolist.sections {
                if let Some(SecondLine::Related { link, .. }) = &section.lead {
                    check_relation(slug, link, &models).or_else(fail)?;
                }
                if section.lead.is_some() && section.related.is_none() {
                    return fail(format!(
                        "`{slug}` infolist: a section uses `.lead(..)` or `.lead_related(..)` without `InfolistSection::related(..)`; its name \
                         comes from the related record."
                    ));
                }
            }
            if table.schema.actions.contains(&RowAction::View) && infolist.is_empty() {
                return fail(format!(
                    "`{slug}` table uses `ViewAction`, but the resource has no infolist. Implement `fn infolist` \
                     with at least one entry."
                ));
            }
            if table.schema.quick_view && infolist.is_empty() {
                return fail(format!(
                    "Resource `{slug}` enables Table::quick_view() but declares no infolist()"
                ));
            }
            if resource.soft_delete_column().is_none() {
                for (present, name) in [
                    (table.schema.actions.contains(&RowAction::Restore), "RestoreAction"),
                    (
                        table.schema.actions.contains(&RowAction::ForceDelete),
                        "ForceDeleteAction",
                    ),
                    (
                        table.schema.bulk_actions.contains(&BulkAction::BulkRestore),
                        "BulkRestoreAction",
                    ),
                    (
                        table.schema.bulk_actions.contains(&BulkAction::BulkForceDelete),
                        "BulkForceDeleteAction",
                    ),
                ] {
                    if present {
                        return fail(format!(
                            "`{slug}` table uses `{name}`, but the resource has no soft-delete column. Implement \
                             `fn soft_delete_column` returning `Some(Model::deleted_at)`."
                        ));
                    }
                }
            }
            for column in &table.columns {
                if column.schema.searchable && !crate::search::sql::plain_identifier(column.source) {
                    return fail(format!(
                        "`{slug}` table: the searchable column `{}` must have a plain name (letters, digits, `_`).",
                        column.source
                    ));
                }
                check_relation_column(&format!("`{slug}` table"), column).or_else(fail)?;
            }
            check_table_search(&format!("`{slug}` table"), &table).or_else(fail)?;
            check_column_limits(&format!("`{slug}` table"), &table.columns).or_else(fail)?;
            check_masked_table(&format!("`{slug}` table"), &table).or_else(fail)?;
            check_summary_columns(
                &format!("`{slug}` table"),
                Some(resource.key_column()),
                resource.model().0 == resource.user_type().0,
                &table.columns,
            )
            .or_else(fail)?;
            check_editable_columns(
                slug,
                resource.key_column(),
                resource.model().0 == resource.user_type().0,
                &table,
                &form,
            )
            .or_else(fail)?;
            check_filter_defaults(&format!("`{slug}` table"), &table.filters).or_else(fail)?;
            check_advanced_filters(&format!("`{slug}` table"), slug, &table, &models).or_else(fail)?;
            check_empty_action(&format!("`{slug}` table"), &table).or_else(fail)?;
            check_table_customizable(&format!("`{slug}` table"), &table).or_else(fail)?;
            check_table_shortcuts(
                &format!("`{slug}` table"),
                resource.user_type(),
                self.has_saved_views(),
                &table,
            )
            .or_else(fail)?;
            for relation in &resource.title_relations() {
                check_relation(slug, relation, &models).or_else(fail)?;
            }
            let relations = table
                .columns
                .iter()
                .flat_map(ColumnSpec::relations)
                .chain(table.filters.iter().filter_map(|f| f.relation.as_ref()))
                .chain(form.fields.iter().filter_map(|f| f.relation.as_ref()))
                .chain(infolist.entries.iter().filter_map(|e| e.relation.as_ref()))
                .chain(infolist.entries.iter().filter_map(|e| e.related.as_ref()));
            for relation in relations {
                check_relation(slug, relation, &models).or_else(fail)?;
            }
            let global_search_columns = resource.globally_searchable_columns();
            check_global_search_columns(slug, &global_search_columns).or_else(fail)?;
            check_global_search_vn_id(slug, &global_search_columns, &table, &form).or_else(fail)?;
            let actions = resource.action_checks();
            check_actions(slug, resource.user_type(), &actions, &models).or_else(fail)?;
            let relation_managers = resource.relation_checks();
            check_relation_managers(
                slug,
                resource.user_type(),
                &infolist,
                &relation_managers,
                &resource.app_relation_checks(),
                &registered,
                &models,
            )
            .or_else(fail)?;
            check_reorder(&format!("`{slug}` table"), resource.user_type(), &table).or_else(fail)?;
            check_csv(slug, resource.model(), resource.user_type(), &table, &form).or_else(fail)?;
            if table.csv_import.is_some() && !resource.transactional() {
                return fail(format!(
                    "`{slug}` table: `import_csv(..)` keeps every row or none, which needs a transaction, but the \
                     resource sets `TRANSACTIONAL = false`. Remove one of them."
                ));
            }
        }
        if self.home.is_some() && !self.widgets.is_empty() {
            return fail(
                "`home(..)` replaces the dashboard, so its widgets would never show; remove one of them.".into(),
            );
        }
        let mut widgets: HashSet<String> = HashSet::new();
        for widget in &self.widgets {
            let id = widget.0.id();
            if !valid_slug(id) {
                return fail(format!("widget id `{id}` must use lowercase letters, digits and `-`."));
            }
            if !widgets.insert(id.to_owned()) {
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
            for relation in widget.0.columns().iter().flat_map(ColumnSpec::relations) {
                check_relation(&format!("widget {id}"), relation, &models).or_else(fail)?;
            }
            check_column_limits(&format!("widget `{id}`"), widget.0.columns()).or_else(fail)?;
            check_masked_columns(&format!("widget `{id}`"), widget.0.columns()).or_else(fail)?;
            check_no_editable_columns(&format!("widget `{id}`"), widget.0.columns()).or_else(fail)?;
            check_no_summary_columns(&format!("widget `{id}`"), widget.0.columns()).or_else(fail)?;
            widget.0.check().or_else(fail)?;
        }
        check_custom_pages(self, &slugs, &cluster_slugs, &registered, &models, &mut widgets).or_else(fail)?;
        for resource in self.resources() {
            let table = resource.table();
            resource.check_list_kpis(&table, &mut widgets).or_else(fail)?;
        }
        if let Some(period) = &self.dashboard_period {
            period.check().or_else(fail)?;
        }
        Ok(())
    }
}

fn check_form(
    slug: &str,
    resource_user: (std::any::TypeId, &'static str),
    primary_key: Option<&str>,
    is_user_model: bool,
    allow_options_using: bool,
    form: &FormSpec,
) -> Result<(), String> {
    if let Some(columns) = form.schema.columns
        && !(1..=4).contains(&columns)
    {
        return Err(format!("`{slug}` form: columns({columns}) must be 1, 2, 3 or 4."));
    }
    if !form.schema.sections.is_empty() && !form.schema.tabs.is_empty() {
        return Err(format!(
            "`{slug}` form: cannot mix top-level sections/fields with `tabs(..)`. Put every section inside a `Tab`."
        ));
    }
    for (index, section) in form.schema.sections.iter().enumerate() {
        check_form_section(slug, &format!("section {}", index + 1), section)?;
    }
    let mut tab_ids = HashSet::new();
    for tab in &form.schema.tabs {
        if !valid_slug(&tab.id) {
            return Err(format!(
                "`{slug}` form: tab id `{}` must use lowercase letters, digits and `-`.",
                tab.id
            ));
        }
        if !tab_ids.insert(tab.id.as_str()) {
            return Err(format!("`{slug}` form: two tabs use the id `{}`.", tab.id));
        }
        if tab.label.trim().is_empty() {
            return Err(format!("`{slug}` form: tab `{}` label cannot be empty.", tab.id));
        }
        if tab.sections.is_empty() {
            return Err(format!("`{slug}` form: tab `{}` has no section.", tab.id));
        }
        for (index, section) in tab.sections.iter().enumerate() {
            check_form_section(slug, &format!("tab `{}` section {}", tab.id, index + 1), section)?;
        }
    }
    let where_form = format!("`{slug}` form");
    let mut seen_fields = HashSet::new();
    for field in &form.fields {
        let name = field.schema.name.as_str();
        if name == "_expected_version" {
            return Err(format!(
                "{where_form}: field `_expected_version` is reserved for optimistic concurrency checks; rename the field."
            ));
        }
        if !seen_fields.insert(name) {
            return Err(format!("{where_form}: duplicate field `{name}`."));
        }
        check_field(
            &where_form,
            resource_user,
            primary_key,
            is_user_model,
            allow_options_using,
            field,
            0,
        )?;
    }
    check_field_conditions(&where_form, &form.fields, &[])?;
    check_depends_on(&where_form, &form.fields)?;
    Ok(())
}

fn check_form_section(slug: &str, where_sec: &str, section: &SchemaSection) -> Result<(), String> {
    if let Some(columns) = section.columns
        && !(1..=4).contains(&columns)
    {
        return Err(format!(
            "`{slug}` form: {where_sec} columns({columns}) must be 1, 2, 3 or 4."
        ));
    }
    if section.fields.is_empty() && section.items.is_empty() {
        return Err(format!("`{slug}` form: {where_sec} has no field."));
    }
    for (index, item) in section.items.iter().enumerate() {
        let SectionItem::Fieldset(fieldset) = item else {
            continue;
        };
        if fieldset.title.trim().is_empty() {
            return Err(format!(
                "`{slug}` form: {where_sec} fieldset {} title cannot be empty.",
                index + 1
            ));
        }
        if let Some(columns) = fieldset.columns
            && !(1..=4).contains(&columns)
        {
            return Err(format!(
                "`{slug}` form: {where_sec} fieldset `{}` columns({columns}) must be 1, 2, 3 or 4.",
                fieldset.title
            ));
        }
        if fieldset.fields.is_empty() {
            return Err(format!(
                "`{slug}` form: {where_sec} fieldset `{}` has no field.",
                fieldset.title
            ));
        }
    }
    Ok(())
}

fn check_file_upload(
    where_form: &str,
    name: &str,
    image: bool,
    multiple: bool,
    max_files: Option<u8>,
    max_kb: u32,
    accept: &[String],
) -> Result<(), String> {
    if !(1..=MAX_KB).contains(&max_kb) {
        return Err(format!(
            "{where_form}: field `{name}` max_kb({max_kb}) must be 1 to {MAX_KB}."
        ));
    }
    if let Some(max_files) = max_files {
        if !multiple {
            return Err(format!(
                "{where_form}: field `{name}` has max_files without multiple(); add `.multiple()`."
            ));
        }
        if !(1..=20).contains(&max_files) {
            return Err(format!(
                "{where_form}: field `{name}` max_files({max_files}) must be 1 to 20."
            ));
        }
    }
    if accept.is_empty() {
        return Err(format!(
            "{where_form}: field `{name}` accepts no type; add `.image()` or `.accepted_types([..])`."
        ));
    }
    for mime in accept {
        if let Some(why) = refused_type(mime) {
            return Err(format!("{where_form}: field `{name}` accepted_types: {why}."));
        }
        if image && !RASTER_IMAGES.contains(&mime.as_str()) {
            return Err(format!(
                "{where_form}: field `{name}` is image() but accepts `{mime}`; an image field takes only {}.",
                RASTER_IMAGES.join(", ")
            ));
        }
    }
    Ok(())
}

/// The builder method behind a link that needs an address.
fn link_option(link: TextLink) -> &'static str {
    match link {
        TextLink::External => ".external_url()",
        TextLink::Page | TextLink::Download => ".download()",
    }
}

/// An image column or entry shows the files of the form's `FileUpload` field of the same name.
fn check_image_source(slug: &str, what: &str, name: &str, form: &FormSpec) -> Result<(), String> {
    if form
        .fields
        .iter()
        .any(|field| field.schema.name == name && field.upload.is_some())
    {
        return Ok(());
    }
    Err(format!(
        "`{slug}` {what} `{name}` shows the files of a `FileUpload` field, but the form has no `FileUpload` field \
         `{name}`; add `FileUpload::make(..)` for that column to the form."
    ))
}

#[allow(clippy::too_many_arguments)]
fn check_field(
    where_form: &str,
    resource_user: (std::any::TypeId, &'static str),
    primary_key: Option<&str>,
    is_user_model: bool,
    allow_options_using: bool,
    field: &FieldSpec,
    repeater_depth: u8,
) -> Result<(), String> {
    let name = &field.schema.name;
    if field.schema.keep_on_create_another
        && (field.upload.is_some()
            || matches!(field.schema.kind, FieldKind::FileUpload { .. })
            || sensitive_fields::reason(name, false, primary_key.is_some_and(|pk| pk == name), is_user_model).is_some())
    {
        return Err(format!(
            "{where_form}: Field `{name}` cannot use keep_on_create_another()."
        ));
    }
    if let Some(FieldSpan::Columns(cols)) = field.schema.span
        && !(1..=4).contains(&cols)
    {
        return Err(format!(
            "{where_form}: field `{name}` column_span({cols}) must be 1, 2, 3 or 4."
        ));
    }
    if let FieldKind::FileUpload {
        image,
        multiple,
        max_files,
        max_kb,
        accept,
        ..
    } = &field.schema.kind
    {
        check_file_upload(where_form, name, *image, *multiple, *max_files, *max_kb, accept)?;
        if let Some(directory) = field.upload.as_ref().and_then(|upload| upload.directory.as_deref())
            && !valid_directory(directory)
        {
            return Err(format!(
                "{where_form}: field `{name}` directory(\"{directory}\") must be lowercase letters, digits, `-`, `_` \
                 and single `/`, such as `products/covers`."
            ));
        }
    }
    match &field.schema.kind {
        FieldKind::Text {
            vn_format,
            phone_e164: true,
            ..
        } if !matches!(vn_format, Some(VnTextFormat::Phone | VnTextFormat::PhoneWithLandline)) => {
            return Err(format!(
                "{where_form}: text field `{name}` uses `.vn_phone_e164()` without `.vn_phone()` or `.vn_phone_with_landline()`; add `.vn_phone()` or remove `.vn_phone_e164()`."
            ));
        }
        FieldKind::Select {
            options,
            options_from_server,
            depends_on,
            ..
        } => {
            check_server_options(
                where_form,
                "select",
                name,
                resource_user,
                allow_options_using,
                field,
                options.is_some(),
                *options_from_server,
                depends_on,
            )?;
        }
        FieldKind::MultiSelect {
            options,
            min_items,
            max_items,
            options_from_server,
            depends_on,
            ..
        } => {
            check_server_options(
                where_form,
                "multi_select",
                name,
                resource_user,
                allow_options_using,
                field,
                options.is_some(),
                *options_from_server,
                depends_on,
            )?;
            if field.relation.is_none() && !options_from_server && options.as_ref().is_none_or(Vec::is_empty) {
                return Err(format!(
                    "{where_form}: multi_select `{name}` needs static `options(..)`, `options_using(..)`, or a relationship."
                ));
            }
            check_item_bounds(where_form, name, *min_items, *max_items)?;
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
                    "{where_form}: checkbox_list `{name}` needs at least one option."
                ));
            }
            if let Some(cols) = columns
                && !(1..=3).contains(cols)
            {
                return Err(format!(
                    "{where_form}: checkbox_list `{name}` columns({cols}) must be 1, 2 or 3."
                ));
            }
            check_item_bounds(where_form, name, *min_items, *max_items)?;
        }
        FieldKind::Radio {
            options,
            cards,
            buttons,
        } => {
            if *cards && *buttons {
                return Err(format!(
                    "{where_form}: Radio `{name}` cannot enable both cards() and buttons()."
                ));
            }
            if *buttons && (options.is_empty() || options.len() > 6) {
                return Err(format!(
                    "{where_form}: Radio `{name}` with buttons() supports 1 to 6 options (got {}); use Select or standard Radio for larger lists.",
                    options.len()
                ));
            }
            if options.is_empty() {
                return Err(format!("{where_form}: radio `{name}` needs at least one option."));
            }
        }
        FieldKind::Tags {
            max_items,
            max_tag_length,
            ..
        } => {
            check_item_bounds(where_form, name, None, *max_items)?;
            if let Some(max_len) = max_tag_length
                && *max_len == 0
            {
                return Err(format!(
                    "{where_form}: tags `{name}` max_tag_length must be at least 1."
                ));
            }
        }
        FieldKind::Json { rows } => {
            check_json_field(where_form, field, *rows)?;
        }
        FieldKind::Repeater(rep) => {
            check_repeater(
                where_form,
                resource_user,
                allow_options_using,
                field,
                rep,
                repeater_depth + 1,
            )?;
        }
        _ => {}
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn check_server_options(
    where_form: &str,
    kind: &str,
    name: &str,
    resource_user: (std::any::TypeId, &'static str),
    allow_options_using: bool,
    field: &FieldSpec,
    has_static_options: bool,
    options_from_server: bool,
    depends_on: &[String],
) -> Result<(), String> {
    if options_from_server {
        if !allow_options_using {
            return Err(format!(
                "{where_form}: {kind} `{name}` uses `options_using(..)`, which is not allowed in a `RelationManager` \
                 form; use static `.options(..)` or edit on the resource's own form."
            ));
        }
        if field.relation.is_some() || field.join.is_some() {
            return Err(format!(
                "{where_form}: {kind} `{name}` cannot combine `options_using(..)` with a relationship; remove \
                 `.relationship(..)` / `belongs_to_many` or `.options_using(..)`."
            ));
        }
        if has_static_options {
            return Err(format!(
                "{where_form}: {kind} `{name}` cannot combine `options_using(..)` with static `.options(..)`; \
                 remove one of them."
            ));
        }
        if let Some(provider) = &field.options_provider
            && provider.user_type.0 != resource_user.0
        {
            return Err(format!(
                "{where_form}: {kind} `{name}` `options_using(..)` user type `{}` does not match resource user `{}`; \
                 accept `OptionsContext<{}>`.",
                provider.user_type.1, resource_user.1, resource_user.1
            ));
        }
    } else if !depends_on.is_empty() {
        return Err(format!(
            "{where_form}: {kind} `{name}` uses `depends_on(..)` without `options_using(..)`; add \
             `.options_using(..)` or remove `.depends_on(..)`."
        ));
    }
    Ok(())
}

fn check_repeater(
    where_form: &str,
    resource_user: (std::any::TypeId, &'static str),
    allow_options_using: bool,
    field: &FieldSpec,
    rep: &RepeaterField,
    depth: u8,
) -> Result<(), String> {
    let name = &field.schema.name;
    let scope = format!("{where_form} repeater `{name}`");
    if depth > 2 {
        return Err(format!(
            "{scope}: repeaters can be nested at most 2 levels deep; remove the inner `Repeater`."
        ));
    }
    if field.repeater_fields.is_empty() || field.repeater_fields.len() > 30 {
        return Err(format!(
            "{scope}: must declare between 1 and 30 sub-fields (got {}).",
            field.repeater_fields.len()
        ));
    }
    if let Some(cols) = rep.columns
        && !(1..=4).contains(&cols)
    {
        return Err(format!("{scope}: columns({cols}) must be 1, 2, 3 or 4."));
    }
    let grid_cols = rep.columns.unwrap_or(1);
    if let Some(min) = rep.min_items
        && min > 200
    {
        return Err(format!("{scope}: min_items({min}) must be between 0 and 200."));
    }
    if let Some(max) = rep.max_items
        && !(1..=200).contains(&max)
    {
        return Err(format!("{scope}: max_items({max}) must be between 1 and 200."));
    }
    if let (Some(min), Some(max)) = (rep.min_items, rep.max_items)
        && min > max
    {
        return Err(format!("{scope}: min_items({min}) cannot exceed max_items({max})."));
    }
    if let Some(key) = &rep.item_key
        && !valid_field_name(key)
    {
        return Err(format!(
            "{scope}: item_key `{key}` must be a valid field name (letters, digits, `_`, `.`)."
        ));
    }
    if let Some(lock) = &rep.lock_field
        && !valid_field_name(lock)
    {
        return Err(format!(
            "{scope}: lock_field `{lock}` must be a valid field name (letters, digits, `_`, `.`)."
        ));
    }
    if let (Some(key), Some(lock)) = (&rep.item_key, &rep.lock_field)
        && key == lock
    {
        return Err(format!(
            "{scope}: item_key and lock_field cannot share the same name `{key}`."
        ));
    }
    if let (None, Some(lock)) = (&rep.item_key, &rep.lock_field) {
        return Err(format!(
            "{scope}: lock_field `{lock}` needs item_key: without a key the server cannot tell a stored item from a new one, so a locked item could never be kept."
        ));
    }

    let mut seen_sub = HashSet::new();
    for sub in &field.repeater_fields {
        let sub_name = sub.schema.name.as_str();
        if !valid_field_name(sub_name) {
            return Err(format!(
                "{scope}: sub-field `{sub_name}` must be a valid field name (letters, digits, `_`, `.`)."
            ));
        }
        if !seen_sub.insert(sub_name) {
            return Err(format!("{scope}: duplicate sub-field `{sub_name}`."));
        }
        if rep.item_key.as_deref() == Some(sub_name) {
            return Err(format!(
                "{scope}: sub-field `{sub_name}` collides with `item_key(\"{sub_name}\")`; rename one of them."
            ));
        }
        if rep.lock_field.as_deref() == Some(sub_name) {
            return Err(format!(
                "{scope}: sub-field `{sub_name}` collides with `lock_field(\"{sub_name}\")`; rename one of them."
            ));
        }
        match &sub.schema.kind {
            FieldKind::FileUpload { .. } => {
                return Err(format!(
                    "{scope}: sub-field `{sub_name}` is a `FileUpload`, which is not allowed inside a `Repeater`."
                ));
            }
            FieldKind::Json { .. } => {
                return Err(format!(
                    "{scope}: sub-field `{sub_name}` is a `JsonInput`, which is not allowed inside a `Repeater`."
                ));
            }
            FieldKind::Select {
                options,
                options_from_server,
                ..
            } if !options_from_server && (sub.relation.is_some() || options.is_none()) => {
                return Err(format!(
                    "{scope}: sub-field `{sub_name}` is a relationship `Select`, which is not allowed inside a \
                     `Repeater`; use static `.options(..)` or `.options_using(..)`."
                ));
            }
            FieldKind::MultiSelect {
                options,
                options_from_server,
                ..
            } if !options_from_server && (sub.relation.is_some() || sub.join.is_some() || options.is_none()) => {
                return Err(format!(
                    "{scope}: sub-field `{sub_name}` is a relationship `MultiSelect`, which is not allowed inside a \
                     `Repeater`; use static `.options(..)` or `.options_using(..)`."
                ));
            }
            _ => {}
        }
        if let Some(FieldSpan::Columns(span_cols)) = sub.schema.span
            && (span_cols == 0 || span_cols > grid_cols)
        {
            return Err(format!(
                "{scope}: sub-field `{sub_name}` column_span({span_cols}) exceeds repeater columns({grid_cols})."
            ));
        }
        check_field(&scope, resource_user, None, false, allow_options_using, sub, depth)?;
    }

    if let Some(item_label) = &rep.item_label {
        let Some(label_field) = field.repeater_fields.iter().find(|sub| sub.schema.name == *item_label) else {
            return Err(format!(
                "{scope}: item_label `{item_label}` is not a declared sub-field of this repeater."
            ));
        };
        if matches!(label_field.schema.kind, FieldKind::Repeater(_)) {
            return Err(format!(
                "{scope}: item_label `{item_label}` cannot point to a nested `Repeater`; pick a scalar sub-field."
            ));
        }
    }

    let mut extra_targets = Vec::new();
    if let Some(key) = rep.item_key.as_deref() {
        extra_targets.push((key, ExpectedConditionType::String));
    }
    if let Some(lock) = rep.lock_field.as_deref() {
        extra_targets.push((lock, ExpectedConditionType::Bool));
    }
    check_field_conditions(&scope, &field.repeater_fields, &extra_targets)?;
    check_depends_on(&scope, &field.repeater_fields)?;
    Ok(())
}

fn check_depends_on(where_scope: &str, fields: &[FieldSpec]) -> Result<(), String> {
    let by_name: HashSet<&str> = fields.iter().map(|field| field.schema.name.as_str()).collect();
    for field in fields {
        let depends_on = match &field.schema.kind {
            FieldKind::Select { depends_on, .. } | FieldKind::MultiSelect { depends_on, .. } => depends_on,
            _ => continue,
        };
        if depends_on.is_empty() {
            continue;
        }
        let name = field.schema.name.as_str();
        if depends_on.len() > 10 {
            return Err(format!(
                "{where_scope}: field `{name}` `depends_on(..)` may list at most 10 fields (got {}).",
                depends_on.len()
            ));
        }
        let mut seen = HashSet::new();
        for dep in depends_on {
            if dep == name {
                return Err(format!(
                    "{where_scope}: field `{name}` `depends_on(..)` cannot target itself; list another field in the same scope."
                ));
            }
            if !seen.insert(dep.as_str()) {
                return Err(format!(
                    "{where_scope}: field `{name}` `depends_on(..)` lists `{dep}` more than once; remove duplicate names."
                ));
            }
            if !by_name.contains(dep.as_str()) {
                return Err(format!(
                    "{where_scope}: field `{name}` `depends_on(..)` targets `{dep}`, which is not a field in this scope. \
                     Add `{dep}` to the same scope or fix `depends_on(..)`."
                ));
            }
        }
    }
    Ok(())
}

fn check_table_search(where_table: &str, table: &TableSpec) -> Result<(), String> {
    if let Some(text) = &table.schema.search_placeholder {
        if text.trim().is_empty() || text.chars().count() > 100 {
            return Err(format!(
                "{where_table}: search_placeholder must be 1 to 100 characters."
            ));
        }
        if table.search.is_none() && !table.columns.iter().any(|column| column.schema.searchable) {
            return Err(format!(
                "{where_table}: search_placeholder needs a search box; mark a column `.searchable()` or call \
                 `.search_using(..)`."
            ));
        }
    }
    if table.search.is_none() {
        return Ok(());
    }
    match table.columns.iter().find(|column| column.schema.searchable) {
        Some(column) => Err(format!(
            "{where_table}: `.search_using(..)` replaces the search of the columns, so `.searchable()` on column \
             `{}` would do nothing; remove one of them.",
            column.schema.name
        )),
        None => Ok(()),
    }
}

/// `.date_only()` and `.time_only()` choose a part of a timestamp: a plain date has one part, and a lunar date needs the
/// date.
fn check_date_part(
    place: &str,
    node: &str,
    name: &str,
    format: DateFormat,
    lunar: bool,
    part: Option<DatePart>,
) -> Result<(), String> {
    let option = match part {
        None => return Ok(()),
        Some(DatePart::Date) => ".date_only()",
        Some(DatePart::Time) => ".time_only()",
    };
    if format == DateFormat::Date {
        return Err(format!(
            "{place}: date {node} `{name}` holds a date without a time, so `{option}` does nothing; remove it."
        ));
    }
    if lunar && part == Some(DatePart::Time) {
        return Err(format!(
            "{place}: date {node} `{name}` uses `.lunar()` with `.time_only()`, which shows no date; remove one of them."
        ));
    }
    Ok(())
}

fn check_column_limits(where_table: &str, columns: &[ColumnSpec]) -> Result<(), String> {
    if let Some(column) = columns.iter().skip(1).find(|column| column.tile.is_some()) {
        return Err(format!(
            "{where_table}: `.tile(..)` on column `{}` belongs on the first column of the table.",
            column.schema.name
        ));
    }
    for column in columns {
        if let ColumnKind::Date { format, lunar, part } = column.schema.kind {
            check_date_part(where_table, "column", &column.schema.name, format, lunar, part)?;
        }
        if matches!(column.schema.kind, ColumnKind::Text { month: true, .. })
            && (column.relation.is_some() || column.editable || column.mask.is_some())
        {
            return Err(format!(
                "{where_table}: column `{}` with `.month()` cannot also use `.relationship(..)`, `.editable()` or \
                 `.mask*(..)`.",
                column.schema.name
            ));
        }
        if let ColumnKind::Text {
            limit,
            lines,
            min_width,
            link,
            ..
        } = column.schema.kind
        {
            if let Some(limit) = limit
                && !(1..=500).contains(&limit)
            {
                return Err(format!(
                    "{where_table}: text column `{}` limit({limit}) must be between 1 and 500.",
                    column.schema.name
                ));
            }
            if let Some(lines) = lines
                && !(2..=4).contains(&lines)
            {
                return Err(format!(
                    "{where_table}: text column `{}` lines({lines}) must be between 2 and 4.",
                    column.schema.name
                ));
            }
            if let Some(pixels) = min_width
                && !(80..=600).contains(&pixels)
            {
                return Err(format!(
                    "{where_table}: text column `{}` min_width({pixels}) must be between 80 and 600.",
                    column.schema.name
                ));
            }
            if let Some(link) = &link
                && column.url.is_none()
            {
                let option = link_option(*link);
                return Err(format!(
                    "{where_table}: text column `{}` uses `{option}` without `.url(..)`; add `.url(|record| ...)` or \
                     remove `{option}`.",
                    column.schema.name
                ));
            }
        }
    }
    Ok(())
}

fn check_masked_columns(where_table: &str, columns: &[ColumnSpec]) -> Result<(), String> {
    for column in columns {
        let Some(mode) = column.mask else {
            continue;
        };
        let name = column.schema.name.as_str();
        if matches!(column.schema.kind, ColumnKind::Text { copyable: true, .. }) {
            return Err(format!(
                "{where_table}: masked text column `{name}` cannot use `.copyable()`; remove `.copyable()`."
            ));
        }
        if column.editable {
            return Err(format!(
                "{where_table}: masked text column `{name}` cannot use `.editable()`; edit sensitive values on the resource form."
            ));
        }
        if mode == MaskMode::VnId {
            if column.schema.searchable {
                return Err(format!(
                    "{where_table}: `.mask_vn_id()` column `{name}` cannot use `.searchable()` because searching leaks personal ID digits."
                ));
            }
            if column.schema.sortable {
                return Err(format!(
                    "{where_table}: `.mask_vn_id()` column `{name}` cannot use `.sortable()` because sorting leaks personal ID prefixes."
                ));
            }
        }
    }
    Ok(())
}

fn check_masked_table(where_table: &str, table: &TableSpec) -> Result<(), String> {
    check_masked_columns(where_table, &table.columns)?;
    for column in &table.columns {
        if column.mask != Some(MaskMode::VnId) {
            continue;
        }
        let name = column.schema.name.as_str();
        if table.default_sort_column == Some(column.source)
            || table.schema.default_sort.as_ref().is_some_and(|s| s.column == name)
        {
            return Err(format!(
                "{where_table}: `default_sort` cannot target `.mask_vn_id()` column `{name}`."
            ));
        }
        if let Some(tab) = table
            .tabs
            .iter()
            .find(|tab| tab.default_sort_column == Some(column.source))
        {
            return Err(format!(
                "{where_table}: tab `{}` `default_sort` cannot target `.mask_vn_id()` column `{name}`.",
                tab.schema.slug
            ));
        }
        if let Some(filter) = table
            .filters
            .iter()
            .find(|f| f.column == column.source || f.schema.name == name)
        {
            return Err(format!(
                "{where_table}: filter `{}` cannot target `.mask_vn_id()` column `{name}`.",
                filter.schema.name
            ));
        }
        if let Some(adv) = table
            .advanced_filters
            .iter()
            .find(|a| a.column == column.source || a.schema.name == name)
        {
            return Err(format!(
                "{where_table}: advanced filter `{}` cannot target `.mask_vn_id()` column `{name}`.",
                adv.schema.name
            ));
        }
    }
    Ok(())
}

fn check_global_search_vn_id(
    slug: &str,
    columns: &[&'static str],
    table: &TableSpec,
    form: &FormSpec,
) -> Result<(), String> {
    for &col_name in columns {
        let is_masked_id = table
            .columns
            .iter()
            .any(|c| c.source == col_name && c.mask == Some(MaskMode::VnId));
        let is_cccd_field = form.fields.iter().any(|f| {
            f.schema.name == col_name
                && matches!(
                    f.schema.kind,
                    FieldKind::Text {
                        vn_format: Some(VnTextFormat::Cccd),
                        ..
                    }
                )
        });
        if is_masked_id || is_cccd_field {
            return Err(format!(
                "`{slug}` global search: personal ID column `{col_name}` (`mask_vn_id` / `vn_id_card`) cannot be indexed in global search. Remove it from `globally_searchable_columns()`."
            ));
        }
    }
    Ok(())
}

fn check_no_editable_columns(where_table: &str, columns: &[ColumnSpec]) -> Result<(), String> {
    for column in columns {
        if column.editable {
            return Err(format!(
                "{where_table}: column `{}` uses `.editable()`, which is only supported on a resource's main \
                 `table()`; remove `.editable()`.",
                column.schema.name
            ));
        }
    }
    Ok(())
}

fn check_no_summary_columns(where_table: &str, columns: &[ColumnSpec]) -> Result<(), String> {
    for column in columns {
        if !column.schema.summaries().is_empty() {
            return Err(format!(
                "{where_table}: column `{}` declares column summaries, which are only supported on paginated \
                 tables (`Resource::table`, `RelationManager::table`, or `PageTable`); remove `.sum()`/`.avg()`/`.min()`/`.max()`.",
                column.schema.name
            ));
        }
    }
    Ok(())
}

fn check_summary_columns(
    where_table: &str,
    primary_key: Option<&str>,
    is_user_model: bool,
    columns: &[ColumnSpec],
) -> Result<(), String> {
    for column in columns {
        let summaries = column.schema.summaries();
        if summaries.is_empty() {
            continue;
        }
        let name = column.schema.name.as_str();
        if !matches!(column.schema.kind, ColumnKind::Number { .. } | ColumnKind::Money { .. }) {
            return Err(format!(
                "{where_table}: column `{name}` cannot declare column summaries because it is not a numeric or money column."
            ));
        }
        if summaries.len() > 4 {
            return Err(format!(
                "{where_table}: column `{name}` declares {} summary operations; at most 4 (`sum`, `avg`, `min`, `max`).",
                summaries.len()
            ));
        }
        let mut seen = HashSet::new();
        for kind in summaries {
            if !seen.insert(*kind) {
                return Err(format!(
                    "{where_table}: column `{name}` lists duplicate summary operation `{kind:?}`."
                ));
            }
        }
        if column.relation.is_some() {
            return Err(format!(
                "{where_table}: relationship column `{name}` cannot declare column summaries."
            ));
        }
        if !crate::search::sql::plain_identifier(column.source) {
            return Err(format!(
                "{where_table}: summary column `{}` must have a plain identifier name (letters, digits, `_`).",
                column.source
            ));
        }
        if primary_key.is_some_and(|pk| column.source == pk) {
            return Err(format!(
                "{where_table}: primary-key column `{}` cannot declare column summaries.",
                column.source
            ));
        }
        if column.source.ends_with("_id") {
            return Err(format!(
                "{where_table}: foreign-key column `{}` cannot declare column summaries.",
                column.source
            ));
        }
        if let Some(why) = sensitive_fields::reason(
            column.source,
            false,
            primary_key.is_some_and(|pk| column.source == pk),
            is_user_model,
        ) {
            return Err(format!(
                "{where_table}: column `{}` is blocked from column summaries because it is sensitive ({}).",
                column.source,
                why.text(Lang::En)
            ));
        }
    }
    Ok(())
}

fn check_editable_columns(
    slug: &str,
    primary_key: &'static str,
    is_user_model: bool,
    table: &TableSpec,
    form: &FormSpec,
) -> Result<(), String> {
    let where_table = format!("`{slug}` table");
    for column in &table.columns {
        if !column.editable {
            continue;
        }
        let name = column.schema.name.as_str();
        if column.relation.is_some() {
            return Err(format!(
                "{where_table}: relationship column `{name}` cannot use `.editable()`; edit `belongs_to` \
                 relationships on `{slug}` form."
            ));
        }
        if column.url.is_some() || matches!(column.schema.kind, ColumnKind::Text { link: Some(_), .. }) {
            return Err(format!(
                "{where_table}: link column `{name}` cannot combine `.url(..)` with `.editable()`; remove one of them."
            ));
        }
        if column.source == primary_key {
            return Err(format!(
                "{where_table}: primary-key column `{}` cannot use `.editable()`.",
                column.source
            ));
        }
        if column.source.ends_with("_id") {
            return Err(format!(
                "{where_table}: foreign-key column `{}` cannot use `.editable()`; edit relationships on `{slug}` form.",
                column.source
            ));
        }
        if let Some(why) = sensitive_fields::reason(column.source, false, false, is_user_model) {
            return Err(format!(
                "{where_table}: column `{}` is blocked from `.editable()` because it is sensitive ({}).",
                column.source,
                why.text(Lang::En)
            ));
        }
        let Some(field) = form.fields.iter().find(|f| f.schema.name == name) else {
            return Err(format!(
                "{where_table}: editable column `{name}` has no matching field `{name}` in `{slug}` form; add the \
                 field to `Resource::form` or remove `.editable()`."
            ));
        };
        if field.schema.disabled {
            return Err(format!(
                "{where_table}: editable column `{name}` matches a statically `.disabled()` field in `{slug}` form; \
                 remove `.disabled()` or `.editable()`."
            ));
        }
        if field.relation.is_some() || field.join.is_some() {
            return Err(format!(
                "{where_table}: editable column `{name}` matches a relationship field in `{slug}` form; foreign-key \
                 and `belongs_to_many` fields cannot use `.editable()`."
            ));
        }
        match (&column.schema.kind, &field.schema.kind) {
            (ColumnKind::Text { .. }, FieldKind::Text { .. } | FieldKind::Textarea { .. }) => {}
            (ColumnKind::Number { .. }, FieldKind::Number { .. }) => {}
            (ColumnKind::Toggle { .. }, FieldKind::Toggle) => {}
            (
                ColumnKind::Money {
                    currency: col_curr,
                    decimals: col_dec,
                    ..
                },
                FieldKind::Money {
                    currency: fld_curr,
                    decimals: fld_dec,
                    ..
                },
            ) => {
                if col_curr != fld_curr || col_dec.unwrap_or(0) != fld_dec.unwrap_or(0) {
                    return Err(format!(
                        "{where_table}: editable money column `{name}` ({col_curr}, decimals={}) does not match \
                         form `MoneyInput` ({fld_curr}, decimals={}).",
                        col_dec.unwrap_or(0),
                        fld_dec.unwrap_or(0)
                    ));
                }
            }
            (
                ColumnKind::Badge { .. },
                FieldKind::Select {
                    options,
                    options_from_server,
                    ..
                },
            ) => {
                if *options_from_server {
                    return Err(format!(
                        "{where_table}: editable badge column `{name}` cannot pair with a `Select::options_using(..)` \
                         field; use static `.options(..)` on `{slug}` form or remove `.editable()`."
                    ));
                }
                let Some(form_opts) = options.as_ref().filter(|opts| !opts.is_empty()) else {
                    return Err(format!(
                        "{where_table}: editable badge column `{name}` requires static `.options(..)` on the matching \
                         `Select` field in `{slug}` form."
                    ));
                };
                check_editable_badge_options(&where_table, name, column.editable_options.as_deref(), |v| {
                    form_opts.iter().any(|opt| opt.value == v)
                })?;
            }
            (ColumnKind::Badge { .. }, FieldKind::Radio { options, .. }) => {
                if options.is_empty() {
                    return Err(format!(
                        "{where_table}: editable badge column `{name}` requires at least one option on the matching \
                         `Radio` field in `{slug}` form."
                    ));
                }
                check_editable_badge_options(&where_table, name, column.editable_options.as_deref(), |v| {
                    options.iter().any(|opt| opt.value == v)
                })?;
            }
            _ => {
                return Err(format!(
                    "{where_table}: editable column `{name}` is incompatible with form field `{name}` (kind `{}`).",
                    field_kind_name(&field.schema.kind)
                ));
            }
        }
    }
    Ok(())
}

fn check_editable_badge_options(
    where_table: &str,
    name: &str,
    editable_options: Option<&[crate::schema::Choice]>,
    in_form: impl Fn(&str) -> bool,
) -> Result<(), String> {
    let Some(custom) = editable_options else {
        return Ok(());
    };
    if custom.is_empty() {
        return Err(format!(
            "{where_table}: editable badge column `{name}` `editable_options(..)` must list at least one choice."
        ));
    }
    for choice in custom {
        if !in_form(&choice.value) {
            return Err(format!(
                "{where_table}: editable badge column `{name}` `editable_options(..)` value `{}` is not among the \
                 matching form field's static options.",
                choice.value
            ));
        }
    }
    Ok(())
}

fn check_table_customizable(where_table: &str, table: &TableSpec) -> Result<(), String> {
    if !table.customizable {
        if !table.default_hidden.is_empty() {
            return Err(format!(
                "{where_table}: `default_hidden` requires `customizable()` on the same table."
            ));
        }
        if !table.locked_columns.is_empty() {
            return Err(format!(
                "{where_table}: `locked_columns` requires `customizable()` on the same table."
            ));
        }
        return Ok(());
    }
    if table.columns.len() > crate::table_preferences::MAX_COLUMNS {
        return Err(format!(
            "{where_table}: a customizable table may declare at most {} columns (got {}).",
            crate::table_preferences::MAX_COLUMNS,
            table.columns.len()
        ));
    }
    let declared: HashSet<&str> = table.columns.iter().map(|c| c.schema.name.as_str()).collect();
    let mut seen_locked = HashSet::new();
    for name in &table.locked_columns {
        if !seen_locked.insert(name.as_str()) {
            return Err(format!(
                "{where_table}: `locked_columns` lists column `{name}` more than once; remove duplicate names."
            ));
        }
        if !declared.contains(name.as_str()) {
            return Err(format!(
                "{where_table}: `locked_columns` names unknown column `{name}`; declare the column on this table first."
            ));
        }
    }
    let mut seen_hidden = HashSet::new();
    for name in &table.default_hidden {
        if !seen_hidden.insert(name.as_str()) {
            return Err(format!(
                "{where_table}: `default_hidden` lists column `{name}` more than once; remove duplicate names."
            ));
        }
        if !declared.contains(name.as_str()) {
            return Err(format!(
                "{where_table}: `default_hidden` names unknown column `{name}`; declare the column on this table first."
            ));
        }
    }
    let locked = table.resolved_locked_columns();
    let locked_set: HashSet<&str> = locked.iter().map(String::as_str).collect();
    for name in &table.default_hidden {
        if locked_set.contains(name.as_str()) {
            return Err(format!(
                "{where_table}: column `{name}` cannot be both locked and in `default_hidden`."
            ));
        }
    }
    Ok(())
}

fn check_table_shortcuts(
    where_table: &str,
    resource_user: (std::any::TypeId, &'static str),
    panel_has_saved_views: bool,
    table: &TableSpec,
) -> Result<(), String> {
    if table.saved_views && !panel_has_saved_views {
        return Err(format!(
            "{where_table}: enables `.saved_views()`, but the panel did not enable `.saved_views(SavedViews::make())`."
        ));
    }
    if table.tabs.len() > crate::saved_views::MAX_TABS_PER_TABLE {
        return Err(format!(
            "{where_table}: declares {} tabs; at most {} tabs are allowed per table.",
            table.tabs.len(),
            crate::saved_views::MAX_TABS_PER_TABLE
        ));
    }
    let mut seen_slugs = HashSet::new();
    for tab in &table.tabs {
        let slug = tab.schema.slug.as_str();
        if !valid_slug(slug) || slug.len() > 64 {
            return Err(format!(
                "{where_table}: tab slug `{slug}` must use lowercase letters, digits, and `-` (1 to 64 chars)."
            ));
        }
        if !seen_slugs.insert(slug) {
            return Err(format!("{where_table}: two tabs use the slug `{slug}`."));
        }
        if tab.schema.label.trim().is_empty() {
            return Err(format!("{where_table}: tab `{slug}` label cannot be empty."));
        }
        if tab.schema.is_all {
            if tab.query.is_some() {
                return Err(format!(
                    "{where_table}: tab `{slug}` is marked as `all` and must not also declare `.query(..)`."
                ));
            }
        } else {
            let Some(q) = &tab.query else {
                return Err(format!(
                    "{where_table}: tab `{slug}` needs `.query(|q, user| ...)` (or use `TableTab::all(..)` for the unfiltered tab)."
                ));
            };
            if q.user_type.0 != resource_user.0 {
                return Err(format!(
                    "{where_table}: tab `{slug}` `.query(..)` uses user type `{}`, expected `{}`.",
                    q.user_type.1, resource_user.1
                ));
            }
        }
    }
    if let Some(def) = &table.schema.default_tab {
        if table.tabs.is_empty() {
            return Err(format!(
                "{where_table}: `.default_tab(\"{def}\")` requires at least one `.tab(..)` on the same table."
            ));
        }
        if !seen_slugs.contains(def.as_str()) {
            return Err(format!(
                "{where_table}: `default_tab` `{def}` does not match any declared tab on this table."
            ));
        }
    }
    Ok(())
}

fn check_no_table_shortcuts(where_table: &str, table: &TableSpec) -> Result<(), String> {
    if !table.tabs.is_empty() || table.schema.default_tab.is_some() {
        return Err(format!(
            "{where_table}: preset `.tab(..)` shortcuts are only supported on top-level resource list tables."
        ));
    }
    if table.saved_views {
        return Err(format!(
            "{where_table}: `.saved_views()` is only supported on top-level resource list tables."
        ));
    }
    Ok(())
}

fn check_filter_defaults(where_table: &str, filters: &[FilterSpec]) -> Result<(), String> {
    for filter in filters {
        if !crate::search::sql::plain_identifier(filter.column) {
            return Err(format!(
                "{where_table}: filter `{}` column `{}` must have a plain identifier (letters, digits, `_`).",
                filter.schema.name, filter.column
            ));
        }
        match &filter.schema.kind {
            FilterKind::Select {
                options: Some(options),
                default: Some(default),
                ..
            } => {
                if !options.iter().any(|option| option.value == *default) {
                    return Err(format!(
                        "{where_table}: select filter `{}` default `{default}` is not among its static options; pick one of \
                         its declared options or remove `.default(..)`.",
                        filter.schema.name
                    ));
                }
            }
            FilterKind::DateRange {
                default_from,
                default_to,
                min_date,
                max_date,
                ..
            } => {
                let name = &filter.schema.name;
                let parse_checked = |attr: &str,
                                     val: &Option<String>|
                 -> Result<Option<laravel::time::civil::Date>, String> {
                    let Some(raw) = val else {
                        return Ok(None);
                    };
                    crate::filter::date_range::parse_iso_date(raw)
                        .map(Some)
                        .ok_or_else(|| {
                            format!(
                                "{where_table}: date_range filter `{name}` `{attr}` `{raw}` must be a valid calendar date in `YYYY-MM-DD` format."
                            )
                        })
                };
                let def_from = parse_checked("default_from", default_from)?;
                let def_to = parse_checked("default_to", default_to)?;
                let min_d = parse_checked("min_date", min_date)?;
                let max_d = parse_checked("max_date", max_date)?;
                if let (Some(f), Some(t)) = (def_from, def_to)
                    && f > t
                {
                    return Err(format!(
                        "{where_table}: date_range filter `{name}` `default_from` (`{}`) cannot be after `default_to` (`{}`).",
                        default_from.as_deref().unwrap_or_default(),
                        default_to.as_deref().unwrap_or_default()
                    ));
                }
                if let (Some(min), Some(max)) = (min_d, max_d)
                    && min > max
                {
                    return Err(format!(
                        "{where_table}: date_range filter `{name}` `min_date` (`{}`) cannot be after `max_date` (`{}`).",
                        min_date.as_deref().unwrap_or_default(),
                        max_date.as_deref().unwrap_or_default()
                    ));
                }
                if let Some(min) = min_d
                    && (def_from.is_some_and(|d| d < min) || def_to.is_some_and(|d| d < min))
                {
                    return Err(format!(
                        "{where_table}: date_range filter `{name}` default range falls before `min_date` (`{}`).",
                        min_date.as_deref().unwrap_or_default()
                    ));
                }
                if let Some(max) = max_d
                    && (def_from.is_some_and(|d| d > max) || def_to.is_some_and(|d| d > max))
                {
                    return Err(format!(
                        "{where_table}: date_range filter `{name}` default range falls after `max_date` (`{}`).",
                        max_date.as_deref().unwrap_or_default()
                    ));
                }
            }
            _ => {}
        }
    }
    Ok(())
}

fn check_advanced_filters(
    where_table: &str,
    slug_for_rel: &str,
    table: &TableSpec,
    models: &HashSet<std::any::TypeId>,
) -> Result<(), String> {
    let mut seen_explicit = HashSet::new();
    for name in &table.explicit_advanced_names {
        if !seen_explicit.insert(name.as_str()) {
            return Err(format!(
                "{where_table}: duplicate `advanced_filter_field` `{name}`; declare each field once."
            ));
        }
    }
    let mut seen = HashSet::new();
    for adv in &table.advanced_filters {
        let name = adv.schema.name.as_str();
        if !valid_field_name(name) || !crate::search::sql::plain_identifier(adv.column) {
            return Err(format!(
                "{where_table}: advanced filter `{name}` (column `{}`) must use a plain identifier (letters, digits, `_`).",
                adv.column
            ));
        }
        if adv.schema.label.trim().is_empty() {
            return Err(format!(
                "{where_table}: advanced filter `{name}` label cannot be empty."
            ));
        }
        if !seen.insert(name) {
            return Err(format!("{where_table}: duplicate advanced filter `{name}`."));
        }
        if adv.column == "deleted_at" || name == "deleted_at" {
            return Err(format!(
                "{where_table}: advanced filter `{name}` cannot target `deleted_at`; use the trash filter (`?trashed=`) instead."
            ));
        }
        if let Some(reason) = sensitive_fields::forbidden_in_global_search(adv.column)
            .or_else(|| sensitive_fields::forbidden_in_global_search(name))
        {
            return Err(format!(
                "{where_table}: sensitive column `{name}` ({}) cannot be exposed in `advanced_filters`.",
                reason.text(Lang::En)
            ));
        }
        if adv.contains_using.is_some()
            && (adv.relation.is_some() || adv.schema.kind != crate::schema::FilterFieldKind::Text)
        {
            return Err(format!(
                "{where_table}: advanced filter `{name}`: `.contains_using(..)` only applies to `FilterField::text`."
            ));
        }
        if let Some(rel) = &adv.relation {
            check_relation(slug_for_rel, rel, models)?;
            if !crate::search::sql::plain_identifier(rel.foreign_key)
                || !crate::search::sql::plain_identifier(rel.title)
            {
                return Err(format!(
                    "{where_table}: advanced filter `{name}` relationship must use plain identifiers."
                ));
            }
            if !rel.title_is_text {
                return Err(format!(
                    "{where_table}: advanced filter `{name}` `belongs_to` must target a string column (`String` or `Option<String>`) on `{}`.",
                    rel.model_name
                ));
            }
        }
        match adv.schema.kind {
            crate::schema::FilterFieldKind::Select => {
                let Some(options) = &adv.schema.options else {
                    return Err(format!(
                        "{where_table}: select advanced filter `{name}` needs at least one option via `.options(..)`."
                    ));
                };
                if options.is_empty() {
                    return Err(format!(
                        "{where_table}: select advanced filter `{name}` needs at least one option via `.options(..)`."
                    ));
                }
                let mut opt_values = HashSet::new();
                for opt in options {
                    if opt.label.trim().is_empty() {
                        return Err(format!(
                            "{where_table}: select advanced filter `{name}` option `{}` cannot have an empty label.",
                            opt.value
                        ));
                    }
                    if !opt_values.insert(opt.value.as_str()) {
                        return Err(format!(
                            "{where_table}: select advanced filter `{name}` has duplicate option value `{}`.",
                            opt.value
                        ));
                    }
                }
            }
            crate::schema::FilterFieldKind::Money => {
                if let Some(currency) = &adv.schema.currency
                    && !(currency.len() == 3 && currency.bytes().all(|b| b.is_ascii_uppercase()))
                {
                    return Err(format!(
                        "{where_table}: money advanced filter `{name}` currency `{currency}` must be a 3-letter uppercase ISO 4217 code such as `VND`."
                    ));
                }
            }
            _ => {}
        }
    }
    Ok(())
}

fn check_json_field(where_form: &str, field: &FieldSpec, rows: Option<u8>) -> Result<(), String> {
    let name = &field.schema.name;
    if let Some(rows) = rows
        && !(4..=30).contains(&rows)
    {
        return Err(format!(
            "{where_form}: json field `{name}` rows({rows}) must be between 4 and 30."
        ));
    }
    if let Some(serde_json::Value::String(raw)) = &field.schema.default {
        if raw.len() > MAX_JSON_BYTES {
            return Err(format!(
                "{where_form}: json field `{name}` default exceeds {MAX_JSON_BYTES} bytes."
            ));
        }
        if !raw.trim().is_empty() && serde_json::from_str::<serde_json::Value>(raw).is_err() {
            return Err(format!(
                "{where_form}: json field `{name}` default is not valid JSON; fix `.default(..)`."
            ));
        }
    }
    Ok(())
}

#[derive(Clone, Copy)]
enum ExpectedConditionType {
    Bool,
    Number,
    String,
}

impl ExpectedConditionType {
    fn label(self) -> &'static str {
        match self {
            Self::Bool => "boolean",
            Self::Number => "number",
            Self::String => "string",
        }
    }

    fn matches(self, value: &ConditionValue) -> bool {
        matches!(
            (self, value),
            (Self::Bool, ConditionValue::Bool(_))
                | (Self::Number, ConditionValue::Number(_))
                | (Self::String, ConditionValue::String(_))
        )
    }
}

fn condition_value_type(value: &ConditionValue) -> &'static str {
    match value {
        ConditionValue::Bool(_) => "boolean",
        ConditionValue::Number(_) => "number",
        ConditionValue::String(_) => "string",
    }
}

fn field_kind_name(kind: &FieldKind) -> &'static str {
    match kind {
        FieldKind::Text { .. } => "text",
        FieldKind::Textarea { .. } => "textarea",
        FieldKind::Select { .. } => "select",
        FieldKind::Toggle => "toggle",
        FieldKind::Number { .. } => "number",
        FieldKind::Money { .. } => "money",
        FieldKind::Date { .. } => "date",
        FieldKind::Datetime { .. } => "datetime",
        FieldKind::MultiSelect { .. } => "multi_select",
        FieldKind::CheckboxList { .. } => "checkbox_list",
        FieldKind::Radio { .. } => "radio",
        FieldKind::Tags { .. } => "tags",
        FieldKind::FileUpload { .. } => "file_upload",
        FieldKind::Json { .. } => "json",
        FieldKind::Repeater(_) => "repeater",
    }
}

fn condition_op_name(op: ConditionOp) -> &'static str {
    match op {
        ConditionOp::Eq => "eq",
        ConditionOp::Neq => "neq",
        ConditionOp::In => "in",
        ConditionOp::NotIn => "not_in",
        ConditionOp::Filled => "filled",
        ConditionOp::Blank => "blank",
    }
}

fn single_value_target_type(kind: &FieldKind) -> Option<ExpectedConditionType> {
    match kind {
        FieldKind::Toggle => Some(ExpectedConditionType::Bool),
        FieldKind::Number { .. } | FieldKind::Money { .. } => Some(ExpectedConditionType::Number),
        FieldKind::Text { .. }
        | FieldKind::Textarea { .. }
        | FieldKind::Select { .. }
        | FieldKind::Radio { .. }
        | FieldKind::Date { .. }
        | FieldKind::Datetime { .. } => Some(ExpectedConditionType::String),
        FieldKind::MultiSelect { .. }
        | FieldKind::CheckboxList { .. }
        | FieldKind::Tags { .. }
        | FieldKind::FileUpload { .. }
        | FieldKind::Json { .. }
        | FieldKind::Repeater(_) => None,
    }
}

fn check_field_conditions(
    where_scope: &str,
    fields: &[FieldSpec],
    extra_targets: &[(&str, ExpectedConditionType)],
) -> Result<(), String> {
    let by_name: HashMap<&str, &FieldSpec> = fields.iter().map(|field| (field.schema.name.as_str(), field)).collect();
    let extra_by_name: HashMap<&str, ExpectedConditionType> = extra_targets.iter().copied().collect();

    for field in fields {
        let name = field.schema.name.as_str();
        if let Some(cond) = &field.schema.disabled_when {
            if matches!(field.schema.kind, FieldKind::FileUpload { .. }) {
                return Err(format!(
                    "{where_scope}: field `{name}` is a `FileUpload`, which does not support `disabled_when` yet; \
                     remove `.disabled_when(..)`."
                ));
            }
            if field.join.is_some() {
                return Err(format!(
                    "{where_scope}: field `{name}` is a `belongs_to_many` `MultiSelect`, which does not support \
                     `disabled_when` yet; remove `.disabled_when(..)`."
                ));
            }
            check_one_condition(
                where_scope,
                name,
                "disabled_when",
                cond,
                field.condition_non_finite,
                &by_name,
                &extra_by_name,
                false,
            )?;
        }
        if let Some(cond) = &field.schema.visible_when {
            check_one_condition(
                where_scope,
                name,
                "visible_when",
                cond,
                field.visible_condition_non_finite,
                &by_name,
                &extra_by_name,
                true,
            )?;
        }
    }

    check_visible_when_cycles(where_scope, fields)?;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn check_one_condition(
    where_scope: &str,
    name: &str,
    attr: &str,
    cond: &FieldCondition,
    non_finite: bool,
    by_name: &HashMap<&str, &FieldSpec>,
    extra_by_name: &HashMap<&str, ExpectedConditionType>,
    allow_chaining: bool,
) -> Result<(), String> {
    if non_finite {
        return Err(format!(
            "{where_scope}: field `{name}` `{attr}` contains a non-finite number; pass a finite integer or float."
        ));
    }
    if cond.field == name {
        return Err(format!(
            "{where_scope}: field `{name}` `{attr}` cannot target itself; point it at another field in the same scope."
        ));
    }
    let real_target = by_name.get(cond.field.as_str()).copied();
    let virtual_type = extra_by_name.get(cond.field.as_str()).copied();
    if real_target.is_none() && virtual_type.is_none() {
        return Err(format!(
            "{where_scope}: field `{name}` `{attr}` targets `{}`, which is not a field in this form. Add `{}` to the \
             same scope or fix the target.",
            cond.field, cond.field
        ));
    }
    if !allow_chaining
        && let Some(target) = real_target
        && target.schema.disabled_when.is_some()
    {
        return Err(format!(
            "{where_scope}: field `{name}` `{attr}` targets `{}`, which also has `disabled_when`; chaining is not \
             supported. Point both fields at an independent field.",
            cond.field
        ));
    }
    match cond.op {
        ConditionOp::Filled | ConditionOp::Blank => {}
        ConditionOp::Eq | ConditionOp::Neq | ConditionOp::In | ConditionOp::NotIn => {
            let op = condition_op_name(cond.op);
            let (expected, target_kind_label) = match (real_target, virtual_type) {
                (Some(target), _) => {
                    let Some(expected) = single_value_target_type(&target.schema.kind) else {
                        return Err(format!(
                            "{where_scope}: field `{name}` `{attr}` cannot use `{op}` on `{}` (`{}`), which is not a \
                             single-value field; use `When::filled` / `When::blank` or target a single-value field.",
                            cond.field,
                            field_kind_name(&target.schema.kind),
                        ));
                    };
                    (expected, field_kind_name(&target.schema.kind))
                }
                (None, Some(vtype)) => (vtype, vtype.label()),
                (None, None) => unreachable!(),
            };
            let values: Vec<&ConditionValue> = match cond.op {
                ConditionOp::Eq | ConditionOp::Neq => match &cond.value {
                    Some(v) => vec![v],
                    None => {
                        return Err(format!(
                            "{where_scope}: field `{name}` `{attr}` `{op}` needs a comparison value."
                        ));
                    }
                },
                ConditionOp::In | ConditionOp::NotIn => {
                    if cond.values.is_empty() || cond.values.len() > 50 {
                        return Err(format!(
                            "{where_scope}: field `{name}` `{attr}` `{op}` needs 1 to 50 values (got {}).",
                            cond.values.len()
                        ));
                    }
                    cond.values.iter().collect()
                }
                ConditionOp::Filled | ConditionOp::Blank => unreachable!(),
            };
            for value in values {
                if !expected.matches(value) {
                    return Err(format!(
                        "{where_scope}: field `{name}` `{attr}` compares `{}` (`{target_kind_label}`) against a {}; \
                         pass a {}.",
                        cond.field,
                        condition_value_type(value),
                        expected.label(),
                    ));
                }
                if let (Some(target), ConditionValue::String(s)) = (real_target, value) {
                    let static_option_found = match &target.schema.kind {
                        FieldKind::Select {
                            options: Some(options), ..
                        } => Some(options.iter().any(|o| o.value == *s)),
                        FieldKind::Radio { options, .. } => Some(options.iter().any(|o| o.value == *s)),
                        _ => None,
                    };
                    if static_option_found == Some(false) {
                        return Err(format!(
                            "{where_scope}: field `{name}` `{attr}` compares `{}` against `{s}`, which is not among \
                             its static options; pick a declared option value.",
                            cond.field
                        ));
                    }
                }
            }
        }
    }
    Ok(())
}

fn check_visible_when_cycles(where_scope: &str, fields: &[FieldSpec]) -> Result<(), String> {
    let index_by_name: HashMap<&str, usize> = fields
        .iter()
        .enumerate()
        .map(|(i, field)| (field.schema.name.as_str(), i))
        .collect();
    let mut state = vec![0_u8; fields.len()]; // 0 = unvisited, 1 = visiting, 2 = done
    for start in 0..fields.len() {
        if state[start] != 0 {
            continue;
        }
        let mut curr = start;
        let mut path = Vec::new();
        loop {
            state[curr] = 1;
            path.push(curr);
            let next = fields[curr]
                .schema
                .visible_when
                .as_ref()
                .and_then(|cond| index_by_name.get(cond.field.as_str()).copied());
            match next {
                Some(target) if state[target] == 1 => {
                    return Err(format!(
                        "{where_scope}: `visible_when` conditions form a cycle involving `{}` and `{}`; break the \
                         dependency loop.",
                        fields[curr].schema.name, fields[target].schema.name
                    ));
                }
                Some(target) if state[target] == 0 => {
                    curr = target;
                }
                _ => {
                    for idx in path {
                        state[idx] = 2;
                    }
                    break;
                }
            }
        }
    }
    Ok(())
}

fn check_item_bounds(
    where_form: &str,
    name: &str,
    min_items: Option<u16>,
    max_items: Option<u16>,
) -> Result<(), String> {
    if let Some(min) = min_items
        && (min == 0 || usize::from(min) > MAX_ARRAY_ITEMS)
    {
        return Err(format!(
            "{where_form}: field `{name}` min_items({min}) must be between 1 and {MAX_ARRAY_ITEMS}."
        ));
    }
    if let Some(max) = max_items
        && (max == 0 || usize::from(max) > MAX_ARRAY_ITEMS)
    {
        return Err(format!(
            "{where_form}: field `{name}` max_items({max}) must be between 1 and {MAX_ARRAY_ITEMS}."
        ));
    }
    if let (Some(min), Some(max)) = (min_items, max_items)
        && min > max
    {
        return Err(format!(
            "{where_form}: field `{name}` min_items({min}) cannot exceed max_items({max})."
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

fn check_relation_column(where_table: &str, column: &ColumnSpec) -> Result<(), String> {
    let Some(relation) = &column.relation else {
        return Ok(());
    };
    if (column.schema.sortable || column.schema.searchable)
        && !crate::search::sql::plain_identifier(relation.foreign_key)
    {
        return Err(format!(
            "{where_table}: the relationship column `{}` foreign key `{}` must have a plain name (letters, digits, `_`).",
            column.schema.name, relation.foreign_key
        ));
    }
    if (column.schema.sortable || column.schema.searchable) && !crate::search::sql::plain_identifier(relation.title) {
        return Err(format!(
            "{where_table}: the relationship column `{}` target title `{}` must have a plain name (letters, digits, `_`).",
            column.schema.name, relation.title
        ));
    }
    if column.schema.searchable && !relation.title_is_text {
        return Err(format!(
            "{where_table}: the searchable relationship column `{}` must target a string column (`String` or `Option<String>`) on `{}`.",
            column.schema.name, relation.model_name
        ));
    }
    Ok(())
}

fn check_reorder(
    where_table: &str,
    resource_user: (std::any::TypeId, &'static str),
    table: &TableSpec,
) -> Result<(), String> {
    if table.reorder.is_some()
        && let Some(tab) = table.tabs.iter().find(|tab| tab.default_sort_column.is_some())
    {
        return Err(format!(
            "{where_table}: tab `{}` has its own `default_sort`, but `.reorderable(..)` keeps the rows in the order \
             the users drag them to. Remove one of them.",
            tab.schema.slug
        ));
    }
    if let Some(before) = &table.before_reorder {
        if table.reorder.is_none() {
            return Err(format!(
                "{where_table}: `before_reorder(..)` requires `.reorderable(..)` on the same table."
            ));
        }
        if before.user_type.0 != resource_user.0 {
            return Err(format!(
                "{where_table}: `before_reorder(..)` user type `{}` does not match resource user `{}`.",
                before.user_type.1, resource_user.1
            ));
        }
    }
    Ok(())
}

fn check_empty_action(where_table: &str, table: &TableSpec) -> Result<(), String> {
    let Some(action) = &table.empty_action else {
        return Ok(());
    };
    if table.schema.empty_state.is_none() {
        return Err(format!(
            "{where_table}: `empty_action(..)` requires `.empty_state(..)` on the same table; add \
             `.empty_state(title, description)` or remove `.empty_action(..)`."
        ));
    }
    if action.label.trim().is_empty() || action.label.chars().count() > 60 {
        return Err(format!(
            "{where_table}: `empty_action` label must be 1 to 60 characters."
        ));
    }
    if !crate::link_url::is_safe_relative_url(&action.url) {
        return Err(format!(
            "{where_table}: `empty_action` URL `{}` must start with `/` (not `//`), contain no `\\`, whitespace or \
             control characters, and be at most 2048 characters.",
            action.url
        ));
    }
    Ok(())
}

fn check_relation_managers(
    slug: &str,
    resource_user: (std::any::TypeId, &'static str),
    infolist: &InfolistSpec,
    relations: &[RelationCheckInfo],
    app_relations: &[AppRelationCheckInfo],
    registered: &HashMap<&'static str, std::any::TypeId>,
    models: &HashSet<std::any::TypeId>,
) -> Result<(), String> {
    let has_infolist = !infolist.is_empty();
    let mut seen_names = HashSet::new();
    let named = relations.iter().map(|rel| (rel.name.as_str(), rel.title.as_str()));
    let named = named.chain(app_relations.iter().map(|app| (app.name.as_str(), app.title.as_str())));
    for (name, title) in named {
        if !valid_slug(name) {
            return Err(format!(
                "`{slug}` relation `{name}`: name must be a slug (lowercase letters, digits and `-`, 1 to 64 characters). \
                 Rename it to a valid slug such as `orders` or `product-tags`."
            ));
        }
        if !seen_names.insert(name) {
            return Err(format!(
                "`{slug}`: two relation managers use the name `{name}`. Give each relation on `{slug}` a unique slug name."
            ));
        }
        if title.trim().is_empty() {
            return Err(format!(
                "`{slug}` relation `{name}`: title cannot be empty. Pass a non-empty heading to `.title(..)`."
            ));
        }
    }
    for app in app_relations {
        if !valid_component(&app.component) {
            return Err(format!(
                "`{slug}` relation `{}`: {}.",
                app.name,
                component_error(&app.component)
            ));
        }
        if !has_infolist {
            return Err(format!(
                "`{slug}` relation `{}` is a component of the view page, but `{slug}` has no view page (`infolist`). \
                 Implement `fn infolist` with at least one entry or remove the relation.",
                app.name
            ));
        }
    }
    for rel in relations {
        let name = rel.name.as_str();
        if rel.hidden_on_edit && !has_infolist {
            return Err(format!(
                "`{slug}` relation `{name}` uses `.hidden_on_edit()`, but `{slug}` has no view page (`infolist`). \
                 Implement `fn infolist` with at least one entry or remove `.hidden_on_edit()`."
            ));
        }
        if rel.compact && !has_infolist {
            return Err(format!(
                "`{slug}` relation `{name}` uses `.compact()`, but `{slug}` has no view page (`infolist`). Implement \
                 `fn infolist` with at least one entry or remove `.compact()`."
            ));
        }
        if rel.compact && rel.allow_on_view {
            return Err(format!(
                "`{slug}` relation `{name}`: a `.compact()` list is view only; remove `.compact()` or `.allow_on_view()`."
            ));
        }
        if let Some(rows) = rel.preview {
            if !(1..=10).contains(&rows) {
                return Err(format!(
                    "`{slug}` relation `{name}`: preview({rows}) must be 1 to 10 rows."
                ));
            }
            if !infolist.schema.relation_tabs || !has_infolist || rel.compact {
                return Err(format!(
                    "`{slug}` relation `{name}` uses `.preview(..)`, which shows the first rows of a tab in the overview. \
                     Add `.relation_tabs()` to the `infolist` of `{slug}` and do not combine it with `.compact()`."
                ));
            }
        }
        if registered.get(rel.child_slug) != Some(&rel.child_model.0) {
            return Err(format!(
                "`{slug}` relation `{name}` targets resource `{}` (model `{}`), which is not registered in this panel. \
                 Add `.resource::<..>()` for `{}` to the panel: its `query(user)` and policies guard the related records.",
                rel.child_slug, rel.child_model.1, rel.child_model.1
            ));
        }
        let where_rel = format!("{slug} relation `{name}`");
        if rel.table.columns.is_empty() {
            return Err(format!(
                "`{where_rel}` table has no column. Add at least one column via `.table(|t| t.column(..))`."
            ));
        }
        if let Some(per_page) = rel.table.schema.per_page
            && !PER_PAGE.contains(&per_page)
        {
            return Err(format!(
                "`{where_rel}` table: per_page({per_page}) must be 10, 25, 50 or 100."
            ));
        }
        for column in &rel.table.columns {
            if column.schema.searchable && !crate::search::sql::plain_identifier(column.source) {
                return Err(format!(
                    "`{where_rel}` table: the searchable column `{}` must have a plain name (letters, digits, `_`).",
                    column.source
                ));
            }
            check_relation_column(&format!("`{where_rel}` table"), column)?;
            for col_rel in column.relations() {
                check_relation(&where_rel, col_rel, models)?;
            }
        }
        check_table_search(&format!("`{where_rel}` table"), &rel.table)?;
        check_column_limits(&format!("`{where_rel}` table"), &rel.table.columns)?;
        check_masked_table(&format!("`{where_rel}` table"), &rel.table)?;
        check_no_editable_columns(&format!("`{where_rel}` table"), &rel.table.columns)?;
        check_summary_columns(
            &format!("`{where_rel}` table"),
            None,
            rel.child_model.0 == resource_user.0,
            &rel.table.columns,
        )?;
        for filter in &rel.table.filters {
            if let Some(filter_rel) = &filter.relation {
                check_relation(&where_rel, filter_rel, models)?;
            }
        }
        check_filter_defaults(&format!("`{where_rel}` table"), &rel.table.filters)?;
        check_advanced_filters(&format!("`{where_rel}` table"), &where_rel, &rel.table, models)?;
        check_empty_action(&format!("`{where_rel}` table"), &rel.table)?;
        check_table_customizable(&format!("`{where_rel}` table"), &rel.table)?;
        check_no_table_shortcuts(&format!("`{where_rel}` table"), &rel.table)?;
        if let Some(label) = &rel.empty_action_label {
            if rel.table.schema.empty_state.is_none() {
                return Err(format!(
                    "`{where_rel}`: `empty_action(..)` requires `.empty_state(..)` on the relation's table; add \
                     `.table(|t| ...empty_state(..))` or remove `.empty_action(..)`."
                ));
            }
            if label.trim().is_empty() || label.chars().count() > 60 {
                return Err(format!(
                    "`{where_rel}`: `empty_action` label must be 1 to 60 characters."
                ));
            }
        }
        check_reorder(&format!("`{where_rel}` table"), resource_user, &rel.table)?;
        if let Some(form) = &rel.form {
            check_form(
                &where_rel,
                resource_user,
                None,
                rel.child_model.0 == resource_user.0,
                false,
                form,
            )?;
            if let Some(field) = form.fields.iter().find(|field| field.upload.is_some()) {
                return Err(format!(
                    "{where_rel}: field `{}` is a `FileUpload`, which a relation manager form does not take; edit \
                     the files on the record's own form.",
                    field.schema.name
                ));
            }
            for field in &form.fields {
                if let Some(field_rel) = &field.relation {
                    check_relation(&where_rel, field_rel, models)?;
                }
            }
            if rel.kind == RelationKind::HasMany
                && let Some(fk) = rel.foreign_key
                && form.fields.iter().any(|field| field.schema.name == fk)
            {
                return Err(format!(
                    "`{slug}` relation `{name}`: `has_many` form must not include the parent foreign-key column `{fk}`. \
                     Remove `{fk}` from `.form(..)`: the server binds it to the parent record automatically."
                ));
            }
        }
    }
    Ok(())
}

fn check_actions(
    slug: &str,
    resource_user: (std::any::TypeId, &'static str),
    actions: &[ActionCheckInfo],
    models: &HashSet<std::any::TypeId>,
) -> Result<(), String> {
    let mut row_names: HashMap<&str, &CustomAction> = HashMap::new();
    let mut page_header_names: HashMap<&str, &CustomAction> = HashMap::new();
    let mut bulk_names: HashSet<&str> = HashSet::new();
    let mut list_header_names: HashSet<&str> = HashSet::new();

    for action in actions {
        let name = action.schema.name.as_str();
        let where_label = format!("`{slug}` {} `{name}`", action.slot.label());
        if RESERVED_ACTION_NAMES.contains(&name) {
            return Err(format!(
                "{where_label}: `{name}` is a reserved action name and cannot be used for a custom action."
            ));
        }
        if !valid_slug(name) {
            return Err(format!(
                "{where_label}: action name `{name}` must use lowercase letters, digits and `-`."
            ));
        }
        if action.schema.label.trim().is_empty() {
            return Err(format!("{where_label}: action label cannot be empty."));
        }
        if action.user_type.0 != resource_user.0 {
            return Err(format!(
                "{where_label}: user type `{}` does not match resource user `{}`.",
                action.user_type.1, resource_user.1
            ));
        }
        if !action.has_can_run {
            return Err(format!(
                "{where_label}: missing `can_run(..)`. Every custom action must declare its authorization policy explicitly."
            ));
        }
        if action.has_url {
            if let Some(url) = &action.schema.url
                && !crate::link_url::is_safe_header_url(url)
            {
                return Err(format!(
                    "{where_label}: `.url(..)` must start with `/` (not `//`) or `https://`, with no `\\`, white space or \
                     control characters, at most 2048 characters."
                ));
            }
            if action.has_handle {
                return Err(format!(
                    "{where_label}: cannot combine `.url(..)` with `.handle(..)`; remove one of them."
                ));
            }
            if !action.fields.is_empty() {
                return Err(format!(
                    "{where_label}: link action with `.url(..)` cannot declare dialog `.field(..)` inputs; remove \
                     the fields or use `.handle(..)`."
                ));
            }
            if action.schema.confirm.is_some() {
                return Err(format!(
                    "{where_label}: link action with `.url(..)` cannot use a confirmation dialog (`.confirm*`); \
                     remove the confirmation or use `.handle(..)`."
                ));
            }
        } else {
            if action.schema.new_tab {
                return Err(format!(
                    "{where_label}: `.new_tab()` and `.external_url()` require `.url(..)`; add `.url(|record| ...)` or \
                     remove them."
                ));
            }
            if !action.has_handle {
                return Err(format!(
                    "{where_label}: missing handler. Add `.handle(..)` (or `.handle_batch(..)` for bulk actions), or \
                     `.url(..)` for a link action."
                ));
            }
        }
        if let Some(confirm) = &action.schema.confirm {
            if confirm.title.trim().is_empty() {
                return Err(format!("{where_label}: confirmation dialog title cannot be empty."));
            }
            if let Some(min_reason) = confirm.min_reason
                && !(1..=500).contains(&min_reason)
            {
                return Err(format!(
                    "{where_label}: min_reason({min_reason}) must be between 1 and 500."
                ));
            }
        }
        let mut field_names = HashSet::new();
        for field in &action.fields {
            let field_name = field.schema.name.as_str();
            if field_name.trim().is_empty() {
                return Err(format!("{where_label}: dialog field name cannot be empty."));
            }
            if field.upload.is_some() {
                return Err(format!(
                    "{where_label}: dialog field `{field_name}` is a `FileUpload`, which an action dialog does not take."
                ));
            }
            if matches!(field.schema.kind, FieldKind::Repeater(_)) {
                return Err(format!(
                    "{where_label}: dialog field `{field_name}` is a `Repeater`, which an action dialog does not take; \
                     use `Repeater` in a resource or relation manager form."
                ));
            }
            if !field_names.insert(field_name) {
                return Err(format!("{where_label}: duplicate dialog field `{field_name}`."));
            }
            check_field(&where_label, resource_user, None, false, true, field, 0)?;
            if let Some(relation) = &field.relation {
                check_relation(&format!("{slug} action `{name}`"), relation, models)?;
            }
            // A dialog has no record to join to: its values go to the action's handler.
            if field.join.is_some() {
                return Err(format!(
                    "{where_label}: dialog field `{field_name}` uses `MultiSelect::belongs_to_many`, which only works \
                     in the resource form, where the record is saved. A dialog's values go to the action's handler."
                ));
            }
        }
        check_field_conditions(&where_label, &action.fields, &[])?;
        check_depends_on(&where_label, &action.fields)?;

        match action.slot {
            ActionSlot::Row => {
                if row_names.insert(name, &action.schema).is_some() {
                    return Err(format!("`{slug}`: two row actions use the name `{name}`."));
                }
                if bulk_names.contains(name) || list_header_names.contains(name) {
                    return Err(format!(
                        "`{slug}`: action `{name}` cannot be registered as both a row action and a bulk or header action."
                    ));
                }
                if let Some(existing) = page_header_names.get(name)
                    && *existing != &action.schema
                {
                    return Err(format!(
                        "`{slug}`: row action `{name}` and page header action `{name}` must share the same schema."
                    ));
                }
            }
            ActionSlot::PageHeader => {
                if page_header_names.insert(name, &action.schema).is_some() {
                    return Err(format!("`{slug}`: two page header actions use the name `{name}`."));
                }
                if bulk_names.contains(name) || list_header_names.contains(name) {
                    return Err(format!(
                        "`{slug}`: action `{name}` cannot be registered as both a page header action and a bulk or list header action."
                    ));
                }
                if let Some(existing) = row_names.get(name)
                    && *existing != &action.schema
                {
                    return Err(format!(
                        "`{slug}`: row action `{name}` and page header action `{name}` must share the same schema."
                    ));
                }
            }
            ActionSlot::Bulk => {
                if !bulk_names.insert(name) {
                    return Err(format!("`{slug}`: two bulk actions use the name `{name}`."));
                }
                if row_names.contains_key(name)
                    || page_header_names.contains_key(name)
                    || list_header_names.contains(name)
                {
                    return Err(format!(
                        "`{slug}`: bulk action `{name}` collides with another action of the same name."
                    ));
                }
            }
            ActionSlot::ListHeader => {
                if !list_header_names.insert(name) {
                    return Err(format!("`{slug}`: two list header actions use the name `{name}`."));
                }
                if row_names.contains_key(name) || page_header_names.contains_key(name) || bulk_names.contains(name) {
                    return Err(format!(
                        "`{slug}`: list header action `{name}` collides with another action of the same name."
                    ));
                }
            }
        }
    }
    Ok(())
}

fn check_csv(
    slug: &str,
    resource_model: (std::any::TypeId, &'static str),
    resource_user: (std::any::TypeId, &'static str),
    table: &TableSpec,
    form: &FormSpec,
) -> Result<(), String> {
    if let Some(export) = &table.csv_export {
        if export.user_type.0 != resource_user.0 {
            return Err(format!(
                "`{slug}` table: CSV export user type `{}` does not match resource user `{}`. Pass a `can_export` \
                 closure accepting `&{}`.",
                export.user_type.1, resource_user.1, resource_user.1
            ));
        }
        if !export.has_can_export {
            return Err(format!(
                "`{slug}` table: CSV export is missing `can_export(..)`. Add `.can_export(Policy::view_any)` to \
                 declare who may export rows."
            ));
        }
        if !(1..=MAX_CSV_ROWS).contains(&export.spec.max_rows) {
            return Err(format!(
                "`{slug}` table: CSV export `max_rows({})` must be between 1 and {MAX_CSV_ROWS}.",
                export.spec.max_rows
            ));
        }
        if let Some(filename) = &export.spec.filename
            && !valid_csv_filename(filename)
        {
            return Err(format!(
                "`{slug}` table: CSV export `filename(\"{filename}\")` must be a non-empty file name without path \
                 separators, `..` or control characters."
            ));
        }
        if table.columns.is_empty() {
            return Err(format!(
                "`{slug}` table: CSV export needs at least one declared column. Add `.column(..)` to the table."
            ));
        }
    }
    if let Some(import) = &table.csv_import {
        if import.user_type.0 != resource_user.0 {
            return Err(format!(
                "`{slug}` table: CSV import user type `{}` does not match resource user `{}`. Declare \
                 `CsvImport::<Model, {}>::make()`.",
                import.user_type.1, resource_user.1, resource_user.1
            ));
        }
        if !import.has_can_import {
            return Err(format!(
                "`{slug}` table: CSV import is missing `can_import(..)`. Add `.can_import(Policy::create)` to \
                 declare who may import rows."
            ));
        }
        if !(1..=MAX_CSV_ROWS).contains(&import.spec.max_rows) {
            return Err(format!(
                "`{slug}` table: CSV import `max_rows({})` must be between 1 and {MAX_CSV_ROWS}.",
                import.spec.max_rows
            ));
        }
        if !(1..=MAX_CSV_IMPORT_KB).contains(&import.spec.max_kb) {
            return Err(format!(
                "`{slug}` table: CSV import `max_kilobytes({})` must be between 1 and {MAX_CSV_IMPORT_KB}.",
                import.spec.max_kb
            ));
        }
        if import.spec.columns.is_empty() {
            return Err(format!(
                "`{slug}` table: CSV import has no columns. Add at least one `.column(name, label, required)`."
            ));
        }
        let form_fields: HashSet<&str> = form.fields.iter().map(|f| f.schema.name.as_str()).collect();
        let is_user_model = resource_model.0 == resource_user.0;
        let mut seen_names = HashSet::new();
        let mut seen_labels = HashSet::new();
        for column in &import.spec.columns {
            if !valid_field_name(&column.name) {
                return Err(format!(
                    "`{slug}` table: CSV import column `{}` must be a valid field name (letters, digits, `_`, `.`, \
                     up to 128 characters).",
                    column.name
                ));
            }
            if column.label.trim().is_empty() {
                return Err(format!(
                    "`{slug}` table: CSV import column `{}` label cannot be empty. Pass a human-readable header label.",
                    column.name
                ));
            }
            if !seen_names.insert(column.name.as_str()) {
                return Err(format!(
                    "`{slug}` table: duplicate CSV import column `{}`. Remove the duplicate `.column(..)` call.",
                    column.name
                ));
            }
            let normalized_label = column.label.trim().to_lowercase();
            if !seen_labels.insert(normalized_label) {
                return Err(format!(
                    "`{slug}` table: duplicate CSV import column label `{}`. Give each imported column a distinct label.",
                    column.label
                ));
            }
            if let Some(why) = sensitive_fields::reason(&column.name, false, false, is_user_model) {
                return Err(format!(
                    "`{slug}` table: CSV import column `{}` is blocked because it is sensitive ({}). Remove it from \
                     `CsvImport`.",
                    column.name,
                    why.text(Lang::En)
                ));
            }
            if !form_fields.contains(column.name.as_str()) {
                return Err(format!(
                    "`{slug}` table: CSV import column `{}` is not a field of the create form. Add `{}` to \
                     `Resource::form` or remove it from `CsvImport`.",
                    column.name, column.name
                ));
            }
        }
    }
    Ok(())
}

fn check_custom_pages<U: Send + Sync + 'static>(
    panel: &Panel<U>,
    resource_slugs: &HashSet<&str>,
    cluster_slugs: &HashSet<&str>,
    registered: &HashMap<&'static str, std::any::TypeId>,
    models: &HashSet<std::any::TypeId>,
    widget_ids: &mut HashSet<String>,
) -> Result<(), String> {
    let user_type = (std::any::TypeId::of::<U>(), std::any::type_name::<U>());
    let mut custom_slugs = HashSet::new();
    for page in panel.custom_pages() {
        let slug = page.slug.as_str();
        if matches!(slug, "dashboard" | "profile" | "login" | "logout") || slug.starts_with('_') {
            return Err(format!(
                "custom page slug `{slug}` is reserved (`dashboard`, `profile`, `login`, `logout`, or starting with `_`); \
                 choose another slug."
            ));
        }
        if !valid_slug(slug) {
            return Err(format!(
                "custom page slug `{slug}` must use lowercase letters, digits and `-` without leading `-`."
            ));
        }
        if !custom_slugs.insert(slug) {
            return Err(format!("two custom pages use the slug `{slug}`."));
        }
        if resource_slugs.contains(slug) {
            return Err(format!(
                "custom page slug `{slug}` collides with resource `{slug}`; rename the custom page or resource slug."
            ));
        }
        if cluster_slugs.contains(slug) {
            return Err(format!(
                "custom page slug `{slug}` collides with cluster `{slug}`; rename the custom page or cluster slug."
            ));
        }
        if page.title.trim().is_empty() {
            return Err(format!(
                "custom page `{slug}` title cannot be empty; pass a non-empty title to `CustomPage::make(..)`."
            ));
        }
        if page.can_access.is_none() {
            return Err(format!(
                "custom page `{slug}` has no `can_access(..)`. Add `.can_access(AdminPolicy::view_panel)`: \
                 custom pages deny access by default."
            ));
        }
        let action_checks: Vec<ActionCheckInfo> = page
            .header_actions
            .iter()
            .map(|action| action.check_info(ActionSlot::ListHeader))
            .collect();
        check_actions(slug, user_type, &action_checks, models)?;

        let mut block_ids = HashSet::new();
        for block in &page.blocks {
            match block {
                CustomPageBlockEntry::App { id, component, .. } => {
                    if !valid_component(component) {
                        return Err(format!("custom page `{slug}`: {}.", component_error(component)));
                    }
                    if !valid_slug(id) {
                        return Err(format!(
                            "custom page `{slug}` app block id `{id}` must use lowercase letters, digits and `-`."
                        ));
                    }
                    if !block_ids.insert(id.as_str()) {
                        return Err(format!(
                            "custom page `{slug}`: two blocks use the id `{id}`; give one of them its own with \
                             `.app_block(id, component, props)`."
                        ));
                    }
                }
                CustomPageBlockEntry::Widgets { id, title, widgets } => {
                    let bid = id.as_str();
                    if !valid_slug(bid) {
                        return Err(format!(
                            "custom page `{slug}` widgets block id `{bid}` must use lowercase letters, digits and `-`."
                        ));
                    }
                    if !block_ids.insert(bid) {
                        return Err(format!("custom page `{slug}`: two blocks use the id `{bid}`."));
                    }
                    if let Some(t) = title
                        && t.trim().is_empty()
                    {
                        return Err(format!(
                            "custom page `{slug}` widgets block `{bid}`: title cannot be empty."
                        ));
                    }
                    if widgets.is_empty() {
                        return Err(format!(
                            "custom page `{slug}` widgets block `{bid}` has no widget; pass at least one widget."
                        ));
                    }
                    for widget in widgets {
                        let wid = widget.0.id();
                        if !valid_slug(wid) {
                            return Err(format!("widget id `{wid}` must use lowercase letters, digits and `-`."));
                        }
                        if !widget_ids.insert(wid.to_owned()) {
                            return Err(format!("two widgets use the id `{wid}`."));
                        }
                        if let Some((res_slug, model)) = widget.0.resource()
                            && !panel
                                .resources()
                                .any(|resource| resource.slug() == res_slug && resource.model().0 == model)
                        {
                            return Err(format!(
                                "widget `{wid}` reads the resource `{res_slug}`, which the panel does not have."
                            ));
                        }
                        if let Some(limit) = widget.0.limit()
                            && !(1..=100).contains(&limit)
                        {
                            return Err(format!("widget `{wid}` shows {limit} rows; use 1 to 100."));
                        }
                        for relation in widget.0.columns().iter().flat_map(ColumnSpec::relations) {
                            check_relation(&format!("widget {wid}"), relation, models)?;
                        }
                        check_column_limits(&format!("widget `{wid}`"), widget.0.columns())?;
                        check_masked_columns(&format!("widget `{wid}`"), widget.0.columns())?;
                        check_no_editable_columns(&format!("widget `{wid}`"), widget.0.columns())?;
                        check_no_summary_columns(&format!("widget `{wid}`"), widget.0.columns())?;
                        widget.0.check()?;
                    }
                }
                CustomPageBlockEntry::Table(table_block) => {
                    let bid = table_block.id();
                    if !valid_slug(bid) {
                        return Err(format!(
                            "custom page `{slug}` table block id `{bid}` must use lowercase letters, digits and `-`."
                        ));
                    }
                    if !block_ids.insert(bid) {
                        return Err(format!("custom page `{slug}`: two blocks use the id `{bid}`."));
                    }
                    if table_block.title().trim().is_empty() {
                        return Err(format!(
                            "custom page `{slug}` table block `{bid}`: title cannot be empty."
                        ));
                    }
                    let (target_model_id, target_model_name) = table_block.resource_model();
                    let target_slug = table_block.resource_slug();
                    if registered.get(target_slug) != Some(&target_model_id) {
                        return Err(format!(
                            "custom page `{slug}` table `{bid}` targets resource `{target_slug}` (model `{target_model_name}`), \
                             which is not registered in this panel. Add `.resource::<..>()` for `{target_model_name}` to the panel."
                        ));
                    }
                    let target_res = panel
                        .find_resource(target_slug)
                        .expect("verified registered resource exists");
                    let where_block = format!("custom page `{slug}` table `{bid}`");
                    let table = table_block.table_spec();
                    if table.columns.is_empty() {
                        return Err(format!(
                            "`{where_block}` has no column; add at least one `.column(..)`."
                        ));
                    }
                    if let Some(per_page) = table.schema.per_page
                        && !PER_PAGE.contains(&per_page)
                    {
                        return Err(format!(
                            "`{where_block}`: per_page({per_page}) must be 10, 25, 50 or 100."
                        ));
                    }
                    if table.reorder.is_some() || table.before_reorder.is_some() {
                        return Err(format!(
                            "`{where_block}` cannot use `reorderable` on an embedded `PageTable`; reorder on `{target_slug}`."
                        ));
                    }
                    if table.csv_export.is_some() || table.csv_import.is_some() {
                        return Err(format!(
                            "`{where_block}` cannot use CSV export or import on an embedded `PageTable`."
                        ));
                    }
                    if !table.schema.bulk_actions.is_empty() {
                        return Err(format!(
                            "`{where_block}` cannot declare bulk actions on an embedded `PageTable`."
                        ));
                    }
                    if !table.header_actions.is_empty() {
                        return Err(format!(
                            "`{where_block}` cannot declare table `header_action`; add `.header_action(..)` on `CustomPage`."
                        ));
                    }
                    for row_act in &table.schema.actions {
                        if !matches!(row_act, RowAction::View | RowAction::Edit) {
                            return Err(format!(
                                "`{where_block}` supports only `ViewAction` and `EditAction` on an embedded `PageTable`."
                            ));
                        }
                    }
                    if table.schema.actions.contains(&RowAction::View) && target_res.infolist().is_empty() {
                        return Err(format!(
                            "`{where_block}` uses `ViewAction`, but `{target_slug}` has no infolist."
                        ));
                    }
                    let target_form = target_res.form();
                    for column in &table.columns {
                        if let Some(why) =
                            sensitive_fields::reason(column.source, false, false, table_block.resource_is_user_model())
                            && matches!(why, sensitive_fields::Reason::Credential)
                        {
                            return Err(format!(
                                "`{where_block}`: column `{}` is blocked because it is sensitive ({}).",
                                column.source,
                                why.text(Lang::En)
                            ));
                        }
                        if matches!(column.schema.kind, ColumnKind::Image { .. }) {
                            check_image_source(target_slug, "table column", &column.schema.name, &target_form)?;
                        }
                        if column.schema.searchable && !crate::search::sql::plain_identifier(column.source) {
                            return Err(format!(
                                "`{where_block}`: the searchable column `{}` must have a plain name (letters, digits, `_`).",
                                column.source
                            ));
                        }
                        check_relation_column(&format!("`{where_block}`"), column)?;
                        for rel in column.relations() {
                            check_relation(&where_block, rel, models)?;
                        }
                    }
                    for filter in &table.filters {
                        if let Some(rel) = &filter.relation {
                            check_relation(&where_block, rel, models)?;
                        }
                    }
                    check_table_search(&where_block, table)?;
                    check_column_limits(&where_block, &table.columns)?;
                    check_masked_table(&where_block, table)?;
                    check_no_editable_columns(&where_block, &table.columns)?;
                    check_summary_columns(
                        &where_block,
                        Some(target_res.key_column()),
                        table_block.resource_is_user_model(),
                        &table.columns,
                    )?;
                    check_filter_defaults(&where_block, &table.filters)?;
                    check_advanced_filters(&where_block, &where_block, table, models)?;
                    check_empty_action(&where_block, table)?;
                    check_table_customizable(&where_block, table)?;
                    check_no_table_shortcuts(&where_block, table)?;
                }
                CustomPageBlockEntry::Form(form_block) => {
                    let bid = form_block.id();
                    if !valid_slug(bid) {
                        return Err(format!(
                            "custom page `{slug}` form block id `{bid}` must use lowercase letters, digits and `-`."
                        ));
                    }
                    if !block_ids.insert(bid) {
                        return Err(format!("custom page `{slug}`: two blocks use the id `{bid}`."));
                    }
                    if form_block.title().trim().is_empty() {
                        return Err(format!(
                            "custom page `{slug}` form block `{bid}`: title cannot be empty."
                        ));
                    }
                    if let Some(lbl) = form_block.submit_label()
                        && lbl.trim().is_empty()
                    {
                        return Err(format!(
                            "custom page `{slug}` form block `{bid}`: submit_label cannot be empty."
                        ));
                    }
                    if form_block.has_save() && !form_block.has_can_save() {
                        return Err(format!(
                            "custom page `{slug}` form `{bid}` has `.save(..)` without `.can_save(..)`. \
                             Add `.can_save(Policy::...)`: form saves deny by default."
                        ));
                    }
                    if form_block.has_can_save() && !form_block.has_save() {
                        return Err(format!(
                            "custom page `{slug}` form `{bid}` has `.can_save(..)` without `.save(..)`; \
                             add `.save(..)` or remove `.can_save(..)`."
                        ));
                    }
                    let where_block = format!("custom page `{slug}` form `{bid}`");
                    let form = form_block.form_spec();
                    if form.fields.is_empty() {
                        return Err(format!(
                            "`{where_block}` has no field; add at least one section with fields."
                        ));
                    }
                    check_form(&where_block, user_type, None, false, true, form)?;
                    for field in &form.fields {
                        if let Some(why) = sensitive_fields::reason(&field.schema.name, false, false, false)
                            && matches!(why, sensitive_fields::Reason::Credential)
                        {
                            return Err(format!(
                                "`{where_block}`: field `{}` is blocked because it is sensitive ({}).",
                                field.schema.name,
                                why.text(Lang::En)
                            ));
                        }
                        if field.upload.is_some() {
                            return Err(format!(
                                "`{where_block}`: field `{}` is a `FileUpload`, which a standalone `PageForm` does not support.",
                                field.schema.name
                            ));
                        }
                        if field.join.is_some() {
                            return Err(format!(
                                "`{where_block}`: field `{}` uses `MultiSelect::belongs_to_many`, which requires a persisted model record.",
                                field.schema.name
                            ));
                        }
                        if let Some(rel) = &field.relation {
                            check_relation(&where_block, rel, models)?;
                        }
                    }
                }
            }
        }
    }
    Ok(())
}

fn valid_csv_filename(name: &str) -> bool {
    let trimmed = name.trim();
    !trimmed.is_empty()
        && trimmed != "."
        && trimmed != ".."
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains("..")
        && !name.chars().any(char::is_control)
}

fn valid_field_name(name: &str) -> bool {
    let bytes = name.as_bytes();
    !bytes.is_empty()
        && bytes.len() <= 128
        && (bytes[0].is_ascii_alphabetic() || bytes[0] == b'_')
        && bytes[1..]
            .iter()
            .all(|b| b.is_ascii_alphanumeric() || *b == b'_' || *b == b'.')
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

/// Only white space: a mistake, where an empty text is a choice.
fn blank_not_empty(text: &str) -> bool {
    !text.is_empty() && text.trim().is_empty()
}

fn valid_color(color: &str) -> bool {
    color.len() == 7 && color.starts_with('#') && color[1..].bytes().all(|b| b.is_ascii_hexdigit())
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

pub(crate) fn valid_slug(slug: &str) -> bool {
    !slug.is_empty()
        && slug.len() <= 64
        && !slug.starts_with('-')
        && slug
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn check_global_search_columns(slug: &str, columns: &[&'static str]) -> Result<(), String> {
    let mut seen = HashSet::new();
    for &column in columns {
        if !crate::search::sql::plain_identifier(column) {
            return Err(format!(
                "`{slug}` global search: column `{column}` must have a plain identifier (letters, digits, `_`). \
                 Remove it from `globally_searchable_columns()`."
            ));
        }
        if !seen.insert(column) {
            return Err(format!(
                "`{slug}` global search: duplicate column `{column}` in `globally_searchable_columns()`. \
                 List each column once."
            ));
        }
        if let Some(reason) = sensitive_fields::forbidden_in_global_search(column) {
            return Err(format!(
                "`{slug}` global search: sensitive column `{column}` ({}) cannot be indexed in global search. \
                 Remove it from `globally_searchable_columns()`.",
                reason.text(Lang::En)
            ));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::check_global_search_columns;

    #[test]
    fn global_search_column_validation_rejects_bad_identifiers_duplicates_and_sensitive_fields() {
        check_global_search_columns("orders", &["code", "customer_name", "customer_email"])
            .expect("normal string columns pass");

        let bad_ident =
            check_global_search_columns("orders", &["orders.code"]).expect_err("dotted identifier must be rejected");
        assert!(bad_ident.contains("plain identifier"));
        assert!(bad_ident.contains("globally_searchable_columns"));

        let dup = check_global_search_columns("orders", &["code", "code"]).expect_err("duplicate must be rejected");
        assert!(dup.contains("duplicate column `code`"));

        for sensitive in [
            "password",
            "password_hash",
            "remember_token",
            "two_factor_secret",
            "recovery_codes",
            "api_token",
            "client_secret",
            "ssn",
            "cccd",
        ] {
            let err =
                check_global_search_columns("users", &[sensitive]).expect_err("sensitive column must be rejected");
            assert!(err.contains(sensitive), "missing column in `{err}`");
            assert!(
                err.contains("globally_searchable_columns"),
                "missing fix hint in `{err}`"
            );
        }
    }
}
