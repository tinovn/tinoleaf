//! `_notifications`, `_notifications/{id}/read` and `_notifications/read-all`: the signed-in user's inbox
//! in this panel (`schema/v1/http-contract.md` §4). A panel without `database_notifications()` answers
//! 404. Every query names this panel and this user: another user's notification, or one of another
//! panel, is 404 and stays as it was.

use std::sync::Arc;

use laravel::auth::{Auth, Authenticatable};
use laravel::http::{Json, Request};
use laravel::routing::Params;
use laravel::time::Timestamp;

use super::auth::auth_id_text;
use super::support::{current_user, not_found};
use crate::notifications::{PER_PAGE, StoredNotification, inbox, unread_count};
use crate::panel::Panel;
use crate::schema::{NotificationsListResponse, NotificationsUnreadCount};

#[laravel::query]
pub(crate) struct ListQuery {
    #[default]
    pub unread_only: bool,
}

/// The signed-in user's id as notifications store it, once the panel keeps notifications.
async fn recipient<U: Authenticatable>(auth: &Auth<U>, panel: &Panel<U>) -> laravel::Result<String> {
    if !panel.database_notifications {
        return Err(not_found());
    }
    auth_id_text(&current_user(auth).await?)
}

pub(crate) async fn list<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    request: Request,
) -> laravel::Result<Json<NotificationsListResponse>> {
    let recipient = recipient(&auth, &panel).await?;
    let query: ListQuery = request.query().await?;
    let mut items = inbox(&panel.id, &recipient);
    if query.unread_only {
        items = items.filter(StoredNotification::read_at.is_null());
    }
    let items = items
        .order_by(StoredNotification::created_at.desc())
        .order_by(StoredNotification::id.desc())
        .limit(PER_PAGE)
        .get()
        .await?;
    Ok(Json(NotificationsListResponse {
        unread_count: unread_count(&panel.id, &recipient).await?,
        items: items.into_iter().map(StoredNotification::item).collect(),
    }))
}

pub(crate) async fn read<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(id): Params<String>,
) -> laravel::Result<Json<NotificationsUnreadCount>> {
    let recipient = recipient(&auth, &panel).await?;
    let id: u64 = id.parse().map_err(|_| not_found())?;
    let mine = inbox(&panel.id, &recipient).filter(StoredNotification::id.eq(id));
    if mine.count().await? == 0 {
        return Err(not_found());
    }
    mine.filter(StoredNotification::read_at.is_null())
        .update()
        .read_at(Some(Timestamp::now()))
        .await?;
    Ok(Json(NotificationsUnreadCount {
        unread_count: unread_count(&panel.id, &recipient).await?,
    }))
}

pub(crate) async fn read_all<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
) -> laravel::Result<Json<NotificationsUnreadCount>> {
    let recipient = recipient(&auth, &panel).await?;
    inbox(&panel.id, &recipient)
        .filter(StoredNotification::read_at.is_null())
        .update()
        .read_at(Some(Timestamp::now()))
        .await?;
    Ok(Json(NotificationsUnreadCount { unread_count: 0 }))
}
