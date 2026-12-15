//! A panel's inbox: notifications kept in the database for one user of one panel, read under the bell
//! (`schema/v1/http-contract.md` §4). Every read and update names the panel and the signed-in user, so
//! nobody reads or marks another user's notifications, and one panel's never show in another.
//!
//! ```ignore
//! // A migration of the app:
//! pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
//!     tinoleaf::notifications::create_table(tx).await
//! }
//!
//! // Anywhere in the app, such as an action's handler:
//! PanelNotification::success("Đơn 10467 đã thanh toán")
//!     .body("Khách Bùi Bảo, 190.000 đ")
//!     .href("/admin/orders/10467/edit")
//!     .send("admin", &owner)
//!     .await?;
//! ```

use laravel::auth::Authenticatable;
use laravel::db::{Builder, Transaction};
use laravel::model::{create, model};
use laravel::time::Timestamp;

use crate::schema::{NotificationStatus, PanelNotificationItem};

/// The table that [`create_table`] makes.
pub const TABLE: &str = "tinoleaf_notifications";

/// Items in one `_notifications` answer, newest first.
pub(crate) const PER_PAGE: u64 = 30;

/// Creates the notifications table; call it from a migration of the app.
pub async fn create_table(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create(TABLE, |table| {
            table.id();
            table.string("panel_id");
            table.string("recipient_id");
            table.string("status");
            table.text("title");
            table.text("body").nullable();
            table.text("href").nullable();
            table.timestamp("read_at").nullable();
            table.timestamps();

            table.index(["panel_id", "recipient_id", "read_at"]);
        })
        .await
}

#[model(table = "tinoleaf_notifications")]
pub(crate) struct StoredNotification {
    pub id: u64,
    pub panel_id: String,
    pub recipient_id: String,
    pub status: String,
    pub title: String,
    pub body: Option<String>,
    pub href: Option<String>,
    pub read_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

impl StoredNotification {
    pub(crate) fn item(self) -> PanelNotificationItem {
        PanelNotificationItem {
            id: self.id.to_string(),
            status: serde_json::from_value(serde_json::Value::String(self.status)).unwrap_or(NotificationStatus::Info),
            title: self.title,
            body: self.body,
            href: self.href,
            read: self.read_at.is_some(),
            created_at: self.created_at.to_string(),
        }
    }
}

/// One user's notifications in one panel.
pub(crate) fn inbox(panel_id: &str, recipient_id: &str) -> Builder<StoredNotification> {
    StoredNotification::query()
        .filter(StoredNotification::panel_id.eq(panel_id))
        .filter(StoredNotification::recipient_id.eq(recipient_id))
}

/// How many of one user's notifications in one panel are unread.
pub(crate) async fn unread_count(panel_id: &str, recipient_id: &str) -> laravel::Result<u64> {
    inbox(panel_id, recipient_id)
        .filter(StoredNotification::read_at.is_null())
        .count()
        .await
}

/// A notification for one user's inbox in one panel. Build it with [`success`](Self::success),
/// [`warning`](Self::warning), [`danger`](Self::danger) or [`info`](Self::info), then
/// [`send`](Self::send) it.
#[derive(Clone, Debug)]
#[must_use = "a notification is kept only once it is sent"]
pub struct PanelNotification {
    status: NotificationStatus,
    title: String,
    body: Option<String>,
    href: Option<String>,
}

impl PanelNotification {
    fn new(status: NotificationStatus, title: impl Into<String>) -> Self {
        Self {
            status,
            title: title.into(),
            body: None,
            href: None,
        }
    }

    pub fn success(title: impl Into<String>) -> Self {
        Self::new(NotificationStatus::Success, title)
    }

    pub fn warning(title: impl Into<String>) -> Self {
        Self::new(NotificationStatus::Warning, title)
    }

    pub fn danger(title: impl Into<String>) -> Self {
        Self::new(NotificationStatus::Danger, title)
    }

    pub fn info(title: impl Into<String>) -> Self {
        Self::new(NotificationStatus::Info, title)
    }

    /// A line under the title.
    pub fn body(mut self, body: impl Into<String>) -> Self {
        self.body = Some(body.into());
        self
    }

    /// The page the item opens, a path inside the app such as `/admin/orders/1/edit`.
    pub fn href(mut self, href: impl Into<String>) -> Self {
        self.href = Some(href.into());
        self
    }

    /// Keeps the notification in `user`'s inbox of the panel whose id is `panel_id`. Keeps nothing and
    /// fails when the title is empty or `href` is not a path inside the app (it starts with one `/`).
    pub async fn send<U: Authenticatable>(self, panel_id: &str, user: &U) -> laravel::Result<()> {
        if self.title.trim().is_empty() {
            return Err(laravel::abort_with(
                500,
                "Tinoleaf: a panel notification needs a title.",
            ));
        }
        if let Some(href) = &self.href
            && !internal_path(href)
        {
            return Err(laravel::abort_with(
                500,
                format!(
                    "Tinoleaf: a panel notification's href `{href}` must be a path inside the app, such as `/admin/orders/1`."
                ),
            ));
        }
        let status = serde_json::to_value(self.status)?.as_str().unwrap_or("info").to_owned();
        create!(StoredNotification {
            panel_id: panel_id.to_owned(),
            recipient_id: crate::http::auth::auth_id_text(user)?,
            status,
            title: self.title,
            body: self.body,
            href: self.href,
            read_at: None,
        })
        .await?;
        Ok(())
    }
}

/// A path on this origin: one leading `/`, not `//` or `/\` (which browsers read as another host),
/// and no whitespace or control character.
pub(crate) fn internal_path(href: &str) -> bool {
    href.starts_with('/')
        && !href.starts_with("//")
        && !href.starts_with("/\\")
        && !href.chars().any(|c| c.is_whitespace() || c.is_control())
}

#[cfg(test)]
mod tests {
    use super::internal_path;

    #[test]
    fn only_paths_on_this_origin_are_internal() {
        for href in ["/admin/orders/1/edit", "/admin", "/admin/orders?status=paid"] {
            assert!(internal_path(href), "{href}");
        }
        for href in [
            "https://evil.example/phish",
            "//evil.example",
            "/\\evil.example",
            "javascript:alert(1)",
            "admin/orders",
            "/admin\n/x",
            "",
        ] {
            assert!(!internal_path(href), "{href}");
        }
    }
}
