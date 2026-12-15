package tinoleaf_test

// The panel's inbox: one user's notifications of one panel, newest first; nobody reads or marks another
// user's, and one panel's never show in another; a panel without it answers 404.

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"go.laravel.com/laraveltest"
	"go.laravel.com/webtest"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func inboxOf(t *testing.T, res *webtest.Response) tinoschema.NotificationsListResponse {
	t.Helper()
	var list tinoschema.NotificationsListResponse
	if err := json.Unmarshal([]byte(res.Body), &list); err != nil {
		t.Fatal(err)
	}
	return list
}

func send(t *testing.T, c *laraveltest.Client, n *tinoleaf.PanelNotification, panelID string, user *User) {
	t.Helper()
	if err := n.Send(c.Context(), panelID, *user); err != nil {
		t.Fatal(err)
	}
}

func TestAUserReadsAndMarksOnlyTheirOwnNotificationsOfThisPanel(t *testing.T) {
	c := newApp(t, adminPanel().DatabaseNotifications().NotificationsPollSeconds(60), warehousePanel().DatabaseNotifications())
	ownerUser := makeUser(t, c, "owner@example.vn", true, false)
	otherUser := makeUser(t, c, "other@example.vn", true, false)
	owner, other := c.ActingAs(ownerUser), c.ActingAs(otherUser)
	send(t, c, tinoleaf.NewPanelNotification(tinoschema.NotificationInfo, "Cũ"), "admin", ownerUser)
	send(t, c, tinoleaf.NewPanelNotification(tinoschema.NotificationSuccess, "Đơn 10467 đã thanh toán").
		Body("Khách Bùi Bảo, 190.000 đ").Href("/admin/orders/10467/edit"), "admin", ownerUser)
	send(t, c, tinoleaf.NewPanelNotification(tinoschema.NotificationWarning, "Của người khác"), "admin", otherUser)
	send(t, c, tinoleaf.NewPanelNotification(tinoschema.NotificationDanger, "Của kho"), "warehouse", ownerUser)

	page := owner.Get("/admin/_schema").AssertOK()
	page.AssertJSONPath("notifications.unread_count", float64(2))
	page.AssertJSONPath("notifications.poll_seconds", float64(60))

	res := owner.Get("/admin/_notifications").AssertOK()
	assertSchema(t, "NotificationsListResponse", res.Body)
	list := inboxOf(t, res)
	var titles []string
	var paid tinoschema.PanelNotificationItem
	for _, item := range list.Items {
		titles = append(titles, item.Title)
		if item.Title == "Đơn 10467 đã thanh toán" {
			paid = item
		}
	}
	slices.Sort(titles)
	if list.UnreadCount != 2 || !slices.Equal(titles, []string{"Cũ", "Đơn 10467 đã thanh toán"}) {
		t.Fatalf("owner's inbox = %+v", list)
	}
	if paid.Status != tinoschema.NotificationSuccess || paid.Body != "Khách Bùi Bảo, 190.000 đ" ||
		paid.Href != "/admin/orders/10467/edit" || paid.Read {
		t.Fatalf("paid = %+v", paid)
	}

	// Another user's notification is 404 and stays unread; the warehouse's is not the shop's.
	othersID := inboxOf(t, other.Get("/admin/_notifications").AssertOK()).Items[0].ID
	owner.PostJSON("/admin/_notifications/"+othersID+"/read", map[string]any{}).AssertStatus(404)
	if got := inboxOf(t, other.Get("/admin/_notifications").AssertOK()).UnreadCount; got != 1 {
		t.Fatalf("other's unread = %d, want 1", got)
	}
	stock := inboxOf(t, owner.Get("/warehouse/_notifications").AssertOK())
	if stock.UnreadCount != 1 {
		t.Fatalf("warehouse unread = %d, want 1", stock.UnreadCount)
	}
	owner.PostJSON("/admin/_notifications/"+stock.Items[0].ID+"/read", map[string]any{}).AssertStatus(404)
	owner.PostJSON("/admin/_notifications/nope/read", map[string]any{}).AssertStatus(404)

	read := owner.PostJSON("/admin/_notifications/"+paid.ID+"/read", map[string]any{}).AssertOK()
	assertSchema(t, "NotificationsUnreadCount", read.Body)
	read.AssertJSONPath("unread_count", float64(1))
	unread := inboxOf(t, owner.Get("/admin/_notifications?unread_only=true").AssertOK())
	if len(unread.Items) != 1 || unread.Items[0].Title != "Cũ" {
		t.Fatalf("unread only = %+v", unread.Items)
	}

	owner.PostJSON("/admin/_notifications/read-all", map[string]any{}).AssertOK().AssertJSONPath("unread_count", float64(0))
	if got := inboxOf(t, owner.Get("/warehouse/_notifications").AssertOK()).UnreadCount; got != 1 {
		t.Fatalf("warehouse unread after read-all = %d, want 1", got)
	}
	if got := inboxOf(t, other.Get("/admin/_notifications").AssertOK()).UnreadCount; got != 1 {
		t.Fatalf("other's unread after read-all = %d, want 1", got)
	}
}

func TestAGuestGets401OnNotifications(t *testing.T) {
	c := newApp(t, adminPanel().DatabaseNotifications())
	c.Get("/admin/_notifications").AssertStatus(401)
}

func TestAPanelWithoutNotificationsAnswers404(t *testing.T) {
	c := newApp(t)
	admin := c.ActingAs(makeUser(t, c, "admin@example.vn", true, false))
	admin.Get("/admin/_notifications").AssertStatus(404)
	admin.PostJSON("/admin/_notifications/read-all", map[string]any{}).AssertStatus(404)
	if body := admin.Get("/admin/_schema").AssertOK().Body; strings.Contains(body, `"notifications"`) {
		t.Fatalf("page has notifications: %s", body)
	}
}

func TestANotificationLeadsOnlyInsideTheApp(t *testing.T) {
	c := newApp(t, adminPanel().DatabaseNotifications())
	owner := makeUser(t, c, "owner@example.vn", true, false)
	for _, href := range []string{"https://evil.example/phish", "//evil.example", `/\evil.example`, "javascript:alert(1)", "/admin\n/x"} {
		err := tinoleaf.NewPanelNotification(tinoschema.NotificationInfo, "Xem").Href(href).Send(c.Context(), "admin", *owner)
		if err == nil || !strings.Contains(err.Error(), "must be a path inside the app") {
			t.Errorf("href %q: %v", href, err)
		}
	}
	if err := tinoleaf.NewPanelNotification(tinoschema.NotificationInfo, " ").Send(c.Context(), "admin", *owner); err == nil {
		t.Error("an empty title was kept")
	}
	if err := tinoleaf.NewPanelNotification("loud", "Xem").Send(c.Context(), "admin", *owner); err == nil {
		t.Error("an unknown status was kept")
	}
	c.AssertDatabaseCount(tinoleaf.NotificationsTable, 0)
}
