package tinoleaf_test

// Several panels of one user type: each checks its own Access, and a page lists only the panels its user
// may open.

import (
	"context"
	"encoding/json"
	"slices"
	"testing"

	"go.laravel.com/auth"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

// warehousePanel is open to every unlocked user, admins and staff alike.
func warehousePanel() *tinoleaf.Panel[User] {
	return tinoleaf.NewPanel[User]("warehouse").Brand("Bếp & Kho").BrandColor("#1a40a0").
		Access(func(_ context.Context, u *User) error { return auth.Allow(!u.IsLocked) })
}

func panelLinks(t *testing.T, body string) []tinoschema.PanelLink {
	t.Helper()
	var page struct {
		Panels []tinoschema.PanelLink `json:"panels"`
	}
	if err := json.Unmarshal([]byte(body), &page); err != nil {
		t.Fatal(err)
	}
	return page.Panels
}

func TestPanelsOfOneUserTypeEachCheckTheirOwnAccess(t *testing.T) {
	c := newApp(t, adminPanel(), warehousePanel())
	owner := c.ActingAs(makeUser(t, c, "owner@example.vn", true, false))
	clerk := c.ActingAs(makeUser(t, c, "clerk@example.vn", false, false))

	res := owner.Get("/admin/_schema").AssertOK()
	assertSchema(t, "Page", res.Body)
	want := []tinoschema.PanelLink{
		{ID: "admin", Name: "Tiệm bánh <Lá>", Path: "/admin", Current: true},
		{ID: "warehouse", Name: "Bếp & Kho", Path: "/warehouse"},
	}
	if got := panelLinks(t, res.Body); !slices.Equal(got, want) {
		t.Fatalf("owner's panels on /admin = %+v, want %+v", got, want)
	}
	want[0].Current, want[1].Current = false, true
	res = owner.Get("/warehouse/_schema").AssertOK()
	if got := panelLinks(t, res.Body); !slices.Equal(got, want) {
		t.Fatalf("owner's panels on /warehouse = %+v, want %+v", got, want)
	}
	res.AssertJSONPath("panel.brand.color", "#1a40a0")

	// The clerk opens only the warehouse: no picker there, and the admin panel stays closed and unnamed.
	if got := panelLinks(t, clerk.Get("/warehouse/_schema").AssertOK().Body); got != nil {
		t.Fatalf("clerk's panels = %+v, want none", got)
	}
	clerk.Get("/admin/_schema").AssertStatus(403)
	clerk.Get("/admin/_me").AssertStatus(403)
	clerk.Get("/warehouse/_me").AssertOK()
}

func TestOnePanelListsNoPanels(t *testing.T) {
	c := newApp(t)
	admin := c.ActingAs(makeUser(t, c, "admin@example.vn", true, false))
	if got := panelLinks(t, admin.Get("/admin/_schema").AssertOK().Body); got != nil {
		t.Fatalf("panels = %+v, want none", got)
	}
}
