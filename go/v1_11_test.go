package tinoleaf_test

import (
	json "encoding/json/v2"
	"strings"
	"testing"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func TestV111LoginSceneBootAndPage(t *testing.T) {
	branded := tinoleaf.NewPanel[User]("branded").
		Path("/branded").
		Brand("Tiệm bánh Lá").
		Logo("/images/logo.svg").
		ChromeColor("#134e4a").
		LoginScene().
		Access(viewPanel)
	plain := tinoleaf.NewPanel[User]("plain").
		Path("/plain").
		Brand("Logo mặc định").
		Logo("/images/logo.svg").
		Access(viewPanel)
	sceneOnly := tinoleaf.NewPanel[User]("scene-only").
		Path("/scene-only").
		Brand("Chỉ hình lá").
		LoginScene().
		Access(viewPanel)

	c := newApp(t, branded, plain, sceneOnly)
	boss := makeUser(t, c, "boss@example.vn", true, false)

	// 1. Panel with Logo + LoginScene emits login_scene: true in both Boot and _schema Page.
	shellRes := c.Get("/branded").AssertOK()
	bootRaw := extractBootJSON(t, shellRes.Body)
	assertSchema(t, "Boot", bootRaw)
	var boot tinoschema.Boot
	if err := json.Unmarshal([]byte(bootRaw), &boot); err != nil {
		t.Fatalf("decode branded boot: %v", err)
	}
	if boot.Panel.Brand.LogoURL != "/images/logo.svg" || boot.Panel.Brand.ChromeColor != "#134e4a" || !boot.Panel.Brand.LoginScene {
		t.Fatalf("branded boot brand = %+v, want logo_url=/images/logo.svg chrome_color=#134e4a login_scene=true", boot.Panel.Brand)
	}

	pageRes := c.ActingAs(boss).GetJSON("/branded/_schema?page=").AssertOK()
	assertSchema(t, "Page", pageRes.Body)
	var page tinoschema.Page
	if err := json.Unmarshal([]byte(pageRes.Body), &page); err != nil {
		t.Fatalf("decode branded page: %v", err)
	}
	if page.Panel.Brand.LogoURL != "/images/logo.svg" || !page.Panel.Brand.LoginScene {
		t.Fatalf("branded page brand = %+v, want logo_url=/images/logo.svg login_scene=true", page.Panel.Brand)
	}

	// 2. Panel without LoginScene omits login_scene in both Boot and Page.
	plainShell := c.Get("/plain").AssertOK()
	plainBootRaw := extractBootJSON(t, plainShell.Body)
	assertSchema(t, "Boot", plainBootRaw)
	if strings.Contains(plainBootRaw, "login_scene") {
		t.Fatalf("plain boot should omit login_scene: %s", plainBootRaw)
	}

	plainPage := c.ActingAs(boss).GetJSON("/plain/_schema?page=").AssertOK()
	assertSchema(t, "Page", plainPage.Body)
	if strings.Contains(plainPage.Body, "login_scene") {
		t.Fatalf("plain page should omit login_scene: %s", plainPage.Body)
	}

	// 3. Panel with LoginScene and no Logo boots cleanly and emits login_scene: true.
	sceneOnlyShell := c.Get("/scene-only").AssertOK()
	sceneOnlyBootRaw := extractBootJSON(t, sceneOnlyShell.Body)
	assertSchema(t, "Boot", sceneOnlyBootRaw)
	var sceneOnlyBoot tinoschema.Boot
	if err := json.Unmarshal([]byte(sceneOnlyBootRaw), &sceneOnlyBoot); err != nil {
		t.Fatalf("decode scene-only boot: %v", err)
	}
	if sceneOnlyBoot.Panel.Brand.LogoURL != "" || !sceneOnlyBoot.Panel.Brand.LoginScene {
		t.Fatalf("scene-only boot brand = %+v, want empty logo_url and login_scene=true", sceneOnlyBoot.Panel.Brand)
	}

	sceneOnlyPageRes := c.ActingAs(boss).GetJSON("/scene-only/_schema?page=").AssertOK()
	assertSchema(t, "Page", sceneOnlyPageRes.Body)
	var sceneOnlyPage tinoschema.Page
	if err := json.Unmarshal([]byte(sceneOnlyPageRes.Body), &sceneOnlyPage); err != nil {
		t.Fatalf("decode scene-only page: %v", err)
	}
	if !sceneOnlyPage.Panel.Brand.LoginScene {
		t.Fatalf("scene-only page brand = %+v, want login_scene=true", sceneOnlyPage.Panel.Brand)
	}
}
