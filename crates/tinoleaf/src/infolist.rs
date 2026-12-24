use std::collections::{BTreeMap, HashMap, HashSet};
use std::marker::PhantomData;

use laravel::model::Model;
use serde_json::{Map, Value};

use crate::column::Relation;
use crate::entry::{BadgeEntry, EntrySpec, InfolistEntry};
use crate::field::format_json_for_read;
use crate::http::record_title::record_titles;
use crate::link_url::{checked_link_url, checked_optional_url};
use crate::panel::Panel;
use crate::resource::{Resource, resolve_header_actions};
use crate::row_extra::ErasedRecordFn;
use crate::schema::{
    self, Can, CellNote, CustomAction, Hue, Icon, InfolistRecord, NavGroup, Page, PageKind, PageMeta, PanelInfo,
    ResourceMeta, RowCan, RowTile,
};
use crate::table::Table;

/// The read-only record view layout of a resource of model `M`:
///
/// ```ignore
/// infolist
///     .columns(2)
///     .section(InfolistSection::make("Thông tin đơn hàng")
///         .entry(TextEntry::make(Order::code).label("Mã đơn").mono().copyable())
///         .entry(TextEntry::make(Order::customer_id).label("Khách hàng").relationship(Customer::name)))
///     .section(InfolistSection::make("Giá trị đơn").aside()
///         .entry(MoneyEntry::make(Order::total).label("Tổng cộng")))
/// ```
///
/// Only data: building an infolist reads no database. Values and relationships are checked when the panel boots.
#[derive(Clone, Debug)]
pub struct Infolist<M> {
    columns: Option<u8>,
    sections: Vec<InfolistSectionSpec>,
    head: HeadSpec,
    hide_empty: bool,
    relation_tabs: bool,
    model: PhantomData<fn() -> M>,
}

/// What stands above the sections: the icon tile, status and second line of the title, and the strip of facts.
#[derive(Clone, Debug, Default)]
pub(crate) struct HeadSpec {
    tile: Option<ErasedRecordFn<RowTile>>,
    badge: Option<EntrySpec>,
    subtitle: Option<ErasedRecordFn<String>>,
    facts: Vec<(EntrySpec, Option<ErasedRecordFn<CellNote>>)>,
}

/// One value of [`Infolist::facts`]: an entry, with an optional colored note after it.
#[derive(Clone, Debug)]
pub struct Fact<M> {
    entry: EntrySpec,
    note: Option<ErasedRecordFn<CellNote>>,
    model: PhantomData<fn() -> M>,
}

impl<M: Model> Fact<M> {
    /// Any entry but an image, JSON, or a React component.
    pub fn make(entry: impl Into<InfolistEntry<M>>) -> Self {
        Self {
            entry: entry.into().spec,
            note: None,
            model: PhantomData,
        }
    }

    /// A short note after the value, computed for the record and today's date in the panel's time zone.
    #[must_use]
    pub fn note<F>(mut self, note: F) -> Self
    where
        F: Fn(&M, laravel::time::civil::Date) -> Option<CellNote> + Send + Sync + 'static,
    {
        self.note = Some(ErasedRecordFn::new(note));
        self
    }
}

impl<M> Default for Infolist<M> {
    fn default() -> Self {
        Self {
            columns: None,
            sections: Vec::new(),
            head: HeadSpec::default(),
            hide_empty: false,
            relation_tabs: false,
            model: PhantomData,
        }
    }
}

impl<M: Model> Infolist<M> {
    pub fn new() -> Self {
        Self::default()
    }

    /// 1, 2 or 3 columns of entries. Default 1.
    #[must_use]
    pub fn columns(mut self, columns: u8) -> Self {
        self.columns = Some(columns);
        self
    }

    #[must_use]
    pub fn section(mut self, section: InfolistSection<M>) -> Self {
        self.sections.push(section.spec);
        self
    }

    /// An entry outside any titled section: it goes to the last section when that one has no title, is
    /// not aside and has no custom column count, otherwise to a new untitled section.
    #[must_use]
    pub fn entry(mut self, entry: impl Into<InfolistEntry<M>>) -> Self {
        match self.sections.last_mut() {
            Some(last) if last.title.is_none() && !last.aside && last.columns.is_none() => {
                last.entries.push(entry.into().spec);
            }
            _ => self.sections.push(InfolistSectionSpec {
                entries: vec![entry.into().spec],
                ..InfolistSectionSpec::default()
            }),
        }
        self
    }

    /// An icon tile before the page title, computed for the record and today's date in the panel's time zone, as
    /// [`TextColumn::tile`](crate::TextColumn::tile) does in the table. Default: the icon of the resource.
    #[must_use]
    pub fn tile<F>(mut self, tile: F) -> Self
    where
        F: Fn(&M, laravel::time::civil::Date) -> Option<(Icon, Hue)> + Send + Sync + 'static,
    {
        self.head.tile = Some(ErasedRecordFn::new(move |record: &M, today| {
            tile(record, today).map(|(icon, hue)| RowTile { icon, hue })
        }));
        self
    }

    /// The status of the record, beside the page title:
    /// `.badge(BadgeEntry::make(Order::status).option("new", "Mới", Color::Info))`.
    #[must_use]
    pub fn badge(mut self, badge: BadgeEntry<M>) -> Self {
        self.head.badge = Some(InfolistEntry::from(badge).spec);
        self
    }

    /// A line under the page title, such as the customer and the date of an order. `None` leaves it out.
    #[must_use]
    pub fn subtitle<F>(mut self, subtitle: F) -> Self
    where
        F: Fn(&M) -> Option<String> + Send + Sync + 'static,
    {
        self.head.subtitle = Some(ErasedRecordFn::new(move |record: &M, _| subtitle(record)));
        self
    }

    /// Three to five values people look for first, in a strip under the page title:
    ///
    /// ```ignore
    /// infolist.facts([
    ///     Fact::make(MoneyEntry::make(Order::total).label("Giá trị")),
    ///     Fact::make(DateEntry::make(Order::due_on).label("Hạn")).note(|order: &Order, today| {
    ///         (order.due_on < today).then(|| CellNote::new("Quá hạn").color(Color::Danger))
    ///     }),
    ///     Fact::make(NumberEntry::make(Order::items_count).label("Số món")),
    /// ])
    /// ```
    #[must_use]
    pub fn facts(mut self, facts: impl IntoIterator<Item = Fact<M>>) -> Self {
        self.head.facts = facts.into_iter().map(|fact| (fact.entry, fact.note)).collect();
        self
    }

    /// Leaves out every entry without a value, and every section with nothing left to show. Default: a dash.
    #[must_use]
    pub fn hide_empty(mut self) -> Self {
        self.hide_empty = true;
        self
    }

    /// With two or more relations shown as tables, or one component of the app
    /// ([`RelationManager::app`](crate::RelationManager::app)), makes them tabs of the page: the first tab ("Tổng
    /// quan") holds the facts, the blocks and the `.compact()` relations. Default: the relations stand below the blocks.
    #[must_use]
    pub fn relation_tabs(mut self) -> Self {
        self.relation_tabs = true;
        self
    }

    /// True when the infolist has no declared entries.
    pub fn is_empty(&self) -> bool {
        self.sections.iter().all(|section| section.entries.is_empty())
    }

    /// The infolist as schema v1.
    pub fn schema(&self) -> schema::Infolist {
        self.clone().into_spec().schema
    }

    pub(crate) fn into_spec(self) -> InfolistSpec {
        let schema = schema::Infolist {
            columns: self.columns,
            sections: self
                .sections
                .iter()
                .map(|section| schema::InfolistSection {
                    title: section.title.clone(),
                    description: section.description.clone(),
                    aside: section.aside,
                    columns: section.columns,
                    entries: section.entries.iter().map(|entry| entry.schema.clone()).collect(),
                })
                .collect(),
            badge: self.head.badge.as_ref().map(|badge| badge.schema.clone()),
            facts: self.head.facts.iter().map(|(entry, _)| entry.schema.clone()).collect(),
            hide_empty: self.hide_empty,
            relation_tabs: self.relation_tabs,
        };
        let head = self.head;
        let entries = self
            .sections
            .into_iter()
            .flat_map(|section| section.entries)
            .chain(head.badge.clone())
            .chain(head.facts.iter().map(|(entry, _)| entry.clone()))
            .collect();
        InfolistSpec { schema, entries, head }
    }
}

/// A group of read-only entries with an optional title; `aside` draws it in the narrow side column.
#[derive(Clone, Debug)]
pub struct InfolistSection<M> {
    spec: InfolistSectionSpec,
    model: PhantomData<fn() -> M>,
}

#[derive(Clone, Debug, Default)]
struct InfolistSectionSpec {
    title: Option<String>,
    description: Option<String>,
    aside: bool,
    columns: Option<u8>,
    entries: Vec<EntrySpec>,
}

impl<M: Model> InfolistSection<M> {
    pub fn make(title: impl Into<String>) -> Self {
        Self {
            spec: InfolistSectionSpec {
                title: Some(title.into()),
                ..InfolistSectionSpec::default()
            },
            model: PhantomData,
        }
    }

    pub fn untitled() -> Self {
        Self {
            spec: InfolistSectionSpec::default(),
            model: PhantomData,
        }
    }

    #[must_use]
    pub fn description(mut self, description: impl Into<String>) -> Self {
        self.spec.description = Some(description.into());
        self
    }

    /// Draws the section in the narrow side column.
    #[must_use]
    pub fn aside(mut self) -> Self {
        self.spec.aside = true;
        self
    }

    /// 1, 2 or 3 columns of entries inside this section. Default: inherits the infolist or 1.
    #[must_use]
    pub fn columns(mut self, columns: u8) -> Self {
        self.spec.columns = Some(columns);
        self
    }

    #[must_use]
    pub fn entry(mut self, entry: impl Into<InfolistEntry<M>>) -> Self {
        self.spec.entries.push(entry.into().spec);
        self
    }
}

/// An infolist without its model type, as a panel keeps it: the schema plus every entry in order, with those of the
/// title and the strip of facts last.
#[derive(Clone, Debug)]
pub(crate) struct InfolistSpec {
    pub(crate) schema: schema::Infolist,
    pub(crate) entries: Vec<EntrySpec>,
    head: HeadSpec,
}

impl InfolistSpec {
    pub(crate) fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }
}

/// Builds the schema v1 `Infolist` of resource `R`, or `None` when `R::infolist` declares no entries.
#[allow(dead_code, reason = "called by the view-page schema endpoint")]
pub(crate) fn resource_infolist_schema<R: Resource>() -> Option<schema::Infolist> {
    let spec = R::infolist(Infolist::new()).into_spec();
    (!spec.is_empty()).then_some(spec.schema)
}

/// Builds a schema v1 `Page` with `kind: "view"` and the given `infolist` and header `actions`.
#[allow(
    clippy::too_many_arguments,
    dead_code,
    reason = "called by the view-page schema endpoint"
)]
pub(crate) fn view_page(
    panel: PanelInfo,
    navigation: Vec<NavGroup>,
    resource: ResourceMeta,
    record_key: String,
    title: String,
    can: Can,
    infolist: schema::Infolist,
    actions: Vec<CustomAction>,
) -> Page {
    Page {
        schema: crate::SCHEMA_VERSION,
        panel,
        navigation,
        page: PageMeta {
            kind: PageKind::View,
            title,
            resource: Some(resource),
            record_key: Some(record_key),
            can,
            trashed: false,
            layout: None,
        },
        table: None,
        form: None,
        infolist: Some(infolist),
        actions,
        widgets: Vec::new(),
        relations: Vec::new(),
        app_sections: Vec::new(),
        relation_counts: false,
        global_search: None,
        panels: Vec::new(),
        notifications: None,
        profile: None,
        cluster: None,
        description: None,
        blocks: Vec::new(),
        period: None,
        list_kpis: None,
        redirect: None,
    }
}

/// A JSON scalar as text for foreign-key lookups: `12` → `"12"`, `"ab"` → `"ab"`.
fn scalar_text(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

/// Projects one serialized model object into the declared infolist entries only, resolving `belongs_to`
/// titles from `related` (keyed by `(foreign_key, title_column)` → `related_key` → title value).
#[allow(dead_code, reason = "called by the _infolist HTTP endpoint")]
pub(crate) fn project_entries(
    fields: &Map<String, Value>,
    entries: &[EntrySpec],
    related: &HashMap<(&'static str, &'static str), HashMap<String, Value>>,
) -> Map<String, Value> {
    let mut data = Map::new();
    for entry in entries.iter().filter(|entry| entry.props.is_none()) {
        let value = match &entry.relation {
            Some(relation) => fields
                .get(relation.foreign_key)
                .filter(|fk| !fk.is_null())
                .and_then(|fk| {
                    related
                        .get(&(relation.foreign_key, relation.title))?
                        .get(&scalar_text(fk))
                })
                .cloned()
                .unwrap_or(Value::Null),
            None => {
                let raw = fields.get(entry.source).cloned().unwrap_or(Value::Null);
                match entry.json_storage {
                    Some(storage) => format_json_for_read(storage, raw),
                    None => raw,
                }
            }
        };
        data.insert(entry.schema.name.clone(), value);
    }
    data
}

#[allow(dead_code, reason = "called by project_record for the _infolist HTTP endpoint")]
async fn resolve_relation_titles<U: Send + Sync + 'static>(
    panel: &Panel<U>,
    user: &U,
    relation: &Relation,
    keys: Vec<String>,
) -> laravel::Result<HashMap<String, Value>> {
    let Some(related) = panel.resources().find(|resource| resource.model().0 == relation.model) else {
        return Ok(HashMap::new());
    };
    if keys.is_empty() || !related.can_view_any(user) {
        return Ok(HashMap::new());
    }
    related.titles(user, relation.title, keys).await
}

/// Projects one record of resource `R` into an `InfolistRecord` containing only the declared entries of
/// `R::infolist`. Relationship titles are loaded through the target resource's `can_view_any` and `query(user)`.
#[allow(dead_code, reason = "called by the _infolist HTTP endpoint")]
pub(crate) async fn project_record<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    model: &R::Model,
    mut can: RowCan,
) -> laravel::Result<InfolistRecord> {
    let spec = R::infolist(Infolist::new()).into_spec();
    let Value::Object(fields) = serde_json::to_value(model)? else {
        return Err(laravel::abort_with(500, "a model must serialize to a JSON object"));
    };
    let key = fields
        .get(<R::Model as Model>::META.key.name())
        .map(scalar_text)
        .unwrap_or_default();
    let mut related: HashMap<(&'static str, &'static str), HashMap<String, Value>> = HashMap::new();
    for relation in spec.entries.iter().filter_map(|entry| entry.relation.as_ref()) {
        let cache_key = (relation.foreign_key, relation.title);
        if related.contains_key(&cache_key) {
            continue;
        }
        let keys = match fields.get(relation.foreign_key) {
            Some(fk) if !fk.is_null() => vec![scalar_text(fk)],
            _ => Vec::new(),
        };
        related.insert(cache_key, resolve_relation_titles(panel, user, relation, keys).await?);
    }
    let data = project_entries(&fields, &spec.entries, &related);
    let mut urls = BTreeMap::new();
    let mut props = BTreeMap::new();
    let mut warned_url_entries: HashSet<&str> = HashSet::new();
    for entry in &spec.entries {
        if let Some(built) = entry.props.as_ref().and_then(|props| props.build(model, user)) {
            props.insert(entry.schema.name.clone(), built);
        }
        if let Some(resolver) = &entry.url
            && let Some(url) = checked_link_url(resolver, model, &entry.schema.name, &mut warned_url_entries)
        {
            urls.insert(entry.schema.name.clone(), url);
        }
    }
    let app_sections = R::relations()
        .iter()
        .filter_map(|relation| relation.as_app())
        .filter(|app| app.is_visible(model, user))
        .map(|app| (app.name.clone(), app.props(model, user)))
        .collect();
    let head = &spec.head;
    let today = laravel::now().in_tz(&panel.timezone)?.date();
    let subtitle = head.subtitle.as_ref().and_then(|subtitle| subtitle.call(model, today));
    let notes = head
        .facts
        .iter()
        .filter_map(|(entry, note)| Some((entry.schema.name.clone(), note.as_ref()?.call(model, today)?)))
        .filter(|(_, note)| !note.text.trim().is_empty())
        .collect();
    let version = if R::CONFLICT_CHECK {
        Some(crate::http::conflict::compute_record_version::<R>(&panel.id, model).await?)
    } else {
        None
    };
    let table = R::table(Table::new()).into_spec();
    let (title, actions) = if table.schema.quick_view {
        can.view = true;
        let row_actions = table.row_actions::<R::Model, R::User>();
        let mut warned_action_urls: HashSet<&str> = HashSet::new();
        for action in &row_actions {
            let allowed = if can.trashed {
                false
            } else if action.is_link() {
                action.can_run(user, model)
                    && checked_optional_url(
                        action.resolve_url(model),
                        "action",
                        action.name(),
                        &mut warned_action_urls,
                    )
                    .is_some()
            } else {
                action.can_run(user, model)
            };
            can.actions.insert(action.name().to_owned(), allowed);
        }
        (
            Some(
                record_titles::<R>(panel, user, std::slice::from_ref(model))
                    .await?
                    .remove(0),
            ),
            if can.trashed {
                Vec::new()
            } else {
                resolve_header_actions::<R>(user, model)
            },
        )
    } else {
        (None, Vec::new())
    };
    Ok(InfolistRecord {
        key,
        data,
        urls,
        can,
        version,
        title,
        actions,
        props,
        app_sections,
        tile: head.tile.as_ref().and_then(|tile| tile.call(model, today)),
        subtitle: subtitle.filter(|text| !text.trim().is_empty()),
        notes,
    })
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use laravel::model::model;
    use laravel::time::Timestamp;
    use serde_json::{Map, Value, json};

    use super::{Infolist, InfolistSection, project_entries, view_page};
    use crate::entry::{BadgeEntry, DateEntry, MoneyEntry, NumberEntry, TextEntry};
    use crate::schema::{Brand, Can, Color, Locale, NavGroup, NavItem, PageKind, PanelInfo, ResourceMeta};

    #[model]
    struct Customer {
        pub id: u64,
        pub name: String,
    }

    #[model]
    struct Order {
        pub id: u64,
        pub code: String,
        pub customer_id: Option<u64>,
        pub items_count: u32,
        pub total: i64,
        pub status: String,
        pub placed_at: Timestamp,
        pub secret_internal_note: String,
    }

    #[test]
    fn project_entries_keeps_only_declared_entries_and_resolves_relations() {
        let spec = Infolist::<Order>::new()
            .section(
                InfolistSection::make("Đơn hàng")
                    .entry(TextEntry::make(Order::code).label("Mã đơn").mono().copyable())
                    .entry(
                        TextEntry::make(Order::customer_id)
                            .label("Khách hàng")
                            .relationship(Customer::name),
                    )
                    .entry(BadgeEntry::make(Order::status).option("new", "Chờ xử lý", Color::Warning))
                    .entry(NumberEntry::make(Order::items_count).suffix("món"))
                    .entry(MoneyEntry::make(Order::total))
                    .entry(DateEntry::make(Order::placed_at)),
            )
            .into_spec();

        let mut fields = Map::new();
        fields.insert("id".into(), json!(1));
        fields.insert("code".into(), json!("10482"));
        fields.insert("customer_id".into(), json!(7));
        fields.insert("items_count".into(), json!(3));
        fields.insert("total".into(), json!(450_000));
        fields.insert("status".into(), json!("new"));
        fields.insert("placed_at".into(), json!("2026-12-14T09:30:00+07:00"));
        fields.insert("secret_internal_note".into(), json!("do not leak"));

        let mut customer_titles = HashMap::new();
        customer_titles.insert("7".into(), json!("Lan Nguyễn"));
        let mut related = HashMap::new();
        related.insert(("customer_id", "name"), customer_titles);

        let data = project_entries(&fields, &spec.entries, &related);
        assert_eq!(data.get("code"), Some(&json!("10482")));
        assert_eq!(data.get("customer.name"), Some(&json!("Lan Nguyễn")));
        assert_eq!(data.get("items_count"), Some(&json!(3)));
        assert_eq!(data.get("total"), Some(&json!(450_000)));
        assert_eq!(data.get("status"), Some(&json!("new")));
        assert_eq!(data.get("placed_at"), Some(&json!("2026-12-14T09:30:00+07:00")));
        assert!(!data.contains_key("secret_internal_note"));
        assert!(!data.contains_key("customer_id"));
        assert!(!data.contains_key("id"));

        // Missing or denied relation falls back to null.
        fields.insert("customer_id".into(), json!(99));
        let data_missing = project_entries(&fields, &spec.entries, &related);
        assert_eq!(data_missing.get("customer.name"), Some(&Value::Null));

        // Null foreign key produces null.
        fields.insert("customer_id".into(), Value::Null);
        let data_null = project_entries(&fields, &spec.entries, &related);
        assert_eq!(data_null.get("customer.name"), Some(&Value::Null));
    }

    #[test]
    fn view_page_emits_kind_view_with_infolist() {
        let infolist = Infolist::<Order>::new()
            .columns(2)
            .entry(TextEntry::make(Order::code).label("Mã đơn").mono())
            .schema();
        let page = view_page(
            PanelInfo {
                id: "admin".into(),
                path: "/admin".into(),
                brand: Brand {
                    name: "Shop".into(),
                    logo_url: None,
                    color: None,
                    chrome_color: None,
                    login_scene: false,
                    login_hero: None,
                    login_footer: None,
                },
                appearance: None,
                locale: Locale::Vi,
                timezone: "Asia/Ho_Chi_Minh".into(),
                area: None,
                environment_label: None,
                has_profile: false,
                compact_topbar: false,
                hide_staff_badge: false,
                single_locale: false,
                empty_entry_text: None,
                context_picker: None,
            },
            vec![NavGroup {
                label: None,
                items: vec![NavItem {
                    label: "Đơn hàng".into(),
                    page: "orders".into(),
                    icon: None,
                    badge: None,
                    badge_color: None,
                }],
            }],
            ResourceMeta {
                slug: "orders".into(),
                label: "Đơn hàng".into(),
                singular_label: "đơn hàng".into(),
            },
            "1".into(),
            "10482".into(),
            Can {
                create: false,
                update: true,
                delete: true,
            },
            infolist.clone(),
            Vec::new(),
        );
        assert_eq!(page.page.kind, PageKind::View);
        assert_eq!(page.page.record_key.as_deref(), Some("1"));
        assert_eq!(page.infolist, Some(infolist));
        assert!(page.table.is_none());
        assert!(page.form.is_none());
    }
}
