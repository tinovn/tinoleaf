use serde::{Deserialize, Serialize};

use super::response::NotificationStatus;

/// Notification center configuration; present on [`Page`](super::Page) only when the panel enables
/// database notifications.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct NotificationsConfig {
    pub unread_count: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub poll_seconds: Option<u32>,
}

/// One persistent notification item in a user's panel inbox.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PanelNotificationItem {
    pub id: String,
    pub status: NotificationStatus,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub body: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub href: Option<String>,
    pub read: bool,
    pub created_at: String,
}

/// Response of `GET {path}/_notifications`.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct NotificationsListResponse {
    pub unread_count: u64,
    pub items: Vec<PanelNotificationItem>,
}

/// Response of `POST {path}/_notifications/{id}/read` and `POST {path}/_notifications/read-all`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct NotificationsUnreadCount {
    pub unread_count: u64,
}
