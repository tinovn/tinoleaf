package tinoleaf

import (
	"strconv"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// The signed-in user's inbox in this panel (schema/v1/http-contract.md §4). A panel without
// DatabaseNotifications answers 404. Every query names this panel and this user: another user's
// notification, or one of another panel, is 404 and stays as it was.

type notificationsQuery struct {
	UnreadOnly bool `json:"unread_only"`
}

// recipient is the signed-in user's id as notifications store it, once the panel keeps notifications.
func (p *Panel[U]) recipient(r *web.Request) (string, error) {
	if !p.databaseNotifications {
		return "", errNotFound
	}
	return (*auth.User[U](r)).AuthIdentifier(), nil
}

// notificationsList answers GET {path}/_notifications[?unread_only=true]: the newest 30.
func (p *Panel[U]) notificationsList(r *web.Request) *web.Response {
	recipient, err := p.recipient(r)
	if err != nil {
		return web.Fail(err)
	}
	var q notificationsQuery
	if err := r.QueryInto(&q); err != nil {
		return web.Fail(err)
	}
	query := inbox(p.id, recipient)
	if q.UnreadOnly {
		query = query.WhereNull("read_at")
	}
	rows, err := query.OrderByDesc("created_at").OrderByDesc("id").Limit(notificationsPerPage).Get(r)
	if err != nil {
		return web.Fail(err)
	}
	unread, err := unreadCount(r, p.id, recipient)
	if err != nil {
		return web.Fail(err)
	}
	items := make([]schema.PanelNotificationItem, 0, len(rows))
	for _, row := range rows {
		items = append(items, row.item())
	}
	return web.JSON(schema.NotificationsListResponse{UnreadCount: unread, Items: items})
}

// notificationRead answers POST {path}/_notifications/{id}/read.
func (p *Panel[U]) notificationRead(r *web.Request) *web.Response {
	recipient, err := p.recipient(r)
	if err != nil {
		return web.Fail(err)
	}
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		return web.Fail(errNotFound)
	}
	mine := func() *model.Builder[storedNotification] { return inbox(p.id, recipient).Where("id", "=", id) }
	found, err := mine().Exists(r)
	if err != nil {
		return web.Fail(err)
	}
	if !found {
		return web.Fail(errNotFound)
	}
	if _, err := mine().WhereNull("read_at").Update(r, db.Values{"read_at": time.Now()}); err != nil {
		return web.Fail(err)
	}
	unread, err := unreadCount(r, p.id, recipient)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(schema.NotificationsUnreadCount{UnreadCount: unread})
}

// notificationsReadAll answers POST {path}/_notifications/read-all.
func (p *Panel[U]) notificationsReadAll(r *web.Request) *web.Response {
	recipient, err := p.recipient(r)
	if err != nil {
		return web.Fail(err)
	}
	if _, err := inbox(p.id, recipient).WhereNull("read_at").Update(r, db.Values{"read_at": time.Now()}); err != nil {
		return web.Fail(err)
	}
	return web.JSON(schema.NotificationsUnreadCount{UnreadCount: 0})
}
