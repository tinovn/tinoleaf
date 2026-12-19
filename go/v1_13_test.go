package tinoleaf_test

import (
	json "encoding/json/v2"
	"os"
	"path/filepath"
	"strings"
	"testing"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/internal/schematest"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func TestV113CompactTopbarLoginHeroAndContextPickerBootAndPage(t *testing.T) {
	compact := tinoleaf.NewPanel[User]("admin").
		Path("/admin").
		Brand("Shop").
		Locale(tinoleaf.Vi).
		StaffArea().
		EnvironmentLabel("Bản thử").
		Profile(tinoleaf.NewProfile()).
		CompactTopbar().
		LoginHero(
			tinoleaf.NewLoginHero("/images/shop-login-hero.svg").
				Label("Không gian cửa hàng").
				Title("Quản lý đơn hàng và hàng hoá tại một nơi.").
				Text("Theo dõi doanh thu, tồn kho và đơn cần xử lý theo từng cửa hàng."),
		).
		ContextPicker(tinoleaf.NewContextPicker("Cửa hàng làm việc", "/shop/working-store")).
		Access(viewPanel)

	minHero := tinoleaf.NewPanel[User]("hero-min").
		Path("/hero-min").
		Brand("Tối giản").
		LoginHero(tinoleaf.NewLoginHero("/anh/dang-nhap.svg")).
		Access(viewPanel)

	plain := tinoleaf.NewPanel[User]("plain").
		Path("/plain").
		Brand("Mặc định").
		Access(viewPanel)

	c := newApp(t, compact, minHero, plain)
	boss := makeUser(t, c, "boss@example.vn", true, false)

	// 1. Compact Shop panel Boot matches boot.shop-compact.json, and _schema Page carries the same PanelInfo.
	wantBootFixture, err := os.ReadFile(filepath.Join(schematest.SchemaDir(), "fixtures", "boot.shop-compact.json"))
	if err != nil {
		t.Fatal(err)
	}
	shellRes := c.Get("/admin").AssertOK()
	bootRaw := extractBootJSON(t, shellRes.Body)
	assertSchema(t, "Boot", bootRaw)
	sameJSON(t, []byte(bootRaw), wantBootFixture)

	pageRes := c.ActingAs(boss).GetJSON("/admin/_schema?page=").AssertOK()
	assertSchema(t, "Page", pageRes.Body)
	var boot tinoschema.Boot
	if err := json.Unmarshal([]byte(bootRaw), &boot); err != nil {
		t.Fatalf("decode compact boot: %v", err)
	}
	var page tinoschema.Page
	if err := json.Unmarshal([]byte(pageRes.Body), &page); err != nil {
		t.Fatalf("decode compact page: %v", err)
	}
	gotPanelRaw, _ := json.Marshal(page.Panel)
	wantPanelRaw, _ := json.Marshal(boot.Panel)
	sameJSON(t, gotPanelRaw, wantPanelRaw)

	// 2. Minimal LoginHero omits optional label/title/text in both Boot and Page.
	minShell := c.Get("/hero-min").AssertOK()
	minBootRaw := extractBootJSON(t, minShell.Body)
	assertSchema(t, "Boot", minBootRaw)
	for _, absent := range []string{"compact_topbar", "context_picker", `"label"`, `"title"`, `"text"`} {
		if strings.Contains(minBootRaw, absent) {
			t.Fatalf("minimal hero boot should omit %s: %s", absent, minBootRaw)
		}
	}

	minPageRes := c.ActingAs(boss).GetJSON("/hero-min/_schema?page=").AssertOK()
	assertSchema(t, "Page", minPageRes.Body)
	var minPage tinoschema.Page
	if err := json.Unmarshal([]byte(minPageRes.Body), &minPage); err != nil {
		t.Fatalf("decode hero-min page: %v", err)
	}
	if minPage.Panel.Brand.LoginHero == nil || minPage.Panel.Brand.LoginHero.ImageURL != "/anh/dang-nhap.svg" {
		t.Fatalf("hero-min page login_hero = %+v", minPage.Panel.Brand.LoginHero)
	}

	// 3. Plain panel omits all three new fields in both Boot and Page.
	plainShell := c.Get("/plain").AssertOK()
	plainBootRaw := extractBootJSON(t, plainShell.Body)
	assertSchema(t, "Boot", plainBootRaw)
	for _, absent := range []string{"compact_topbar", "login_hero", "context_picker"} {
		if strings.Contains(plainBootRaw, absent) {
			t.Fatalf("plain boot should omit %s: %s", absent, plainBootRaw)
		}
	}

	plainPageRes := c.ActingAs(boss).GetJSON("/plain/_schema?page=").AssertOK()
	assertSchema(t, "Page", plainPageRes.Body)
	for _, absent := range []string{"compact_topbar", "login_hero", "context_picker"} {
		if strings.Contains(plainPageRes.Body, absent) {
			t.Fatalf("plain page should omit %s: %s", absent, plainPageRes.Body)
		}
	}
}
