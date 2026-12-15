package tinoleaf

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode"

	"go.laravel.com/auth"
	"go.laravel.com/model"
	lschema "go.laravel.com/schema"

	"github.com/tinovn/tinoleaf/go/schema"
)

// NotificationsTable is the table that CreateNotificationsTable makes.
const NotificationsTable = "tinoleaf_notifications"

// notificationsPerPage is the number of items in one _notifications answer, newest first.
const notificationsPerPage = 30

// CreateNotificationsTable creates the table of panel notifications. Register it in
// database/migrations/migrations.go:
//
//	{Name: "2026_12_17_000001_create_tinoleaf_notifications_table", Run: tinoleaf.CreateNotificationsTable}
func CreateNotificationsTable(ctx context.Context) error {
	return lschema.Create(ctx, NotificationsTable, func(table *lschema.Blueprint) {
		table.ID()
		table.String("panel_id")
		table.String("recipient_id")
		table.String("status")
		table.Text("title")
		table.Text("body").Nullable()
		table.Text("href").Nullable()
		table.Timestamp("read_at").Nullable()
		table.Timestamps()

		table.Index("panel_id", "recipient_id", "read_at")
	})
}

// storedNotification is one row of the notifications table.
type storedNotification struct {
	ID          int64
	PanelID     string
	RecipientID string
	Status      string
	Title       string
	Body        *string
	Href        *string
	ReadAt      *time.Time
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

func (storedNotification) TableName() string { return NotificationsTable }

func (n storedNotification) item() schema.PanelNotificationItem {
	item := schema.PanelNotificationItem{
		ID:        fmt.Sprint(n.ID),
		Status:    schema.NotificationStatus(n.Status),
		Title:     n.Title,
		Read:      n.ReadAt != nil,
		CreatedAt: n.CreatedAt.UTC().Format(time.RFC3339),
	}
	if n.Body != nil {
		item.Body = *n.Body
	}
	if n.Href != nil {
		item.Href = *n.Href
	}
	return item
}

// inbox is one user's notifications in one panel.
func inbox(panelID, recipientID string) *model.Builder[storedNotification] {
	return model.Query[storedNotification]().
		Where("panel_id", "=", panelID).
		Where("recipient_id", "=", recipientID)
}

// unreadCount counts one user's unread notifications in one panel.
func unreadCount(ctx context.Context, panelID, recipientID string) (int, error) {
	n, err := inbox(panelID, recipientID).WhereNull("read_at").Count(ctx)
	return int(n), err
}

// PanelNotification is a notification for one user's inbox in one panel. Build it with
// NewPanelNotification, then Send it.
type PanelNotification struct {
	status schema.NotificationStatus
	title  string
	body   string
	href   string
}

// NewPanelNotification starts a notification with a status (schema.NotificationSuccess, Warning, Danger
// or Info) and a title.
func NewPanelNotification(status schema.NotificationStatus, title string) *PanelNotification {
	return &PanelNotification{status: status, title: title}
}

// Body sets a line under the title.
func (n *PanelNotification) Body(body string) *PanelNotification { n.body = body; return n }

// Href sets the page the item opens, a path inside the app such as /admin/orders/1/edit.
func (n *PanelNotification) Href(href string) *PanelNotification { n.href = href; return n }

// Send keeps the notification in user's inbox of the panel whose id is panelID. It keeps nothing and
// fails when the title is empty, the status is unknown, or Href is not a path inside the app.
func (n *PanelNotification) Send(ctx context.Context, panelID string, user auth.Authenticatable) error {
	if strings.TrimSpace(n.title) == "" {
		return fmt.Errorf("Tinoleaf: a panel notification needs a title.")
	}
	switch n.status {
	case schema.NotificationSuccess, schema.NotificationWarning, schema.NotificationDanger, schema.NotificationInfo:
	default:
		return fmt.Errorf("Tinoleaf: a panel notification's status `%s` must be success, warning, danger or info.", n.status)
	}
	if n.href != "" && !internalPath(n.href) {
		return fmt.Errorf("Tinoleaf: a panel notification's href `%s` must be a path inside the app, such as `/admin/orders/1`.", n.href)
	}
	row := storedNotification{PanelID: panelID, RecipientID: user.AuthIdentifier(), Status: string(n.status), Title: n.title}
	if n.body != "" {
		row.Body = &n.body
	}
	if n.href != "" {
		row.Href = &n.href
	}
	return model.Create(ctx, &row)
}

// internalPath reports whether href is a path on this origin: one leading `/`, not `//` or `/\` (which
// browsers read as another host), and no whitespace or control character.
func internalPath(href string) bool {
	if !strings.HasPrefix(href, "/") || strings.HasPrefix(href, "//") || strings.HasPrefix(href, `/\`) {
		return false
	}
	return !strings.ContainsFunc(href, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) })
}
