package tinoleaf

import (
	"context"

	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/schema"
)

// Locale is the language of a panel's interface and messages.
type Locale string

const (
	// Vi is Vietnamese, the default.
	Vi Locale = "vi"
	// En is English.
	En Locale = "en"
)

// Panel is an admin panel for users of type U, served under its path. Build it with NewPanel and install it
// with New(panel) in laravel.Options.Packages.
type Panel[U auth.Authenticatable] struct {
	id            string
	path          string
	assetPrefix   string
	brand         string
	logoURL       string
	brandColor    string
	chromeColor   string
	loginScene    bool
	loginHero     *LoginHero
	loginHeroSet  bool
	appearance    *Appearance
	appearanceSet bool
	locale        Locale
	timezone      string
	access        auth.Ability[U]
	loginGuard    func(user *U) bool
	nav           []navEntry[U]

	// runtime is the panel's resources as Register compiled them.
	runtime []resourceRuntime[U]
	// customPages is the panel's standalone custom pages as Register compiled them.
	customPages []*compiledCustomPage[U]
	// clusters is the panel's compiled menu clusters, populated during Register.
	clusters []compiledCluster
	// resourceCluster maps a resource slug to its index in clusters.
	resourceCluster map[string]int
	// customPageCluster maps a custom page slug to its index in clusters.
	customPageCluster map[string]int

	widgets         []Widget[U]
	dashboardPeriod *DashboardPeriod

	demoLogins []schema.DemoLogin

	globalSearchPlaceholder    string
	globalSearchPlaceholderSet bool

	databaseNotifications    bool
	notificationsPollSeconds int
	tablePreferences         bool
	savedViews               *SavedViews[U]

	area             schema.PanelArea
	environmentLabel string
	emptyEntryText   string
	compactTopbar    bool
	flushTabs        bool
	contextPicker    *ContextPicker
	contextPickerSet bool
	userRoles        func(*U) string
	profile          *Profile
	passwordReset    *PasswordReset[U]
	// totpCipher is the application's cipher for TOTP secrets, set on every panel by Package.Register; nil
	// uses APP_KEY.
	totpCipher TOTPSecretCipher

	// all is every panel of the application, as Register received them, for the panel picker.
	all []AnyPanel
}

type navEntryKind uint8

const (
	navEntryResource navEntryKind = iota
	navEntryCustomPage
	navEntryGroup
	navEntryCluster
	navEntryClusterSection
)

// navEntry is one declaration in menu order: a resource, a standalone custom page, a navigation group
// heading, a menu cluster, or a section heading inside the currently open cluster.
type navEntry[U auth.Authenticatable] struct {
	kind        navEntryKind
	label       string
	clusterSlug string
	clusterIcon schema.Icon
	resource    ResourceOf[U]
	customPage  *CustomPage[U]
}

// clusterMember is one resource or custom page entry inside a compiled cluster section.
type clusterMember struct {
	slug       string
	customPage bool
}

// compiledClusterSection is one titled or untitled section inside a compiled menu cluster.
type compiledClusterSection struct {
	label   string
	members []clusterMember
}

// compiledCluster is a menu cluster verified at boot: its slug, label, icon, and sections in order.
type compiledCluster struct {
	slug     string
	label    string
	icon     schema.Icon
	sections []compiledClusterSection
}

// NewPanel returns a panel with the id (a slug, such as "admin") served at /<id>, in Vietnamese, in the
// Asia/Ho_Chi_Minh time zone. Access is required.
func NewPanel[U auth.Authenticatable](id string) *Panel[U] {
	return &Panel[U]{id: id, path: "/" + id, brand: id, locale: Vi, timezone: "Asia/Ho_Chi_Minh"}
}

// Path sets the URL prefix, such as "/admin".
func (p *Panel[U]) Path(path string) *Panel[U] { p.path = path; return p }

// AssetPrefix sets an optional URL path prefix prepended to /vendor/tinoleaf/ asset URLs in the HTML
// shell, such as "/go" when a reverse proxy strips that prefix before forwarding asset requests.
// Empty by default; the app itself still serves the bundle at /vendor/tinoleaf/.
func (p *Panel[U]) AssetPrefix(prefix string) *Panel[U] { p.assetPrefix = prefix; return p }

// Brand sets the name shown in the sidebar, the sign-in page and the browser tab.
func (p *Panel[U]) Brand(name string) *Panel[U] { p.brand = name; return p }

// Logo sets the URL of the logo shown beside the brand name.
func (p *Panel[U]) Logo(url string) *Panel[U] { p.logoURL = url; return p }

// BrandColor sets the brand colour as #rrggbb, such as "#1a40a0": buttons, the selected menu item and
// brand text take it, at AA contrast on light and dark surfaces. Default Tino green.
func (p *Panel[U]) BrandColor(color string) *Panel[U] { p.brandColor = color; return p }

// ChromeColor sets the frame background colour (sidebar, top bar, and sign-in hero) as #rrggbb,
// such as "#0f2a6e". Independent from BrandColor; empty keeps the area's default frame.
func (p *Panel[U]) ChromeColor(color string) *Panel[U] { p.chromeColor = color; return p }

// LoginScene keeps the 3D leaf scene in the sign-in hero even when Logo is set.
func (p *Panel[U]) LoginScene() *Panel[U] { p.loginScene = true; return p }

// LoginHero sets custom same-origin artwork and optional copy for the sign-in hero, replacing the
// 3D leaf scene and hero logo. Mutually exclusive with LoginScene.
func (p *Panel[U]) LoginHero(hero *LoginHero) *Panel[U] {
	p.loginHero = hero
	p.loginHeroSet = true
	return p
}

// Appearance configures the panel's default colour palette, font, corner style, and optional user
// customization drawer (schema/v1 1.18). Setting Palette cannot be combined with BrandColor or ChromeColor.
func (p *Panel[U]) Appearance(appearance *Appearance) *Panel[U] {
	p.appearance = appearance
	p.appearanceSet = true
	return p
}

// Locale sets the language: Vi (default) or En.
func (p *Panel[U]) Locale(locale Locale) *Panel[U] { p.locale = locale; return p }

// Timezone sets the IANA time zone dates are shown in, such as "Asia/Ho_Chi_Minh".
func (p *Panel[U]) Timezone(name string) *Panel[U] { p.timezone = name; return p }

// Access is the policy that lets a user into the panel at all. It runs at sign-in, before the session is
// kept, and on every request. Required.
func (p *Panel[U]) Access(ability auth.Ability[U]) *Panel[U] { p.access = ability; return p }

// LoginGuard adds a check of the application's own sign-in rules (locked, banned, two-factor…): false
// refuses the sign-in and every request of a session that already exists.
func (p *Panel[U]) LoginGuard(guard func(user *U) bool) *Panel[U] { p.loginGuard = guard; return p }

// DemoLogin lists an account on the login page of a public demo, the first one filling the form. The
// password is sent to every visitor, so never call it on a real panel. At most five.
func (p *Panel[U]) DemoLogin(label, email, password string) *Panel[U] {
	p.demoLogins = append(p.demoLogins, schema.DemoLogin{Label: label, Email: email, Password: password})
	return p
}

// GlobalSearchPlaceholder sets custom placeholder text shown inside the topbar global search input (⌘K).
func (p *Panel[U]) GlobalSearchPlaceholder(placeholder string) *Panel[U] {
	p.globalSearchPlaceholder = placeholder
	p.globalSearchPlaceholderSet = true
	return p
}

// DatabaseNotifications puts a bell in the top bar with each user's inbox of this panel, kept in the
// table that CreateNotificationsTable makes. Send to it with NewPanelNotification.
func (p *Panel[U]) DatabaseNotifications() *Panel[U] {
	p.databaseNotifications = true
	return p
}

// NotificationsPollSeconds sets the seconds between two refreshes of the bell while the page is
// visible, 30 to 300. Without it the bell refreshes when the user opens it or changes page.
func (p *Panel[U]) NotificationsPollSeconds(seconds int) *Panel[U] {
	p.notificationsPollSeconds = seconds
	return p
}

// TablePreferences persists each user's table column visibility, order, and row density in the table
// created by CreateTablePreferencesTable (schema/v1 1.15).
func (p *Panel[U]) TablePreferences() *Panel[U] {
	p.tablePreferences = true
	return p
}

// SavedViews enables personal and team-shared table shortcuts persisted in the table created by
// CreateSavedViewsTable (schema/v1 1.16). Team sharing is denied by default unless cfg.CanShare(..) is set.
func (p *Panel[U]) SavedViews(cfg *SavedViews[U]) *Panel[U] {
	if cfg == nil {
		cfg = NewSavedViews[U]()
	}
	p.savedViews = cfg
	return p
}

func (p *Panel[U]) hasSavedViews() bool { return p.savedViews != nil }

func (p *Panel[U]) canShareViews(ctx context.Context, user *U) (bool, error) {
	return p.savedViews.allowsShare(ctx, user)
}

// StaffArea draws the staff area: a staff badge on the top bar and the sign-in page, for panels the shop's
// own staff use rather than its customers.
func (p *Panel[U]) StaffArea() *Panel[U] { p.area = schema.PanelAreaStaff; return p }

// EnvironmentLabel puts a chip on the top bar naming the environment, such as "Sản xuất" or "Thử nghiệm",
// 1 to 40 characters.
func (p *Panel[U]) EnvironmentLabel(label string) *Panel[U] { p.environmentLabel = label; return p }

// EmptyEntryText is what entries without a value show on record pages, 1 to 40 characters, such as "Chưa có";
// TextEntry.Placeholder wins for its entry. Default: a dash.
func (p *Panel[U]) EmptyEntryText(text string) *Panel[U] { p.emptyEntryText = text; return p }

// CompactTopbar moves the language switch, theme toggle, and EnvironmentLabel into the account menu at all widths.
func (p *Panel[U]) CompactTopbar() *Panel[U] { p.compactTopbar = true; return p }

// FlushTabs draws every group of page tabs as a bar along the edges of the frame on each page that shows them
// (schema/v1 1.24). The bar keeps its place while the page below scrolls and while the next one loads.
func (p *Panel[U]) FlushTabs() *Panel[U] { p.flushTabs = true; return p }

// ContextPicker connects a working-context picker on the left side of the top bar to an application-owned endpoint.
func (p *Panel[U]) ContextPicker(picker *ContextPicker) *Panel[U] {
	p.contextPicker = picker
	p.contextPickerSet = true
	return p
}

// UserRoles gives the user's roles as one line for the account menu, such as "Chủ cửa hàng" (Me.roles);
// an empty string shows none.
func (p *Panel[U]) UserRoles(roles func(*U) string) *Panel[U] { p.userRoles = roles; return p }

// Profile adds a profile page at {path}/profile, linked from the account menu: see Profile.
func (p *Panel[U]) Profile(profile *Profile) *Panel[U] { p.profile = profile; return p }

// PasswordReset offers "Forgot password?" on the login page: a one-time link by email that sets a new
// password, then the user signs in again (two-step sign-in still applies). Off by default; see
// PasswordReset.
func (p *Panel[U]) PasswordReset(reset *PasswordReset[U]) *Panel[U] {
	p.passwordReset = reset
	return p
}

// DashboardPeriod configures the page-level period picker on the dashboard header (schema/v1 1.14).
func (p *Panel[U]) DashboardPeriod(period *DashboardPeriod) *Panel[U] {
	p.dashboardPeriod = period
	return p
}

// twoFactorOn says whether a panel of the application with user type U offers two-step sign-in. One
// session serves every panel, so then each of them asks a user who turned it on for a code at sign-in.
func (p *Panel[U]) twoFactorOn() bool {
	for _, any := range p.all {
		if other, ok := any.(*Panel[U]); ok && other.profile != nil && other.profile.twoFactorIssuer != "" {
			return true
		}
	}
	return false
}

// NavigationGroup starts a labelled group of the menu; resources added after it belong to it.
// Calling NavigationGroup closes any currently open cluster.
func (p *Panel[U]) NavigationGroup(label string) *Panel[U] {
	p.nav = append(p.nav, navEntry[U]{kind: navEntryGroup, label: label})
	return p
}

// Cluster closes any currently open navigation group or cluster and starts a menu cluster shown as
// a single item in its own untitled sidebar group. Resources added after Cluster belong to it until
// the next NavigationGroup or Cluster call.
func (p *Panel[U]) Cluster(slug, label string, icon schema.Icon) *Panel[U] {
	p.nav = append(p.nav, navEntry[U]{kind: navEntryCluster, clusterSlug: slug, label: label, clusterIcon: icon})
	return p
}

// ClusterSection starts a labelled section inside the currently open cluster's secondary navigation.
// Resources declared in a cluster before the first ClusterSection appear in a leading untitled section.
func (p *Panel[U]) ClusterSection(label string) *Panel[U] {
	p.nav = append(p.nav, navEntry[U]{kind: navEntryClusterSection, label: label})
	return p
}

// Resource adds a resource, in menu order, to the currently open navigation group or cluster.
func (p *Panel[U]) Resource(r ResourceOf[U]) *Panel[U] {
	p.nav = append(p.nav, navEntry[U]{kind: navEntryResource, resource: r})
	return p
}

// CustomPage adds a standalone custom page, in menu order, to the currently open navigation group or cluster.
func (p *Panel[U]) CustomPage(page *CustomPage[U]) *Panel[U] {
	p.nav = append(p.nav, navEntry[U]{kind: navEntryCustomPage, customPage: page})
	return p
}

func (p *Panel[U]) declaredCustomPages() []*CustomPage[U] {
	var out []*CustomPage[U]
	for _, e := range p.nav {
		if e.kind == navEntryCustomPage {
			out = append(out, e.customPage)
		}
	}
	return out
}

func (p *Panel[U]) resources() []ResourceOf[U] {
	var out []ResourceOf[U]
	for _, e := range p.nav {
		if e.resource != nil {
			out = append(out, e.resource)
		}
	}
	return out
}

func (p *Panel[U]) panelPath() string { return p.path }
func (p *Panel[U]) panelID() string   { return p.id }

func (p *Panel[U]) setTOTPCipher(cipher TOTPSecretCipher) { p.totpCipher = cipher }

func (p *Panel[U]) globalSearchPlaceholderText() string { return p.globalSearchPlaceholder }

// LoginHero configures custom same-origin artwork and optional copy for the sign-in hero.
// Build it with NewLoginHero and attach it with Panel.LoginHero.
type LoginHero struct {
	imageURL string
	label    string
	labelSet bool
	title    string
	titleSet bool
	text     string
	textSet  bool
}

// NewLoginHero creates a sign-in hero configuration using the same-origin imageURL, such as "/anh/dang-nhap.svg".
func NewLoginHero(imageURL string) *LoginHero { return &LoginHero{imageURL: imageURL} }

// Label sets the accessible label of the sign-in hero aside, 1 to 40 characters; omitted uses the default label.
func (h *LoginHero) Label(label string) *LoginHero {
	h.label = label
	h.labelSet = true
	return h
}

// Title sets the heading shown over the sign-in hero image, 1 to 120 characters; omitted uses the default title.
func (h *LoginHero) Title(title string) *LoginHero {
	h.title = title
	h.titleSet = true
	return h
}

// Text sets the supporting paragraph below the sign-in hero heading, 1 to 240 characters; omitted uses the default text.
func (h *LoginHero) Text(text string) *LoginHero {
	h.text = text
	h.textSet = true
	return h
}

func (h *LoginHero) toSchema() *schema.LoginHero {
	if h == nil {
		return nil
	}
	return &schema.LoginHero{
		ImageURL: h.imageURL,
		Label:    h.label,
		Title:    h.title,
		Text:     h.text,
	}
}

// ContextPicker configures the working-context picker shown on the left side of the top bar.
// Build it with NewContextPicker and attach it with Panel.ContextPicker.
type ContextPicker struct {
	label    string
	endpoint string
}

// NewContextPicker creates a working-context picker with accessible label (1 to 40 characters) and same-origin endpoint.
func NewContextPicker(label, endpoint string) *ContextPicker {
	return &ContextPicker{label: label, endpoint: endpoint}
}

func (c *ContextPicker) toSchema() *schema.ContextPickerRef {
	if c == nil {
		return nil
	}
	return &schema.ContextPickerRef{
		Label:    c.label,
		Endpoint: c.endpoint,
	}
}

// Palette names a built-in UI colour palette (schema/v1 1.18).
type Palette = schema.Palette

// Built-in UI colour palettes for Appearance.Palette.
const (
	PaletteLeaf   = schema.PaletteLeaf
	PaletteOcean  = schema.PaletteOcean
	PaletteIndigo = schema.PaletteIndigo
	PaletteViolet = schema.PaletteViolet
	PaletteLotus  = schema.PaletteLotus
	PaletteAmber  = schema.PaletteAmber
	PaletteTeal   = schema.PaletteTeal
	PaletteSlate  = schema.PaletteSlate
)

// PanelFont names a UI sans-serif font (schema/v1 1.18).
type PanelFont = schema.PanelFont

// Built-in UI sans-serif fonts for Appearance.Font.
const (
	FontInter  = schema.PanelFontInter
	FontNunito = schema.PanelFontNunito
	FontPlex   = schema.PanelFontPlex
	FontSource = schema.PanelFontSource
	FontSystem = schema.PanelFontSystem
)

// Corners names a corner radius style (schema/v1 1.18).
type Corners = schema.Corners

// Built-in corner radius styles for Appearance.Corners.
const (
	CornersRound = schema.CornersRound
	CornersSoft  = schema.CornersSoft
)

// Appearance configures a panel's default palette, font, corner style, and optional user customization drawer.
// Build it with NewAppearance and attach it with Panel.Appearance.
type Appearance struct {
	palette    Palette
	font       PanelFont
	corners    Corners
	userChoice bool
}

// NewAppearance returns an empty Appearance builder; all fields are optional.
func NewAppearance() *Appearance { return &Appearance{} }

// Palette sets the panel's default colour palette. Cannot be combined with BrandColor or ChromeColor.
func (a *Appearance) Palette(p Palette) *Appearance { a.palette = p; return a }

// Font sets the panel's default UI font.
func (a *Appearance) Font(f PanelFont) *Appearance { a.font = f; return a }

// Corners sets the panel's default corner radius style.
func (a *Appearance) Corners(c Corners) *Appearance { a.corners = c; return a }

// UserChoice enables the "Giao diện" / "Appearance" drawer in the account menu.
func (a *Appearance) UserChoice() *Appearance { a.userChoice = true; return a }

func (a *Appearance) isEmpty() bool {
	return a == nil || (a.palette == "" && a.font == "" && a.corners == "" && !a.userChoice)
}

func (a *Appearance) toSchema() *schema.Appearance {
	if a.isEmpty() {
		return nil
	}
	return &schema.Appearance{
		Palette:    a.palette,
		Font:       a.font,
		Corners:    a.corners,
		UserChoice: a.userChoice,
	}
}
