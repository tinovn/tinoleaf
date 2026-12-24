package schema

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
)

// LoginHero is custom same-origin hero artwork and optional copy for the sign-in page,
// replacing the 3D leaf scene and hero logo.
type LoginHero struct {
	ImageURL string `json:"image_url"`
	Label    string `json:"label,omitempty"`
	Title    string `json:"title,omitempty"`
	Text     string `json:"text,omitempty"`
}

// Brand identifies the panel name and optional logo shown in the UI shell.
type Brand struct {
	Name    string `json:"name"`
	LogoURL string `json:"logo_url,omitempty"`
	// Color is the brand colour as #rrggbb; the renderer derives the panel's brand tokens from it.
	Color string `json:"color,omitempty"`
	// ChromeColor is the frame background colour (sidebar and top bar) as #rrggbb; absent keeps the area's default frame.
	ChromeColor string `json:"chrome_color,omitempty"`
	// LoginScene keeps the 3D leaf scene in the sign-in hero even when LogoURL is set.
	LoginScene bool `json:"login_scene,omitzero"`
	// LoginHero sets custom same-origin artwork and optional copy for the sign-in hero.
	LoginHero *LoginHero `json:"login_hero,omitempty"`
	// LoginFooter is the line at the bottom of the sign-in pages (schema/v1 1.22): nil is the default line, an empty
	// text none. Only the Rust version sends it.
	LoginFooter *string `json:"login_footer,omitempty"`
}

// ContextPickerRef configures the top-bar working-context picker backed by an application endpoint.
type ContextPickerRef struct {
	Label    string `json:"label"`
	Endpoint string `json:"endpoint"`
}

// Palette is a named UI colour palette key (schema/v1 1.18). The server sends only the key; the renderer owns the palette table.
type Palette string

// Built-in UI colour palette keys.
const (
	PaletteLeaf   Palette = "leaf"
	PaletteOcean  Palette = "ocean"
	PaletteIndigo Palette = "indigo"
	PaletteViolet Palette = "violet"
	PaletteLotus  Palette = "lotus"
	PaletteAmber  Palette = "amber"
	PaletteTeal   Palette = "teal"
	PaletteSlate  Palette = "slate"
)

// PanelFont is a UI sans-serif font key (schema/v1 1.18). Absent or PanelFontInter uses the default Inter font.
type PanelFont string

// Built-in UI sans-serif font keys.
const (
	PanelFontInter  PanelFont = "inter"
	PanelFontNunito PanelFont = "nunito"
	PanelFontPlex   PanelFont = "plex"
	PanelFontSource PanelFont = "source"
	PanelFontSystem PanelFont = "system"
)

// Corners is the corner radius style (schema/v1 1.18): round (default) or soft (data-corner="soft").
type Corners string

// Built-in corner radius styles.
const (
	CornersRound Corners = "round"
	CornersSoft  Corners = "soft"
)

// Appearance configures a panel's default palette, font, corner style, and optional user customization drawer (schema/v1 1.18).
type Appearance struct {
	Palette    Palette   `json:"palette,omitempty"`
	Font       PanelFont `json:"font,omitempty"`
	Corners    Corners   `json:"corners,omitempty"`
	UserChoice bool      `json:"user_choice,omitzero"`
}

// PanelInfo describes a panel's routing prefix, branding, language, and time zone.
type PanelInfo struct {
	ID         string      `json:"id"`
	Path       string      `json:"path"`
	Brand      Brand       `json:"brand"`
	Appearance *Appearance `json:"appearance,omitempty"`
	Locale     Locale      `json:"locale"`
	Timezone   string      `json:"timezone"`
	Area       PanelArea   `json:"area,omitempty"`
	// EnvironmentLabel is a chip on the top bar naming the environment, such as "Sản xuất".
	EnvironmentLabel string `json:"environment_label,omitempty"`
	// HasProfile: the account menu links to the profile page.
	HasProfile bool `json:"has_profile,omitzero"`
	// CompactTopbar moves the language switch, theme toggle, and environment label into the account menu at all widths.
	CompactTopbar bool `json:"compact_topbar,omitzero"`
	// HideStaffBadge leaves the staff badge out of the top bar and the sign-in page of a staff area (schema/v1
	// 1.22). Only the Rust version sends it.
	HideStaffBadge bool `json:"hide_staff_badge,omitzero"`
	// SingleLocale: the panel is in Locale only, without a language switch (schema/v1 1.22). Only the Rust version
	// sends it.
	SingleLocale bool `json:"single_locale,omitzero"`
	// FlushTabs draws every group of page tabs as a bar along the edges of the frame on each page that shows them
	// (schema/v1 1.24).
	FlushTabs bool `json:"flush_tabs,omitzero"`
	// EmptyEntryText is shown by entries without a value on record pages (schema/v1 1.23); empty draws a dash.
	EmptyEntryText string `json:"empty_entry_text,omitempty"`
	// ContextPicker configures the working-context picker in the top bar's left slot.
	ContextPicker *ContextPickerRef `json:"context_picker,omitempty"`
}

// Boot is the JSON placed in the HTML shell's data-boot attribute.
type Boot struct {
	Schema int       `json:"schema"`
	Panel  PanelInfo `json:"panel"`
	// DemoLogins is for a public demo only: accounts shown on the login page, the first filling the form.
	DemoLogins []DemoLogin `json:"demo_logins,omitempty"`
	// PasswordReset: the panel offers "Forgot password?" (Panel.PasswordReset); left out when it does not.
	PasswordReset bool `json:"password_reset,omitzero"`
	// ExternalSignIn: the app checks sign-ins itself, so the login page has no "Remember me" (schema/v1 1.21). Only the
	// Rust version sends it.
	ExternalSignIn bool `json:"external_sign_in,omitzero"`
}

// DemoLogin is one demo account on the login page of a public demo.
type DemoLogin struct {
	Label    string `json:"label"`
	Email    string `json:"email"`
	Password string `json:"password"`
}

// NavItem is a single entry inside a navigation group.
type NavItem struct {
	Label string `json:"label"`
	Page  string `json:"page"`
	Icon  Icon   `json:"icon,omitempty"`
	Badge *int   `json:"badge,omitempty"`
	// BadgeColor is the color of a count above 0; empty for the default color.
	BadgeColor Color `json:"badge_color,omitempty"`
}

// NavGroup is a section of the sidebar navigation menu.
type NavGroup struct {
	Label string    `json:"label,omitempty"`
	Items []NavItem `json:"items"`
}

// ClusterSection is one titled or untitled section inside a menu cluster's secondary navigation.
type ClusterSection struct {
	Label string    `json:"label,omitempty"`
	Items []NavItem `json:"items"`
}

// ClusterNav is the secondary navigation of a menu cluster, present on cluster resource pages and the cluster root page.
type ClusterNav struct {
	Slug     string           `json:"slug"`
	Label    string           `json:"label"`
	Icon     Icon             `json:"icon,omitempty"`
	Sections []ClusterSection `json:"sections"`
	Layout   ClusterLayout    `json:"layout,omitempty"`
}

// ClusterLayout is how a cluster's secondary navigation is drawn; empty is a side column (schema/v1 1.21).
type ClusterLayout string

// ClusterLayoutTabs is one row of tabs above the content. Only the Rust version sends it.
const ClusterLayoutTabs ClusterLayout = "tabs"

// Can describes what the current user is allowed to do on a page.
type Can struct {
	Create bool `json:"create"`
	Update bool `json:"update"`
	Delete bool `json:"delete"`
}

// ResourceMeta describes the resource a page belongs to.
type ResourceMeta struct {
	Slug          string `json:"slug"`
	Label         string `json:"label"`
	SingularLabel string `json:"singular_label"`
}

// PageKind identifies the kind of panel page.
type PageKind string

const (
	// PageKindDashboard is the panel dashboard page.
	PageKindDashboard PageKind = "dashboard"
	// PageKindList is a resource list page.
	PageKindList PageKind = "list"
	// PageKindCreate is a resource create page.
	PageKindCreate PageKind = "create"
	// PageKindEdit is a resource edit page.
	PageKindEdit PageKind = "edit"
	// PageKindView is a read-only resource view page.
	PageKindView PageKind = "view"
	// PageKindProfile is the profile page: password, two-step sign-in, sessions.
	PageKindProfile PageKind = "profile"
	// PageKindCluster is the root page of a menu cluster; the renderer redirects to the first item of Page.Cluster.
	PageKindCluster PageKind = "cluster"
	// PageKindCustom is a custom page composed of ordered widget groups, resource tables, and standalone forms.
	PageKindCustom PageKind = "custom"
)

// PageMeta holds the header metadata and permissions for a page.
type PageMeta struct {
	Kind      PageKind      `json:"kind"`
	Title     string        `json:"title"`
	Resource  *ResourceMeta `json:"resource,omitempty"`
	RecordKey string        `json:"record_key,omitempty"`
	Can       Can           `json:"can"`
	Trashed   bool          `json:"trashed,omitzero"`
	Layout    PageLayout    `json:"layout,omitempty"`
}

// PageLayout is the frame of a page; empty is the usual one (schema/v1 1.21).
type PageLayout string

// PageLayoutFull has no page header and no padding: the blocks fill the height left under the top bar.
const PageLayoutFull PageLayout = "full"

// PanelLink describes one panel the current user may switch to in a multi-panel application.
type PanelLink struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Path    string `json:"path"`
	Current bool   `json:"current,omitzero"`
}

// Page is the response of GET {path}/_schema?page=<page id>.
type Page struct {
	Schema      int               `json:"schema"`
	Panel       PanelInfo         `json:"panel"`
	Navigation  []NavGroup        `json:"navigation"`
	Page        PageMeta          `json:"page"`
	Table       *Table            `json:"table,omitempty"`
	Form        *Form             `json:"form,omitempty"`
	Infolist    *Infolist         `json:"infolist,omitempty"`
	Actions     []CustomAction    `json:"actions,omitempty"`
	Widgets     Widgets           `json:"widgets,omitempty"`
	Relations   []RelationManager `json:"relations,omitempty"`
	AppSections []AppSection      `json:"app_sections,omitempty"`
	// RelationCounts: the server answers _relation-counts/{resource}/{key} (schema/v1 1.23). Only the Rust version does.
	RelationCounts bool                 `json:"relation_counts,omitzero"`
	GlobalSearch   *GlobalSearchConfig  `json:"global_search,omitzero"` // omitzero: a bar without a placeholder is {}
	Panels         []PanelLink          `json:"panels,omitempty"`
	Notifications  *NotificationsConfig `json:"notifications,omitzero"` // omitzero: a config without options is {}
	Profile        *ProfileCapabilities `json:"profile,omitempty"`
	Cluster        *ClusterNav          `json:"cluster,omitempty"`
	Description    string               `json:"description,omitempty"`
	Blocks         CustomPageBlocks     `json:"blocks,omitempty"`
	Period         *DashboardPeriodSpec `json:"period,omitempty"`
	ListKPIs       *ListKPIsSpec        `json:"list_kpis,omitempty"`
	// Redirect is the page id to open instead, on the root page of a panel with a home page chosen per user.
	Redirect string `json:"redirect,omitempty"`
}

// AppSection is a React component of the host application as a section of its own on a view page; its props are in
// InfolistRecord.AppSections[Name] (schema/v1 1.23). Only the Rust version sends it.
type AppSection struct {
	Name      string `json:"name"`
	Title     string `json:"title"`
	Component string `json:"component"`
	Icon      Icon   `json:"icon,omitempty"`
	// Position is its place, from 0, in the list of Page.Relations and Page.AppSections together.
	Position int `json:"position"`
}

// CustomPageBlock is one block inside Page.Blocks on a kind="custom" page, discriminated by its JSON "type" field.
type CustomPageBlock interface {
	isCustomPageBlock()
}

// CustomPageBlocks is a slice of CustomPageBlock nodes that dispatches on "type" when unmarshaled.
type CustomPageBlocks []CustomPageBlock

// UnmarshalJSONFrom decodes a JSON array of custom page block nodes by inspecting each node's "type".
func (bs *CustomPageBlocks) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	items, err := unmarshalTaggedSlice(dec, "custom page block", unmarshalCustomPageBlock)
	if err != nil {
		return err
	}
	*bs = items
	return nil
}

func unmarshalCustomPageBlock(raw jsontext.Value, opts json.Options) (CustomPageBlock, error) {
	typ, err := peekNodeType(raw, "custom page block")
	if err != nil {
		return nil, err
	}
	switch typ {
	case "widgets":
		var v CustomPageWidgetGroup
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "table":
		var v CustomPageTableBlock
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "form":
		var v CustomPageFormBlock
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "app":
		var v CustomPageAppBlock
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	default:
		return nil, fmt.Errorf("schema: unknown custom page block type %q", typ)
	}
}

// CustomPageWidgetGroup declares a group of widgets embedded inside a custom page.
type CustomPageWidgetGroup struct {
	ID      string  `json:"id"`
	Title   string  `json:"title,omitempty"`
	Widgets Widgets `json:"widgets"`
}

func (CustomPageWidgetGroup) isCustomPageBlock() {}

// MarshalJSONTo encodes CustomPageWidgetGroup with "type": "widgets".
func (b CustomPageWidgetGroup) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias CustomPageWidgetGroup
	if b.Widgets == nil {
		b.Widgets = Widgets{}
	}
	return marshalTagged(enc, "widgets", alias(b))
}

// UnmarshalJSONFrom decodes CustomPageWidgetGroup and checks that "type" is "widgets".
func (b *CustomPageWidgetGroup) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias CustomPageWidgetGroup
	return unmarshalTagged(dec, "widgets", (*alias)(b))
}

// CustomPageTableBlock declares a resource-backed table block embedded inside a custom page.
type CustomPageTableBlock struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description,omitempty"`
	Resource    string `json:"resource"`
	Table       Table  `json:"table"`
}

func (CustomPageTableBlock) isCustomPageBlock() {}

// MarshalJSONTo encodes CustomPageTableBlock with "type": "table".
func (b CustomPageTableBlock) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias CustomPageTableBlock
	return marshalTagged(enc, "table", alias(b))
}

// UnmarshalJSONFrom decodes CustomPageTableBlock and checks that "type" is "table".
func (b *CustomPageTableBlock) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias CustomPageTableBlock
	return unmarshalTagged(dec, "table", (*alias)(b))
}

// CustomPageFormBlock declares a standalone typed form block embedded inside a custom page.
type CustomPageFormBlock struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description,omitempty"`
	Form        Form   `json:"form"`
	SubmitLabel string `json:"submit_label,omitempty"`
	CanSave     bool   `json:"can_save"`
}

func (CustomPageFormBlock) isCustomPageBlock() {}

// MarshalJSONTo encodes CustomPageFormBlock with "type": "form".
func (b CustomPageFormBlock) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias CustomPageFormBlock
	return marshalTagged(enc, "form", alias(b))
}

// UnmarshalJSONFrom decodes CustomPageFormBlock and checks that "type" is "form".
func (b *CustomPageFormBlock) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias CustomPageFormBlock
	return unmarshalTagged(dec, "form", (*alias)(b))
}

// CustomPageAppBlock declares a React component of the host application embedded inside a custom page (schema/v1 1.21).
type CustomPageAppBlock struct {
	ID        string `json:"id"`
	Component string `json:"component"`
	// Props are built by the server for the current user.
	Props map[string]any `json:"props"`
}

func (CustomPageAppBlock) isCustomPageBlock() {}

// MarshalJSONTo encodes CustomPageAppBlock with "type": "app".
func (b CustomPageAppBlock) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias CustomPageAppBlock
	return marshalTagged(enc, "app", alias(b))
}

// UnmarshalJSONFrom decodes CustomPageAppBlock and checks that "type" is "app".
func (b *CustomPageAppBlock) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias CustomPageAppBlock
	return unmarshalTagged(dec, "app", (*alias)(b))
}
