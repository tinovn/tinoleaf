package feature_test

// Shop notification center: order custom actions notify every admin with an href matching ADMIN_PATH,
// and SeedDemoNotifications is idempotent across repeated calls.

import (
	json "encoding/json/v2"
	"fmt"
	"strconv"
	"testing"

	"go.laravel.com/laraveltest"

	tinoschema "github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/commands"
	"github.com/tinovn/tinoleaf/go/examples/shop/database/factories"
	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

func decodeInbox(t *testing.T, body string) tinoschema.NotificationsListResponse {
	t.Helper()
	var list tinoschema.NotificationsListResponse
	if err := json.Unmarshal([]byte(body), &list); err != nil {
		t.Fatalf("unmarshal notifications: %v\nbody: %s", err, body)
	}
	return list
}

func TestConfirmingAndCancellingAnOrderNotifyEveryAdmin(t *testing.T) {
	c := tests.New(t)
	first := admin(c)
	second := admin(c)
	_ = shopper(c)

	order := c.Create(factories.Order, func(o *models.Order) {
		o.Code = "10501"
		o.Status = models.OrderStatusNew
	})
	firstClient := c.ActingAs(&first)
	secondClient := c.ActingAs(&second)

	for _, as := range []*laraveltest.Client{firstClient, secondClient} {
		res := as.GetJSON("/admin/_notifications").AssertOK()
		assertSchema(t, "NotificationsListResponse", res)
		if got := decodeInbox(t, res.Body).UnreadCount; got != 0 {
			t.Fatalf("initial unread = %d, want 0", got)
		}
	}

	confirmed := firstClient.PostJSON("/admin/_action/orders/confirm-order", map[string]any{
		"key": strconv.FormatInt(order.ID, 10),
	}).AssertOK()
	assertSchema(t, "ActionResult", confirmed)

	wantHref := fmt.Sprintf("/admin/orders/%d", order.ID)
	for _, as := range []*laraveltest.Client{firstClient, secondClient} {
		res := as.GetJSON("/admin/_notifications").AssertOK()
		assertSchema(t, "NotificationsListResponse", res)
		inbox := decodeInbox(t, res.Body)
		if inbox.UnreadCount != 1 || len(inbox.Items) != 1 {
			t.Fatalf("inbox after confirm = %+v", inbox)
		}
		item := inbox.Items[0]
		if item.Title != "Đơn #10501 đã chuyển sang Đang giao" || item.Href != wantHref || item.Status != tinoschema.NotificationSuccess {
			t.Errorf("confirm notification = %+v, want href %q", item, wantHref)
		}
	}

	cancelled := secondClient.PostJSON("/admin/_action/orders/cancel-order", map[string]any{
		"key": strconv.FormatInt(order.ID, 10),
		"data": map[string]any{
			"reason":  "Khách yêu cầu huỷ đơn trước khi giao",
			"restock": true,
		},
	}).AssertOK()
	assertSchema(t, "ActionResult", cancelled)

	for _, as := range []*laraveltest.Client{firstClient, secondClient} {
		res := as.GetJSON("/admin/_notifications").AssertOK()
		inbox := decodeInbox(t, res.Body)
		if inbox.UnreadCount != 2 {
			t.Fatalf("unread after cancel = %d, want 2", inbox.UnreadCount)
		}
		found := false
		for _, item := range inbox.Items {
			if item.Title == "Đơn #10501 đã huỷ" && item.Href == wantHref {
				found = true
				break
			}
		}
		if !found {
			t.Errorf("missing cancel notification in %+v", inbox.Items)
		}
	}
}

func TestOrderNotificationsFollowConfiguredAdminPath(t *testing.T) {
	c := tests.New(t, laraveltest.Env(map[string]string{"ADMIN_PATH": "/go/admin"}))
	boss := admin(c)
	as := c.ActingAs(&boss)
	order := c.Create(factories.Order, func(o *models.Order) {
		o.Code = "10502"
		o.Status = models.OrderStatusNew
	})

	as.PostJSON("/go/admin/_action/orders/confirm-order", map[string]any{
		"key": strconv.FormatInt(order.ID, 10),
	}).AssertOK()

	res := as.GetJSON("/go/admin/_notifications").AssertOK()
	inbox := decodeInbox(t, res.Body)
	wantHref := fmt.Sprintf("/go/admin/orders/%d", order.ID)
	if len(inbox.Items) != 1 || inbox.Items[0].Href != wantHref {
		t.Errorf("subpath inbox = %+v, want href %q", inbox.Items, wantHref)
	}
}

func TestSeedDemoNotificationsIsIdempotent(t *testing.T) {
	c := tests.New(t)
	boss := admin(c)
	latest := c.Create(factories.Order, func(o *models.Order) {
		o.Code = "10509"
		o.Status = models.OrderStatusNew
	})

	if err := commands.SeedDemoNotifications(c.Context(), boss); err != nil {
		t.Fatal(err)
	}
	if err := commands.SeedDemoNotifications(c.Context(), boss); err != nil {
		t.Fatal(err)
	}

	res := c.ActingAs(&boss).GetJSON("/admin/_notifications").AssertOK()
	assertSchema(t, "NotificationsListResponse", res)
	inbox := decodeInbox(t, res.Body)
	// Tinoleaf exposes no public mark-read API, so SeedDemoNotifications creates 2 unread items.
	if len(inbox.Items) != 2 || inbox.UnreadCount != 2 {
		t.Fatalf("seeded inbox = %+v, want 2 unread items", inbox)
	}
	wantHref := fmt.Sprintf("/admin/orders/%d", latest.ID)
	found := false
	for _, item := range inbox.Items {
		if item.Href == wantHref {
			found = true
			break
		}
	}
	if !found {
		t.Errorf("seeded inbox missing latest order href %q: %+v", wantHref, inbox.Items)
	}
}
