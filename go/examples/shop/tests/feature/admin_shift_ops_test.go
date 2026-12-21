package feature_test

// Shop integration tests for the `shift-ops` ("Vận hành ca") custom page (`kind = "custom"`, schema v1.14):
// - Guest gets 401 and non-admin shopper gets 403 everywhere (403 beats 422 even on empty body).
// - Admin reads Page schema, navigation badge count of `status = new` orders, `shift-summary` KPI stats,
//   narrowed `urgent-orders` table rows, `ping-kitchen` header action, and cache-backed `handover-note` GET/PUT.

import (
	json "encoding/json/v2"
	"slices"
	"testing"

	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func TestAdminShiftOpsCustomPage(t *testing.T) {
	c := tests.New(t)
	c.TravelTo(vn(12, 22, 14, 0))

	boss := admin(c)
	guestShopper := shopper(c)

	cakes := category(t, c, "Bánh ngọt", "banh-ngot")
	_ = product(t, c, cakes, "Bánh sừng bò", "SB-01", 45_000, 4)
	_ = product(t, c, cakes, "Bánh mì bơ tỏi", "BT-02", 35_000, 25)

	lan := models.Customer{Name: "Nguyễn Thị Lan", Email: "lan@example.vn", Tier: "vip"}
	if err := model.Create(c.Context(), &lan); err != nil {
		t.Fatal(err)
	}
	lanID := lan.ID

	for _, o := range []models.Order{
		{Code: "DH-9001", CustomerID: &lanID, ItemsCount: 2, Total: 320_000, Status: models.OrderStatusNew, PlacedAt: vn(12, 22, 9, 30)},
		{Code: "DH-9002", ItemsCount: 1, Total: 180_000, Status: models.OrderStatusNew, PlacedAt: vn(12, 21, 18, 0)},
		{Code: "DH-9003", CustomerID: &lanID, ItemsCount: 3, Total: 450_000, Status: models.OrderStatusPaid, PlacedAt: vn(12, 22, 11, 0)},
	} {
		row := o
		if err := model.Create(c.Context(), &row); err != nil {
			t.Fatal(err)
		}
	}

	// 1. Guests get 401 and shoppers get 403 everywhere (403 beats 422 on empty PUT/POST body).
	asShopper := c.ActingAs(&guestShopper)
	for _, path := range []string{
		"/admin/_schema?page=shift-ops",
		"/admin/_widgets/shift-summary",
		"/admin/_pages/shift-ops/_tables/urgent-orders",
		"/admin/_pages/shift-ops/_forms/handover-note",
	} {
		g := c.GetJSON(path).AssertUnauthorized()
		assertSchema(t, "Error", g)

		s := asShopper.GetJSON(path).AssertForbidden()
		assertSchema(t, "Error", s)
	}
	asShopper.PutJSON("/admin/_pages/shift-ops/_forms/handover-note", map[string]any{}).AssertForbidden()
	asShopper.PostJSON("/admin/_pages/shift-ops/_actions/ping-kitchen", map[string]any{}).AssertForbidden()

	// 2. SPA HTML shell at /admin/shift-ops returns 200.
	shell := c.Get("/admin/shift-ops").AssertOK()
	assertSecurityHeaders(t, shell)

	// 3. Schema page emits kind = "custom", 3 blocks, header action, and navigation badge = 2.
	asBoss := c.ActingAs(&boss)
	pageRes := asBoss.GetJSON("/admin/_schema?page=shift-ops").AssertOK()
	assertSchema(t, "Page", pageRes)
	assertSecurityHeaders(t, pageRes)

	var pageDoc tinoschema.Page
	if err := json.Unmarshal([]byte(pageRes.Body), &pageDoc); err != nil {
		t.Fatal(err)
	}
	if pageDoc.Page.Kind != tinoschema.PageKindCustom || pageDoc.Page.Title != "Vận hành ca" ||
		pageDoc.Description != "Đơn cần xử lý ngay trong ca và sổ bàn giao giữa các ca trực." ||
		len(pageDoc.Actions) != 1 || pageDoc.Actions[0].Name != "ping-kitchen" ||
		len(pageDoc.Blocks) != 3 {
		t.Fatalf("unexpected shift-ops Page schema: %+v", pageDoc)
	}

	var foundShiftBadge bool
	for _, grp := range pageDoc.Navigation {
		if grp.Label != "Bán hàng" {
			continue
		}
		for _, item := range grp.Items {
			if item.Page == "shift-ops" {
				foundShiftBadge = true
				if item.Badge == nil || *item.Badge != 2 {
					t.Fatalf("shift-ops badge = %v, want 2", item.Badge)
				}
			}
		}
	}
	if !foundShiftBadge {
		t.Fatal("shift-ops item missing from Bán hàng navigation group")
	}

	// 4. Widget `shift-summary`: 2 new orders, 1 low-stock product, today's revenue = 320k + 450k = 770k.
	widgetRes := asBoss.GetJSON("/admin/_widgets/shift-summary").AssertOK()
	assertSchema(t, "StatsData", widgetRes)
	var statsBody struct {
		Stats []stat `json:"stats"`
	}
	if err := json.Unmarshal([]byte(widgetRes.Body), &statsBody, json.RejectUnknownMembers(false), json.MatchCaseInsensitiveNames(true)); err != nil {
		t.Fatal(err)
	}
	if len(statsBody.Stats) != 3 ||
		statsBody.Stats[0].Value != 2 ||
		statsBody.Stats[1].Value != 1 ||
		statsBody.Stats[2].Value != 770_000 {
		t.Fatalf("unexpected shift-summary stats: %+v", statsBody.Stats)
	}

	// 5. Embedded PageTable `urgent-orders` narrows strictly to `status = new` orders (excluding DH-9003 Paid).
	rowsRes := asBoss.GetJSON("/admin/_pages/shift-ops/_tables/urgent-orders").AssertOK()
	assertSchema(t, "Rows", rowsRes)
	var rowsBody struct {
		Data []struct {
			Code         string `json:"code"`
			CustomerName string `json:"customer.name"`
		} `json:"data"`
	}
	if err := json.Unmarshal([]byte(rowsRes.Body), &rowsBody, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if len(rowsBody.Data) != 2 {
		t.Fatalf("urgent-orders len = %d, want 2: %s", len(rowsBody.Data), rowsRes.Body)
	}
	var codes []string
	for _, r := range rowsBody.Data {
		codes = append(codes, r.Code)
		if r.Code == "DH-9001" && r.CustomerName != "Nguyễn Thị Lan" {
			t.Fatalf("DH-9001 customer.name = %q, want Nguyễn Thị Lan", r.CustomerName)
		}
	}
	if !slices.Contains(codes, "DH-9001") || !slices.Contains(codes, "DH-9002") {
		t.Fatalf("urgent-orders codes = %v", codes)
	}

	// 6. Header action `ping-kitchen` returns ActionResult toast.
	actRes := asBoss.PostJSON("/admin/_pages/shift-ops/_actions/ping-kitchen", map[string]any{}).AssertOK()
	assertSchema(t, "ActionResult", actRes)
	var actBody tinoschema.ActionResult
	if err := json.Unmarshal([]byte(actRes.Body), &actBody); err != nil {
		t.Fatal(err)
	}
	if actBody.Notification.Title != "Đã gửi nhắc nhở tới quầy bếp" {
		t.Fatalf("unexpected ping-kitchen result: %+v", actBody)
	}

	// 7. Standalone PageForm `handover-note` defaults, rejects invalid payload with 422, and persists valid PUT in cache.
	initForm := asBoss.GetJSON("/admin/_pages/shift-ops/_forms/handover-note").AssertOK()
	assertSchema(t, "Record", initForm)
	var initRec struct {
		Data map[string]string `json:"data"`
	}
	if err := json.Unmarshal([]byte(initForm.Body), &initRec, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if initRec.Data["shift"] != "morning" || initRec.Data["note"] != "" {
		t.Fatalf("initial handover-note = %+v", initRec.Data)
	}

	badPut := asBoss.PutJSON("/admin/_pages/shift-ops/_forms/handover-note", map[string]any{
		"shift": "invalid",
		"note":  "",
	}).AssertUnprocessable()
	assertSchema(t, "ValidationError", badPut)

	savedPut := asBoss.PutJSON("/admin/_pages/shift-ops/_forms/handover-note", map[string]any{
		"shift": "evening",
		"note":  "Đã kiểm kho lạnh và bàn giao cho ca tối.",
	}).AssertOK()
	assertSchema(t, "ActionResult", savedPut)

	reloadedForm := asBoss.GetJSON("/admin/_pages/shift-ops/_forms/handover-note").AssertOK()
	assertSchema(t, "Record", reloadedForm)
	var reloadedRec struct {
		Data map[string]string `json:"data"`
		Can  struct {
			Update bool `json:"update"`
		} `json:"can"`
	}
	if err := json.Unmarshal([]byte(reloadedForm.Body), &reloadedRec, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if reloadedRec.Data["shift"] != "evening" ||
		reloadedRec.Data["note"] != "Đã kiểm kho lạnh và bàn giao cho ca tối." ||
		!reloadedRec.Can.Update {
		t.Fatalf("reloaded handover-note = %+v", reloadedRec)
	}
}
