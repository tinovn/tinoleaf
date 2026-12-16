//! `GET {path}/_schema?page=<page id>`: one page as schema v1, filtered by the user's permissions. What a
//! user may not do is hidden here and refused again by every endpoint that reads or writes.

use laravel::auth::{Auth, Authenticatable};
use laravel::http::{Json, Request};
use std::sync::Arc;

use super::support::{forbidden, not_found};
use crate::i18n::Text;
use crate::panel::{Panel, Panels};
use crate::schema::{
    BulkAction, Can, GlobalSearchConfig, Icon, NavGroup, NavItem, NotificationsConfig, Page, PageKind, PageMeta,
    RowAction,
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
    let (meta, table, form, actions) = match segments.as_slice() {
        [""] => (
            PageMeta {
                kind: PageKind::Dashboard,
                title: Text::Dashboard.get(locale).to_owned(),
                resource: None,
                record_key: None,
                can: NOTHING,
                trashed: false,
            },
            None,
            None,
            Vec::new(),
        ),
        ["profile"] if panel.profile.is_some() => (
            PageMeta {
                kind: PageKind::Profile,
                title: Text::ProfileTitle.get(locale).to_owned(),
                resource: None,
                record_key: None,
                can: NOTHING,
                trashed: false,
            },
            None,
            None,
            Vec::new(),
        ),
        [slug] | [slug, "create"] => {
            let resource = panel.find_resource(slug).ok_or_else(not_found)?;
            if !resource.can_view_any(&user) {
                return Err(forbidden());
            }
            let meta = resource.meta();
            if segments.len() == 1 {
                let spec = resource.table();
                let mut table = spec.schema;
                table.header_actions = resource.list_header_actions(&user);
                table.csv_export = spec
                    .csv_export
                    .filter(|export| export.can_export(&user))
                    .map(|export| export.spec().clone());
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
                (
                    PageMeta {
                        kind: PageKind::List,
                        title: meta.label.clone(),
                        resource: Some(meta),
                        record_key: None,
                        can,
                        trashed: false,
                    },
                    Some(table),
                    None,
                    Vec::new(),
                )
            } else {
                if !resource.can_create(&user) {
                    return Err(forbidden());
                }
                let title = format!("{} {}", Text::Create.get(locale), meta.singular_label);
                let can = Can {
                    create: true,
                    update: false,
                    delete: false,
                };
                (
                    PageMeta {
                        kind: PageKind::Create,
                        title,
                        resource: Some(meta),
                        record_key: None,
                        can,
                        trashed: false,
                    },
                    None,
                    Some(resource.form().schema),
                    Vec::new(),
                )
            }
        }
        [slug, key] => {
            // `{slug}/{key}`: the view page, only for a resource that declares an infolist.
            let resource = panel.find_resource(slug).ok_or_else(not_found)?;
            let infolist = resource.infolist();
            if infolist.is_empty() {
                return Err(not_found());
            }
            let (row, title, actions) = resource.viewable(&user, key).await?;
            let can = Can {
                create: false,
                update: row.update,
                delete: row.delete,
            };
            // The page-header custom actions the user may run on this record, as on the edit page.
            let mut page = crate::infolist::view_page(
                panel.info(),
                navigation(&panel, &user).await?,
                resource.meta(),
                (*key).to_owned(),
                title,
                can,
                infolist.schema,
                actions,
            );
            page.page.trashed = row.trashed;
            page.global_search = global_search(&panel, &user);
            page.relations = resource.relation_schemas(&user, row.update, true);
            page.panels = panels.links(&panel, &user);
            page.notifications = notifications(&panel, &user).await?;
            return Ok(Json(page));
        }
        [slug, key, "edit"] => {
            let resource = panel.find_resource(slug).ok_or_else(not_found)?;
            let (row, title, page_actions) = resource.viewable(&user, key).await?;
            // The edit page is for users who may change this record; the others open the view page.
            if !row.update {
                return Err(forbidden());
            }
            relations = resource.relation_schemas(&user, row.update, false);
            let meta = resource.meta();
            (
                PageMeta {
                    kind: PageKind::Edit,
                    title,
                    resource: Some(meta),
                    record_key: Some((*key).to_owned()),
                    can: Can {
                        create: false,
                        update: row.update,
                        delete: row.delete,
                    },
                    trashed: row.trashed,
                },
                None,
                Some(resource.form().schema),
                page_actions,
            )
        }
        _ => return Err(not_found()),
    };
    let meta_kind = meta.kind;
    Ok(Json(Page {
        schema: crate::SCHEMA_VERSION,
        panel: panel.info(),
        navigation: navigation(&panel, &user).await?,
        page: meta,
        table,
        form,
        infolist: None,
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
        relations,
        global_search: global_search(&panel, &user),
        panels: panels.links(&panel, &user),
        notifications: notifications(&panel, &user).await?,
        profile: match meta_kind {
            PageKind::Profile => Some(super::profile::capabilities(&panel, &user).await?),
            _ => None,
        },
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

/// The dashboard, then each group with the resources the user may list; a group with none is left out.
/// Badges are read on every call.
pub(crate) async fn navigation<U: Authenticatable>(panel: &Panel<U>, user: &U) -> laravel::Result<Vec<NavGroup>> {
    let dashboard = NavItem {
        label: Text::Dashboard.get(panel.locale).to_owned(),
        page: String::new(),
        icon: Some(Icon::Gauge),
        badge: None,
    };
    let mut groups = vec![NavGroup {
        label: None,
        items: vec![dashboard],
    }];
    for group in &panel.groups {
        let mut items = Vec::new();
        for resource in group
            .resources
            .iter()
            .filter(|resource| !resource.hidden_in_navigation() && resource.can_view_any(user))
        {
            let meta = resource.meta();
            // A failing count must not break every page: report it and leave the badge out.
            let badge = resource.navigation_badge(user).await.unwrap_or_else(|error| {
                laravel::report(error.context(format!("Tinoleaf navigation badge `{}`", meta.slug)));
                None
            });
            items.push(NavItem {
                label: meta.label,
                page: meta.slug,
                icon: Some(resource.icon()),
                badge,
            });
        }
        if group.label.is_none() && groups.len() == 1 {
            groups[0].items.extend(items);
        } else if !items.is_empty() {
            groups.push(NavGroup {
                label: group.label.clone(),
                items,
            });
        }
    }
    Ok(groups)
}
