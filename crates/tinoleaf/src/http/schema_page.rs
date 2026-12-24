//! `GET {path}/_schema?page=<page id>`: one page as schema v1, filtered by the user's permissions. What a
//! user may not do is hidden here and refused again by every endpoint that reads or writes.

use std::collections::HashMap;
use std::sync::Arc;

use laravel::auth::{Auth, Authenticatable};
use laravel::http::{Json, Request};

use super::support::{forbidden, not_found};
use crate::i18n::Text;
use crate::panel::{ClusterSpec, GroupItem, NavMember, Panel, PanelNavEntry, Panels};
use crate::schema::{
    BulkAction, Can, ClusterNav, ClusterSection, Color, GlobalSearchConfig, Icon, NavGroup, NavItem,
    NotificationsConfig, Page, PageKind, PageLayout, PageMeta, RowAction,
};

#[laravel::query]
pub(crate) struct PageQuery {
    #[default]
    pub page: String,
}

const NOTHING: Can = Can {
    create: false,
    update: false,
    delete: false,
};

pub(crate) async fn show<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    panels: &Panels,
    request: Request,
) -> laravel::Result<Json<Page>> {
    let user = auth
        .user()
        .await?
        .ok_or_else(|| laravel::abort_with(401, "Unauthenticated."))?;
    let query: PageQuery = request.query().await?;
    let locale = panel.locale;
    let segments: Vec<&str> = query.page.split('/').collect();
    // Only an edit page sets them; the view page answers on its own below.
    let mut relations = Vec::new();
    let mut page_description = None;
    let mut page_blocks = Vec::new();
    let mut list_kpis = None;
    let mut list_infolist = None;
    let (meta, table, form, actions, cluster_slug) = match segments.as_slice() {
        [""] => (
            PageMeta {
                kind: PageKind::Dashboard,
                title: Text::Dashboard.get(locale).to_owned(),
                resource: None,
                record_key: None,
                can: NOTHING,
                trashed: false,
                layout: None,
            },
            None,
            None,
            Vec::new(),
            None,
        ),
        ["profile"] if panel.profile.is_some() => (
            PageMeta {
                kind: PageKind::Profile,
                title: Text::ProfileTitle.get(locale).to_owned(),
                resource: None,
                record_key: None,
                can: NOTHING,
                trashed: false,
                layout: None,
            },
            None,
            None,
            Vec::new(),
            None,
        ),
        [slug] => {
            if let Some(resource) = panel.find_resource(slug) {
                if !resource.can_view_any(&user) {
                    return Err(forbidden());
                }
                let meta = resource.meta();
                let spec = resource.table();
                let mut table = spec.schema.clone();
                spec.gate_schema_for_user(&panel, &user, &mut table);
                table.customizable = spec.build_customizable_spec(panel.table_preferences);
                table.saved_views = spec.build_saved_views_capability(&panel, &user);
                table.header_actions = resource.list_header_actions(&user);
                let has_masked_column = spec.columns.iter().any(|col| col.mask.is_some());
                table.csv_export = spec.csv_export.filter(|export| export.can_export(&user)).map(|export| {
                    let mut csv_spec = export.spec().clone();
                    csv_spec.can_export_unmasked = has_masked_column && export.can_export_unmasked(&user);
                    csv_spec
                });
                table.csv_import = spec
                    .csv_import
                    .filter(|import| import.can_import(&user) && resource.can_create(&user))
                    .map(|import| import.spec().clone());
                let can = Can {
                    create: resource.can_create(&user),
                    update: table.actions.contains(&RowAction::Edit),
                    delete: table.actions.contains(&RowAction::Delete)
                        || table.bulk_actions.contains(&BulkAction::BulkDelete),
                };
                let cluster_slug = panel.cluster_for_resource(slug).map(|cluster| cluster.slug.as_str());
                list_kpis = resource.list_kpis_spec(&user, &table);
                if table.quick_view {
                    let infolist = resource.infolist();
                    if !infolist.is_empty() {
                        list_infolist = Some(infolist.schema);
                    }
                }
                (
                    PageMeta {
                        kind: PageKind::List,
                        title: meta.label.clone(),
                        resource: Some(meta),
                        record_key: None,
                        can,
                        trashed: false,
                        layout: None,
                    },
                    Some(table),
                    None,
                    Vec::new(),
                    cluster_slug,
                )
            } else if let Some(cluster) = panel.find_cluster(slug) {
                if !cluster.has_visible_resource(&user) {
                    return Err(not_found());
                }
                (
                    PageMeta {
                        kind: PageKind::Cluster,
                        title: cluster.label.clone(),
                        resource: None,
                        record_key: None,
                        can: NOTHING,
                        trashed: false,
                        layout: None,
                    },
                    None,
                    None,
                    Vec::new(),
                    Some(cluster.slug.as_str()),
                )
            } else if let Some(custom_page) = panel.find_custom_page(slug) {
                if !custom_page.allows(&user) {
                    return Err(forbidden());
                }
                page_description = custom_page.description.clone();
                page_blocks = custom_page.visible_blocks(&panel, &user);
                let actions = custom_page.visible_header_actions(&user);
                let cluster_slug = panel.cluster_for_custom_page(slug).map(|cluster| cluster.slug.as_str());
                (
                    PageMeta {
                        kind: PageKind::Custom,
                        title: custom_page.title.clone(),
                        resource: None,
                        record_key: None,
                        can: NOTHING,
                        trashed: false,
                        layout: custom_page.full.then_some(PageLayout::Full),
                    },
                    None,
                    None,
                    actions,
                    cluster_slug,
                )
            } else {
                return Err(not_found());
            }
        }
        [slug, "create"] => {
            let resource = panel.find_resource(slug).ok_or_else(not_found)?;
            if !resource.can_view_any(&user) || !resource.can_create(&user) {
                return Err(forbidden());
            }
            let meta = resource.meta();
            let title = format!("{} {}", Text::Create.get(locale), meta.singular_label);
            let can = Can {
                create: true,
                update: false,
                delete: false,
            };
            let cluster_slug = panel.cluster_for_resource(slug).map(|cluster| cluster.slug.as_str());
            let mut form = resource.form().schema;
            if resource.create_another() {
                form.create_another = true;
            }
            (
                PageMeta {
                    kind: PageKind::Create,
                    title,
                    resource: Some(meta),
                    record_key: None,
                    can,
                    trashed: false,
                    layout: None,
                },
                None,
                Some(form),
                Vec::new(),
                cluster_slug,
            )
        }
        [slug, key] => {
            // `{slug}/{key}`: the view page, only for a resource that declares an infolist.
            let resource = panel.find_resource(slug).ok_or_else(not_found)?;
            let infolist = resource.infolist();
            if infolist.is_empty() {
                return Err(not_found());
            }
            let viewable = resource.viewable(&panel, &user, key, true).await?;
            let can = Can {
                create: false,
                update: viewable.can.update,
                delete: viewable.can.delete,
            };
            let mut nav = build_navigation(&panel, &user).await;
            let cluster = panel
                .cluster_for_resource(slug)
                .and_then(|cluster| nav.clusters.remove(&cluster.slug));
            // The page-header custom actions the user may run on this record, as on the edit page.
            let mut page = crate::infolist::view_page(
                panel.info(),
                nav.groups,
                resource.meta(),
                (*key).to_owned(),
                viewable.title,
                can,
                infolist.schema,
                viewable.actions,
            );
            page.page.trashed = viewable.can.trashed;
            page.global_search = global_search(&panel, &user);
            page.relation_counts = !viewable.relations.is_empty();
            page.relations = viewable.relations;
            page.app_sections = viewable.app_sections;
            page.panels = panels.links(&panel, &user);
            page.notifications = notifications(&panel, &user).await?;
            page.cluster = cluster;
            return Ok(Json(page));
        }
        [slug, key, "edit"] => {
            let resource = panel.find_resource(slug).ok_or_else(not_found)?;
            let viewable = resource.viewable(&panel, &user, key, false).await?;
            relations = viewable.relations;
            let meta = resource.meta();
            let cluster_slug = panel.cluster_for_resource(slug).map(|cluster| cluster.slug.as_str());
            (
                PageMeta {
                    kind: PageKind::Edit,
                    title: viewable.title,
                    resource: Some(meta),
                    record_key: Some((*key).to_owned()),
                    can: Can {
                        create: false,
                        update: viewable.can.update,
                        delete: viewable.can.delete,
                    },
                    trashed: viewable.can.trashed,
                    layout: None,
                },
                None,
                Some(resource.form().schema),
                viewable.actions,
                cluster_slug,
            )
        }
        _ => return Err(not_found()),
    };
    let meta_kind = meta.kind;
    let mut nav = build_navigation(&panel, &user).await;
    let cluster = cluster_slug.and_then(|slug| nav.clusters.remove(slug));
    let redirect = match meta_kind {
        PageKind::Dashboard => home_page(&panel, &user, &nav.groups),
        _ => None,
    };
    Ok(Json(Page {
        schema: crate::SCHEMA_VERSION,
        panel: panel.info(),
        navigation: nav.groups,
        page: meta,
        table,
        form,
        infolist: list_infolist,
        actions,
        widgets: match meta_kind {
            PageKind::Dashboard => panel
                .widgets
                .iter()
                .filter(|widget| widget.0.visible(&user))
                .map(|widget| widget.0.schema())
                .collect(),
            _ => Vec::new(),
        },
        relation_counts: !relations.is_empty(),
        relations,
        app_sections: Vec::new(),
        global_search: global_search(&panel, &user),
        panels: panels.links(&panel, &user),
        notifications: notifications(&panel, &user).await?,
        profile: match meta_kind {
            PageKind::Profile => Some(super::profile::capabilities(&panel, &user).await?),
            _ => None,
        },
        cluster,
        description: page_description,
        blocks: page_blocks,
        period: match meta_kind {
            PageKind::Dashboard => panel
                .dashboard_period
                .as_ref()
                .map(|period| period.schema(panel.locale)),
            _ => None,
        },
        list_kpis,
        redirect,
    }))
}

/// The bell's unread count, on every page of a panel with database notifications.
async fn notifications<U: Authenticatable>(panel: &Panel<U>, user: &U) -> laravel::Result<Option<NotificationsConfig>> {
    if !panel.database_notifications {
        return Ok(None);
    }
    Ok(Some(NotificationsConfig {
        unread_count: crate::notifications::unread_count(&panel.id, &super::auth::auth_id_text(user)?).await?,
        poll_seconds: panel.notifications_poll_seconds,
    }))
}

/// The search bar, when at least one resource the user may list is searched panel-wide.
pub(crate) fn global_search<U: Authenticatable>(panel: &Panel<U>, user: &U) -> Option<GlobalSearchConfig> {
    panel
        .resources()
        .any(|resource| !resource.globally_searchable_columns().is_empty() && resource.can_view_any(user))
        .then(|| GlobalSearchConfig {
            placeholder: panel.global_search_placeholder_text().map(str::to_owned),
        })
}

/// Where [`Panel::home`] sends the user: the page it names if they may open it, else the first item of their menu.
fn home_page<U: Authenticatable>(panel: &Panel<U>, user: &U, menu: &[NavGroup]) -> Option<String> {
    let page = panel.home.as_ref()?(user);
    let opens = panel
        .find_resource(&page)
        .is_some_and(|resource| resource.can_view_any(user))
        || panel
            .find_custom_page(&page)
            .is_some_and(|custom_page| custom_page.allows(user));
    if opens {
        return Some(page);
    }
    menu.iter()
        .flat_map(|group| &group.items)
        .next()
        .map(|item| item.page.clone())
}

struct NavigationBuild {
    groups: Vec<NavGroup>,
    clusters: HashMap<String, ClusterNav>,
}

struct ResolvedCluster {
    nav: ClusterNav,
    badge: Option<u64>,
    badge_color: Option<Color>,
}

impl ResolvedCluster {
    /// The menu item standing for the cluster: it opens the cluster's page, which leads to its first item.
    fn item(&self) -> NavItem {
        NavItem {
            label: self.nav.label.clone(),
            page: self.nav.slug.clone(),
            icon: self.nav.icon,
            badge: self.badge,
            badge_color: self.badge_color,
        }
    }
}

async fn resolve_nav_member<U: Authenticatable>(member: &NavMember<U>, user: &U) -> Option<NavItem> {
    match member {
        NavMember::Resource(resource) => {
            if resource.hidden_in_navigation() || !resource.can_view_any(user) {
                return None;
            }
            let meta = resource.meta();
            // A failing count must not break every page: report it and leave the badge out.
            let badge = resource.navigation_badge(user).await.unwrap_or_else(|error| {
                laravel::report(error.context(format!("Tinoleaf navigation badge `{}`", meta.slug)));
                None
            });
            Some(NavItem {
                label: meta.label,
                page: meta.slug,
                icon: Some(resource.icon()),
                badge,
                badge_color: badge
                    .filter(|count| *count > 0)
                    .and_then(|_| resource.navigation_badge_color(user)),
            })
        }
        NavMember::CustomPage(page) => {
            if page.hidden_in_navigation || !page.allows(user) {
                return None;
            }
            let badge = page.badge(user).await.unwrap_or_else(|error| {
                laravel::report(error.context(format!("Tinoleaf custom page badge `{}`", page.slug)));
                None
            });
            Some(NavItem {
                label: page.title.clone(),
                page: page.slug.clone(),
                icon: Some(page.icon),
                badge,
                badge_color: badge.filter(|count| *count > 0).and_then(|_| page.badge_color(user)),
            })
        }
    }
}

/// How much a color asks for attention, to pick the one a menu item shows for several pages.
fn strength(color: Color) -> u8 {
    match color {
        Color::Danger => 4,
        Color::Warning => 3,
        Color::Info => 2,
        Color::Success => 1,
        Color::Neutral => 0,
    }
}

/// Builds a cluster's visible secondary navigation, sums the badges of its visible members and keeps their
/// strongest color, in one pass.
async fn resolve_cluster<U: Authenticatable>(cluster: &ClusterSpec<U>, user: &U) -> Option<ResolvedCluster> {
    let mut sections = Vec::new();
    let mut badge_sum: Option<u64> = None;
    let mut badge_color = None;
    for section in &cluster.sections {
        let mut items = Vec::new();
        for member in &section.members {
            let Some(item) = resolve_nav_member(member, user).await else {
                continue;
            };
            if let Some(count) = item.badge {
                badge_sum = Some(badge_sum.unwrap_or(0).saturating_add(count));
            }
            badge_color = badge_color
                .into_iter()
                .chain(item.badge_color)
                .max_by_key(|color| strength(*color));
            items.push(item);
        }
        if !items.is_empty() {
            sections.push(ClusterSection {
                label: section.label.clone(),
                items,
            });
        }
    }
    if sections.is_empty() {
        return None;
    }
    Some(ResolvedCluster {
        nav: ClusterNav {
            slug: cluster.slug.clone(),
            label: cluster.label.clone(),
            icon: Some(cluster.icon),
            sections,
            layout: cluster.layout,
        },
        badge: badge_sum,
        badge_color,
    })
}

/// The dashboard unless the panel has a `home`, then each group or menu cluster with the items the user may list;
/// empty entries are left out. Badges are read on every call, once per visible resource or custom page.
async fn build_navigation<U: Authenticatable>(panel: &Panel<U>, user: &U) -> NavigationBuild {
    let dashboard = NavItem {
        label: Text::Dashboard.get(panel.locale).to_owned(),
        page: String::new(),
        icon: Some(Icon::Gauge),
        badge: None,
        badge_color: None,
    };
    let mut groups = Vec::new();
    if panel.home.is_none() {
        groups.push(NavGroup {
            label: None,
            items: vec![dashboard],
        });
    }
    let mut clusters = HashMap::new();
    for entry in &panel.entries {
        match entry {
            PanelNavEntry::Group(group) => {
                let mut items = Vec::new();
                for item in &group.items {
                    match item {
                        GroupItem::Member(member) => items.extend(resolve_nav_member(member, user).await),
                        GroupItem::Tabs(tabs) => {
                            if let Some(resolved) = resolve_cluster(tabs, user).await {
                                items.push(resolved.item());
                                clusters.insert(resolved.nav.slug.clone(), resolved.nav);
                            }
                        }
                    }
                }
                if panel.home.is_none() && group.label.is_none() && groups.len() == 1 {
                    groups[0].items.extend(items);
                } else if !items.is_empty() {
                    groups.push(NavGroup {
                        label: group.label.clone(),
                        items,
                    });
                }
            }
            PanelNavEntry::Cluster(cluster) => {
                if let Some(resolved) = resolve_cluster(cluster, user).await {
                    groups.push(NavGroup {
                        label: None,
                        items: vec![resolved.item()],
                    });
                    clusters.insert(resolved.nav.slug.clone(), resolved.nav);
                }
            }
        }
    }
    NavigationBuild { groups, clusters }
}
