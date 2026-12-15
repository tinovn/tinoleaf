package schema

// NotificationsConfig describes the notification center configuration on a Page.
// It is present only when the panel enables database notifications.
type NotificationsConfig struct {
	UnreadCount int `json:"unread_count"`
	PollSeconds int `json:"poll_seconds,omitzero"`
}

// PanelNotificationItem is one persistent notification item in a user's panel inbox.
type PanelNotificationItem struct {
	ID        string             `json:"id"`
	Status    NotificationStatus `json:"status"`
	Title     string             `json:"title"`
	Body      string             `json:"body,omitempty"`
	Href      string             `json:"href,omitempty"`
	Read      bool               `json:"read"`
	CreatedAt string             `json:"created_at"`
}

// NotificationsListResponse is the JSON response of GET {path}/_notifications.
type NotificationsListResponse struct {
	UnreadCount int                     `json:"unread_count"`
	Items       []PanelNotificationItem `json:"items"`
}

// NotificationsUnreadCount is the JSON response of POST {path}/_notifications/{id}/read
// and POST {path}/_notifications/read-all.
type NotificationsUnreadCount struct {
	UnreadCount int `json:"unread_count"`
}
