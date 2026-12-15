package feature_test

import (
	"fmt"
	"reflect"
	"testing"
	"time"

	json "encoding/json/v2"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/examples/shop/database/factories"
	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

// The Bếp & Kho panel at /warehouse: kitchen staff reach it and nothing in /admin; an admin reaches both and
// can switch between them; staff see only orders to prepare, read-only, and change only stock.

func kitchen(c *laraveltest.Client) models.User {
	return c.Create(factories.User, func(u *models.User) { u.IsWarehouse = true })
}

func waitingOrder(t *testing.T, c *laraveltest.Client, code string, status models.OrderStatus) models.Order {
	t.Helper()
	o := models.Order{Code: code, ItemsCount: 2, Total: 300_000, Status: status, PlacedAt: time.Now()}
	if err := model.Create(c.Context(), &o); err != nil {
		t.Fatal(err)
	}
	return o
}

type panelLink struct {
	ID      string `json:"id"`
	Current bool   `json:"current"`
}

func panelsOf(t *testing.T, body string) []panelLink {
	t.Helper()
	var page struct {
		Panels []panelLink `json:"panels"`
	}
	if err := json.Unmarshal([]byte(body), &page); err != nil {
		t.Fatal(err)
	}
	return page.Panels
}

func TestKitchenStaffReachOnlyTheWarehouse(t *testing.T) {
	c := tests.New(t)
	staff := kitchen(c)
	as := c.ActingAs(&staff)
	res := as.GetJSON("/warehouse/_schema?page=").AssertOK()
	assertSecurityHeaders(t, res)
	if panels := panelsOf(t, res.Body); len(panels) != 0 {
		t.Errorf("one panel to open, yet panels %v", panels)
	}
	for _, path := range []string{"/admin/_schema?page=", "/admin/_rows/orders", "/admin/_rows/products"} {
		as.GetJSON(path).AssertForbidden()
	}
	user := shopper(c)
	c.ActingAs(&user).GetJSON("/warehouse/_schema?page=").AssertForbidden()
	c.GetJSON("/warehouse/_rows/orders").AssertUnauthorized()
}

func TestAnAdminSwitchesBetweenBothPanels(t *testing.T) {
	c := tests.New(t)
	user := admin(c)
	for _, current := range []string{"admin", "warehouse"} {
		res := c.ActingAs(&user).GetJSON("/" + current + "/_schema?page=").AssertOK()
		want := []panelLink{{"admin", current == "admin"}, {"warehouse", current == "warehouse"}}
		if got := panelsOf(t, res.Body); !reflect.DeepEqual(got, want) {
			t.Errorf("%s: panels %v, want %v", current, got, want)
		}
	}
}

func TestStaffSeeOrdersToPrepareAndCannotChangeThem(t *testing.T) {
	c := tests.New(t)
	staff := kitchen(c)
	as := c.ActingAs(&staff)
	waiting := waitingOrder(t, c, "DH-NEW-01", models.OrderStatusNew)
	paid := waitingOrder(t, c, "DH-PAID-02", models.OrderStatusPaid)

	rows := as.GetJSON("/warehouse/_rows/orders").AssertOK()
	var page struct {
		Data []map[string]any `json:"data"`
	}
	if err := json.Unmarshal([]byte(rows.Body), &page); err != nil {
		t.Fatal(err)
	}
	if len(page.Data) != 1 || page.Data[0]["code"] != "DH-NEW-01" {
		t.Errorf("orders to prepare %s", rows.Body)
	}

	// The view page opens; an order that is no longer waiting is outside the panel's query.
	as.GetJSON(fmt.Sprintf("/warehouse/_schema?page=orders/%d", waiting.ID)).AssertOK()
	as.GetJSON(fmt.Sprintf("/warehouse/_schema?page=orders/%d", paid.ID)).AssertNotFound()
	record := fmt.Sprintf("/warehouse/_records/orders/%d", waiting.ID)
	as.PatchJSON(record, map[string]any{}).AssertForbidden()
	as.DeleteJSON(record).AssertForbidden()
	as.PostJSON("/warehouse/_records/orders", map[string]any{}).AssertForbidden()
	if got, err := model.Find[models.Order](c.Context(), waiting.ID); err != nil || got.Status != models.OrderStatusNew {
		t.Errorf("order after refusals: %+v %v", got, err)
	}
}

func TestStaffChangeOnlyTheStock(t *testing.T) {
	c := tests.New(t)
	staff := kitchen(c)
	as := c.ActingAs(&staff)
	cakes := category(t, c, "Bánh kem", "banh-kem")
	cake := product(t, c, cakes, "Bánh kem dâu", "BK-0001", 390_000, 10)
	record := fmt.Sprintf("/warehouse/_records/stock/%d", cake.ID)

	as.PatchJSON(record, map[string]any{"stock": -1}).AssertStatus(422)
	as.PatchJSON(record, map[string]any{"stock": 12, "price": 1, "name": "Đổi tên"}).AssertOK()
	got, err := model.Find[models.Product](c.Context(), cake.ID)
	if err != nil || got.Stock != 12 || got.Price != 390_000 || got.Name != "Bánh kem dâu" {
		t.Errorf("product after a stock change: %+v %v", got, err)
	}
	as.DeleteJSON(record).AssertForbidden()
	as.PostJSON("/warehouse/_records/stock", map[string]any{"stock": 1}).AssertForbidden()
}
