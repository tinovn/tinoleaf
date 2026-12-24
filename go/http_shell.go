package tinoleaf

import (
	json "encoding/json/v2"
	"html"
	"net/url"
	"strings"

	"go.laravel.com/view"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// shell serves the HTML page every panel URL opens on (schema/v1/http-contract.md §2): the Boot JSON in a
// data attribute and the renderer's two files, with no inline script or style. Paths whose first segment
// starts with "_" are endpoints, never pages.
func (p *Panel[U]) shell(r *web.Request) *web.Response {
	rest := strings.TrimPrefix(strings.TrimPrefix(r.URL.Path, p.path), "/")
	if strings.HasPrefix(rest, "_") {
		return web.Abort(404)
	}
	boot, err := json.Marshal(schema.Boot{Schema: SchemaVersion, Panel: p.info(), DemoLogins: p.demoLogins, PasswordReset: p.passwordReset != nil})
	if err != nil {
		return web.Fail(err)
	}
	css := prefixAssetURL(p.assetPrefix, view.VendorAsset(r, AssetNamespace, "tinoleaf.css"))
	js := prefixAssetURL(p.assetPrefix, view.VendorAsset(r, AssetNamespace, "tinoleaf.js"))
	return web.HTML("<!DOCTYPE html>\n<html lang=\"" + string(p.locale) + "\">\n<head>\n<meta charset=\"utf-8\">\n" +
		"<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>" + html.EscapeString(p.brand) + "</title>\n" +
		"<link rel=\"stylesheet\" href=\"" + html.EscapeString(css) + "\">\n" +
		"<script type=\"module\" src=\"" + html.EscapeString(js) + "\"></script>\n</head>\n" +
		"<body><div id=\"tinoleaf\" data-boot=\"" + html.EscapeString(string(boot)) + "\"></div></body>\n</html>\n")
}

// prefixAssetURL applies prefix to the URL from view.VendorAsset. When prefix is empty raw is returned
// unchanged; otherwise the origin is stripped so the shell emits a root-relative path with the content
// hash intact (for example /go/vendor/tinoleaf/tinoleaf.js?id=<hash>), staying same-origin for CSP 'self'.
func prefixAssetURL(prefix, raw string) string {
	if prefix == "" {
		return raw
	}
	u, err := url.Parse(raw)
	if err != nil {
		return prefix + raw
	}
	return prefix + u.RequestURI()
}

// info is the panel as the renderer knows it.
func (p *Panel[U]) info() schema.PanelInfo {
	return schema.PanelInfo{
		ID:   p.id,
		Path: p.path,
		Brand: schema.Brand{
			Name:        p.brand,
			LogoURL:     p.logoURL,
			Color:       p.brandColor,
			ChromeColor: p.chromeColor,
			LoginScene:  p.loginScene,
			LoginHero:   p.loginHero.toSchema(),
		},
		Appearance: p.appearance.toSchema(),
		Locale:     schema.Locale(p.locale),
		Timezone:   p.timezone,

		Area:             p.area,
		EnvironmentLabel: p.environmentLabel,
		EmptyEntryText:   p.emptyEntryText,
		HasProfile:       p.profile != nil,
		CompactTopbar:    p.compactTopbar,
		FlushTabs:        p.flushTabs,
		ContextPicker:    p.contextPicker.toSchema(),
	}
}
