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

func TestV118AppearanceBootAndPage(t *testing.T) {
	full := tinoleaf.NewPanel[User]("admin").
		Path("/admin").
		Brand("Shop").
		Locale(tinoleaf.Vi).
		Appearance(
			tinoleaf.NewAppearance().
				Palette(tinoleaf.PaletteOcean).
				Font(tinoleaf.FontNunito).
				Corners(tinoleaf.CornersSoft).
				UserChoice(),
		).
		Access(viewPanel)

	brandedChoice := tinoleaf.NewPanel[User]("branded-choice").
		Path("/branded-choice").
		Brand("Bếp & Kho").
		BrandColor("#0f766e").
		ChromeColor("#134e4a").
		Appearance(
			tinoleaf.NewAppearance().
				Font(tinoleaf.FontPlex).
				Corners(tinoleaf.CornersRound).
				UserChoice(),
		).
		Access(viewPanel)

	plain := tinoleaf.NewPanel[User]("plain").
		Path("/plain").
		Brand("Tiệm bánh Lá").
		Access(viewPanel)

	c := newApp(t, full, brandedChoice, plain)
	boss := makeUser(t, c, "boss@example.vn", true, false)

	// 1. Full appearance matches boot.shop-appearance.json and emits identically in Page.
	wantBootFixture, err := os.ReadFile(filepath.Join(schematest.SchemaDir(), "fixtures", "boot.shop-appearance.json"))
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
		t.Fatalf("decode boot: %v", err)
	}
	var page tinoschema.Page
	if err := json.Unmarshal([]byte(pageRes.Body), &page); err != nil {
		t.Fatalf("decode page: %v", err)
	}
	gotPanelRaw, _ := json.Marshal(page.Panel)
	wantPanelRaw, _ := json.Marshal(boot.Panel)
	sameJSON(t, gotPanelRaw, wantPanelRaw)

	// 2. BrandColor + ChromeColor combined with Appearance (without Palette) succeeds.
	brandedRes := c.Get("/branded-choice").AssertOK()
	brandedBootRaw := extractBootJSON(t, brandedRes.Body)
	assertSchema(t, "Boot", brandedBootRaw)
	var brandedBoot tinoschema.Boot
	if err := json.Unmarshal([]byte(brandedBootRaw), &brandedBoot); err != nil {
		t.Fatalf("decode branded boot: %v", err)
	}
	if brandedBoot.Panel.Appearance == nil || brandedBoot.Panel.Appearance.Palette != "" || brandedBoot.Panel.Appearance.Font != tinoleaf.FontPlex || !brandedBoot.Panel.Appearance.UserChoice {
		t.Fatalf("branded-choice appearance = %+v", brandedBoot.Panel.Appearance)
	}

	// 3. Plain panel omits appearance completely in Boot and Page.
	plainShell := c.Get("/plain").AssertOK()
	plainBootRaw := extractBootJSON(t, plainShell.Body)
	assertSchema(t, "Boot", plainBootRaw)
	if strings.Contains(plainBootRaw, "appearance") {
		t.Fatalf("plain panel boot should omit appearance: %s", plainBootRaw)
	}
	plainPageRes := c.ActingAs(boss).GetJSON("/plain/_schema?page=").AssertOK()
	assertSchema(t, "Page", plainPageRes.Body)
	if strings.Contains(plainPageRes.Body, `"appearance"`) {
		t.Fatalf("plain panel page should omit appearance: %s", plainPageRes.Body)
	}
}

func TestV118AppearanceBootChecks(t *testing.T) {
	wantErr := "cannot combine appearance palette with brand_color or chrome_color; remove one of them."

	for _, tc := range []struct {
		name  string
		panel *tinoleaf.Panel[User]
		want  string
	}{
		{
			name: "palette with brand_color",
			panel: tinoleaf.NewPanel[User]("admin").
				BrandColor("#1a40a0").
				Appearance(tinoleaf.NewAppearance().Palette(tinoleaf.PaletteOcean)).
				Access(viewPanel),
			want: wantErr,
		},
		{
			name: "palette with chrome_color",
			panel: tinoleaf.NewPanel[User]("admin").
				ChromeColor("#0f2a6e").
				Appearance(tinoleaf.NewAppearance().Palette(tinoleaf.PaletteSlate)).
				Access(viewPanel),
			want: wantErr,
		},
		{
			name: "nil appearance",
			panel: tinoleaf.NewPanel[User]("admin").
				Appearance(nil).
				Access(viewPanel),
			want: "Appearance(..) requires non-nil NewAppearance().",
		},
		{
			name: "invalid palette key",
			panel: tinoleaf.NewPanel[User]("admin").
				Appearance(tinoleaf.NewAppearance().Palette(tinoleaf.Palette("crimson"))).
				Access(viewPanel),
			want: "appearance palette `crimson` is not supported.",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			err := bootError(tc.panel)
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("got err=%v, want substring %q", err, tc.want)
			}
		})
	}
}
