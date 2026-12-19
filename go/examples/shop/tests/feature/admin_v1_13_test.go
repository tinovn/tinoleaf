package feature_test

// Shop integration tests covering Tinoleaf 0.2.12 / schema v1.13:
// - /admin enables compact_topbar, login_hero (/login-hero.svg with prefers-reduced-motion), and
//   context_picker ("Cửa hàng làm việc" -> /shop/working-store), while /warehouse omits all three.
// - GET /shop/working-store and PUT /shop/working-store enforce admin access (401/403), persist
//   the selected store (or null for all stores) in the session, and reject invalid values with 422.

import (
	json "encoding/json/v2"
	"html"
	"strings"
	"testing"

	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
	"github.com/tinovn/tinoleaf/go/internal/schematest"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func TestShopV113CompactTopbarLoginHeroAndWorkingStorePicker(t *testing.T) {
	c := tests.New(t)
	boss := admin(c)
	guestShopper := shopper(c)

	// 1. /admin Boot and Page emit compact_topbar, login_hero, and context_picker; /warehouse omits them.
	adminShell := c.Get("/admin/login").AssertOK()
	match := dataBootPattern.FindStringSubmatch(adminShell.Body)
	if match == nil {
		t.Fatalf("admin login shell missing data-boot:\n%s", adminShell.Body)
	}
	bootRaw := html.UnescapeString(match[1])
	schematest.Assert(t, "Boot", []byte(bootRaw))

	var boot tinoschema.Boot
	if err := json.Unmarshal([]byte(bootRaw), &boot); err != nil {
		t.Fatalf("decode admin boot: %v", err)
	}
	if !boot.Panel.CompactTopbar {
		t.Fatalf("expected compact_topbar=true on Shop admin boot")
	}
	if boot.Panel.Brand.LoginHero == nil || boot.Panel.Brand.LoginHero.ImageURL != "/login-hero.svg" ||
		boot.Panel.Brand.LoginHero.Label != "Không gian cửa hàng" {
		t.Fatalf("unexpected Shop admin login_hero: %+v", boot.Panel.Brand.LoginHero)
	}
	if boot.Panel.ContextPicker == nil || boot.Panel.ContextPicker.Label != "Cửa hàng làm việc" ||
		boot.Panel.ContextPicker.Endpoint != "/shop/working-store" {
		t.Fatalf("unexpected Shop admin context_picker: %+v", boot.Panel.ContextPicker)
	}

	adminPageRes := c.ActingAs(&boss).GetJSON("/admin/_schema?page=").AssertOK()
	assertSchema(t, "Page", adminPageRes)
	var page tinoschema.Page
	if err := json.Unmarshal([]byte(adminPageRes.Body), &page); err != nil {
		t.Fatalf("decode admin page: %v", err)
	}
	if !page.Panel.CompactTopbar || page.Panel.Brand.LoginHero == nil || page.Panel.ContextPicker == nil {
		t.Fatalf("expected v1.13 panel fields on Shop admin page: %+v", page.Panel)
	}

	whShell := c.Get("/warehouse/login").AssertOK()
	whMatch := dataBootPattern.FindStringSubmatch(whShell.Body)
	if whMatch == nil {
		t.Fatalf("warehouse login shell missing data-boot:\n%s", whShell.Body)
	}
	whBootRaw := html.UnescapeString(whMatch[1])
	for _, absent := range []string{"compact_topbar", "login_hero", "context_picker"} {
		if strings.Contains(whBootRaw, absent) {
			t.Fatalf("warehouse boot should omit %s: %s", absent, whBootRaw)
		}
	}

	// 2. /login-hero.svg is served as a neutral animated SVG with prefers-reduced-motion.
	heroSVG := c.Get("/login-hero.svg").AssertOK()
	if ct := heroSVG.Header.Get("Content-Type"); !strings.Contains(ct, "image/svg+xml") {
		t.Fatalf("/login-hero.svg Content-Type = %q, want image/svg+xml", ct)
	}
	if !strings.Contains(heroSVG.Body, "<svg") || !strings.Contains(heroSVG.Body, "prefers-reduced-motion: reduce") {
		t.Fatalf("/login-hero.svg missing expected SVG/reduced-motion rules:\n%s", heroSVG.Body)
	}

	// 3. /shop/working-store enforces auth & admin policy, persists session selection, and returns 422 on invalid input.
	unauth := c.NewBrowser().GetJSON("/shop/working-store").AssertUnauthorized()
	assertSchema(t, "Error", unauth)

	forbidden := c.NewBrowser().ActingAs(&guestShopper).GetJSON("/shop/working-store").AssertForbidden()
	assertSchema(t, "Error", forbidden)

	browser := c.NewBrowser().ActingAs(&boss)
	initial := browser.GetJSON("/shop/working-store").AssertOK()
	assertSchema(t, "ContextChoices", initial)
	var choices tinoschema.ContextChoices
	if err := json.Unmarshal([]byte(initial.Body), &choices); err != nil {
		t.Fatalf("decode initial ContextChoices: %v", err)
	}
	if choices.Value != nil || choices.AllLabel != "Tất cả cửa hàng" || len(choices.Options) != 3 {
		t.Fatalf("unexpected initial ContextChoices: %+v", choices)
	}

	browser.PutJSON("/shop/working-store", map[string]any{"value": "quan-1"}).AssertNoContent()

	afterPick := browser.GetJSON("/shop/working-store").AssertOK()
	assertSchema(t, "ContextChoices", afterPick)
	if err := json.Unmarshal([]byte(afterPick.Body), &choices); err != nil {
		t.Fatal(err)
	}
	if choices.Value == nil || *choices.Value != "quan-1" {
		t.Fatalf("expected selected value=quan-1, got %+v", choices.Value)
	}

	for _, bad := range []map[string]any{
		{"value": "khong-ton-tai"},
		{"value": ""},
		{},
	} {
		badRes := browser.PutJSON("/shop/working-store", bad).AssertStatus(422)
		assertSchema(t, "Error", badRes)
	}

	stillQuan1 := browser.GetJSON("/shop/working-store").AssertOK()
	if err := json.Unmarshal([]byte(stillQuan1.Body), &choices); err != nil {
		t.Fatal(err)
	}
	if choices.Value == nil || *choices.Value != "quan-1" {
		t.Fatalf("expected selection quan-1 preserved after 422, got %+v", choices.Value)
	}

	browser.PutJSON("/shop/working-store", map[string]any{"value": nil}).AssertNoContent()
	afterClear := browser.GetJSON("/shop/working-store").AssertOK()
	assertSchema(t, "ContextChoices", afterClear)
	if err := json.Unmarshal([]byte(afterClear.Body), &choices); err != nil {
		t.Fatal(err)
	}
	if choices.Value != nil {
		t.Fatalf("expected value=nil after reset, got %+v", choices.Value)
	}
}
