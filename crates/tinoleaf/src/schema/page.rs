use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::action::CustomAction;
use super::common::{Color, Icon, Locale, is_false};
use super::form::Form;
use super::infolist::Infolist;
use super::notification::NotificationsConfig;
use super::profile::{PanelArea, ProfileCapabilities};
use super::relation::{AppSection, RelationManager};
use super::search::GlobalSearchConfig;
use super::table::Table;
use super::widget::{DashboardPeriodSpec, ListKpisSpec, Widget};

/// Custom same-origin hero artwork and optional copy for the sign-in page, replacing the 3D leaf scene and hero logo.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct LoginHero {
    pub image_url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
}

impl LoginHero {
    /// Custom sign-in hero artwork served from the same origin, such as `"/anh/dang-nhap.svg"`.
    #[must_use]
    pub fn new(image_url: impl Into<String>) -> Self {
        Self {
            image_url: image_url.into(),
            label: None,
            title: None,
            text: None,
        }
    }

    /// Accessible label for the hero aside, 1 to 40 characters; omitted uses the default label.
    #[must_use]
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.label = Some(label.into());
        self
    }

    /// Heading shown over the hero image, at most 120 characters; omitted uses the default title, and an
    /// empty text shows none (`schema/v1` 1.22).
    #[must_use]
    pub fn title(mut self, title: impl Into<String>) -> Self {
        self.title = Some(title.into());
        self
    }

    /// Supporting paragraph below the hero heading, at most 240 characters; omitted uses the default text,
    /// and an empty text shows none (`schema/v1` 1.22).
    #[must_use]
    pub fn text(mut self, text: impl Into<String>) -> Self {
        self.text = Some(text.into());
        self
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Brand {
    pub name: String,
    /// Same-origin URL of the logo image.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub logo_url: Option<String>,
    /// Brand colour as `#rrggbb`; the renderer derives the panel's brand tokens from it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    /// Frame background colour (sidebar and top bar) as `#rrggbb`; absent keeps the area's default frame.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub chrome_color: Option<String>,
    /// Keep the 3D leaf scene in the sign-in hero even when `logo_url` is set.
    #[serde(default, skip_serializing_if = "is_false")]
    pub login_scene: bool,
    /// Custom same-origin sign-in hero image and optional copy.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub login_hero: Option<LoginHero>,
    /// Line at the bottom of the sign-in pages (`schema/v1` 1.22): `None` is the default line, an empty text none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub login_footer: Option<String>,
}

/// Top-bar working-context picker configuration pointing at an application-owned endpoint.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ContextPickerRef {
    pub label: String,
    pub endpoint: String,
}

/// Named UI colour palette key (`schema/v1` 1.18). The server sends only the key; the renderer owns the palette table.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Palette {
    Leaf,
    Ocean,
    Indigo,
    Violet,
    Lotus,
    Amber,
    Teal,
    Slate,
}

/// UI sans-serif font key (`schema/v1` 1.18). Absent or [`PanelFont::Inter`] uses the default Inter font.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PanelFont {
    Inter,
    Nunito,
    Plex,
    Source,
    System,
}

/// Corner radius style (`schema/v1` 1.18): [`Corners::Round`] (default) or [`Corners::Soft`] (`data-corner="soft"`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Corners {
    Round,
    Soft,
}

/// Per-panel appearance defaults and optional user self-customization toggle (`schema/v1` 1.18).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Appearance {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub palette: Option<Palette>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub font: Option<PanelFont>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub corners: Option<Corners>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub user_choice: bool,
}

impl Appearance {
    /// Starts an empty appearance declaration; all fields are optional.
    #[must_use]
    pub fn make() -> Self {
        Self::default()
    }

    /// Sets the panel's default colour palette. Cannot be combined with `brand_color` or `chrome_color`.
    #[must_use]
    pub fn palette(mut self, palette: Palette) -> Self {
        self.palette = Some(palette);
        self
    }

    /// Sets the panel's default UI font.
    #[must_use]
    pub fn font(mut self, font: PanelFont) -> Self {
        self.font = Some(font);
        self
    }

    /// Sets the panel's default corner radius style.
    #[must_use]
    pub fn corners(mut self, corners: Corners) -> Self {
        self.corners = Some(corners);
        self
    }

    /// Enables the "Giao diện" / "Appearance" drawer in the account menu so signed-in users can customize their view.
    #[must_use]
    pub fn user_choice(mut self) -> Self {
        self.user_choice = true;
        self
    }

    /// True when no option has been configured.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.palette.is_none() && self.font.is_none() && self.corners.is_none() && !self.user_choice
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PanelInfo {
    pub id: String,
    /// URL prefix of the panel, such as `/admin`.
    pub path: String,
    pub brand: Brand,
    /// Panel appearance defaults and user customization toggle (`schema/v1` 1.18).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub appearance: Option<Appearance>,
    pub locale: Locale,
    /// IANA time zone used to show dates.
    pub timezone: String,
    /// `Staff` draws the staff area frame.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub area: Option<PanelArea>,
    /// Environment chip on the top bar of a staff area, such as "Sản xuất".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub environment_label: Option<String>,
    /// The panel has a profile page (`{path}/profile`).
    #[serde(default, skip_serializing_if = "is_false")]
    pub has_profile: bool,
    /// Move the language switch, theme toggle, and environment label into the account menu at all widths.
    #[serde(default, skip_serializing_if = "is_false")]
    pub compact_topbar: bool,
    /// Leave the staff badge out of the top bar and the sign-in page of a staff area (`schema/v1` 1.22); omitted when
    /// false.
    #[serde(default, skip_serializing_if = "is_false")]
    pub hide_staff_badge: bool,
    /// The panel is in `locale` only, without a language switch (`schema/v1` 1.22); omitted when false.
    #[serde(default, skip_serializing_if = "is_false")]
    pub single_locale: bool,
    /// Every group of page tabs is a bar along the edges of the frame on each page that shows them (`schema/v1` 1.24);
    /// omitted when false.
    #[serde(default, skip_serializing_if = "is_false")]
    pub flush_tabs: bool,
    /// Text of entries without a value on record pages (`schema/v1` 1.23); `None` draws a dash.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub empty_entry_text: Option<String>,
    /// Working-context picker shown in the top bar's left slot.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub context_picker: Option<ContextPickerRef>,
}

/// JSON in the `data-boot` attribute of the HTML shell: enough to draw the login page without a request.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Boot {
    pub schema: u32,
    pub panel: PanelInfo,
    /// Public demo only: accounts shown on the login page, the first one filling the form.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub demo_logins: Vec<DemoLogin>,
    /// The panel offers "Forgot password?" (`Panel::password_reset`); left out when it does not.
    #[serde(default, skip_serializing_if = "is_false")]
    pub password_reset: bool,
    /// The app checks sign-ins itself (`Panel::sign_in`), so the login page hides "Remember me"; left out
    /// when it does not.
    #[serde(default, skip_serializing_if = "is_false")]
    pub external_sign_in: bool,
}

/// One demo account on the login page of a public demo.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct DemoLogin {
    /// Who the account is, such as "Quản trị Shop".
    pub label: String,
    pub email: String,
    pub password: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct NavItem {
    pub label: String,
    /// Page id, as in `GET {path}/_schema?page=`.
    pub page: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<Icon>,
    /// Count next to the item, computed on each `_schema` request.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub badge: Option<u64>,
    /// Color of the count, only with a badge above 0 (`schema/v1` 1.21).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub badge_color: Option<Color>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct NavGroup {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    pub items: Vec<NavItem>,
}

/// One titled or untitled section inside a menu cluster's secondary navigation.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ClusterSection {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    pub items: Vec<NavItem>,
}

/// Secondary navigation of a menu cluster, present on cluster resource pages and the cluster root page.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ClusterNav {
    pub slug: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon: Option<Icon>,
    pub sections: Vec<ClusterSection>,
    /// `None` = a side column.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub layout: Option<ClusterLayout>,
}

/// How a cluster's secondary navigation is drawn, when not as a side column (`schema/v1` 1.21).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ClusterLayout {
    /// One row of tabs above the content: `sections` is one section without a label.
    Tabs,
}

/// What the current user may do on a page: hidden in the interface and refused by the server.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Can {
    pub create: bool,
    pub update: bool,
    pub delete: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ResourceMeta {
    pub slug: String,
    /// Plural label, such as `Sản phẩm`.
    pub label: String,
    /// Such as `sản phẩm`.
    pub singular_label: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PageKind {
    Dashboard,
    List,
    Create,
    Edit,
    View,
    Profile,
    Cluster,
    Custom,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PageMeta {
    pub kind: PageKind,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resource: Option<ResourceMeta>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub record_key: Option<String>,
    pub can: Can,
    /// True when viewing or editing a soft-deleted record.
    #[serde(default, skip_serializing_if = "is_false")]
    pub trashed: bool,
    /// `None` = the usual page frame.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub layout: Option<PageLayout>,
}

/// The frame of a page, when not the usual one (`schema/v1` 1.21).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PageLayout {
    /// No page header and no padding: the blocks fill the height left under the top bar.
    Full,
}

/// One panel the current user may switch to in a multi-panel application.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PanelLink {
    pub id: String,
    pub name: String,
    pub path: String,
    #[serde(default, skip_serializing_if = "is_false")]
    pub current: bool,
}

/// One widget group block inside a custom page (`$defs/CustomPageWidgetGroup`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct CustomPageWidgetGroup {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub widgets: Vec<Widget>,
}

/// One resource-backed table block inside a custom page (`$defs/CustomPageTableBlock`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct CustomPageTableBlock {
    pub id: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub resource: String,
    pub table: Table,
}

/// One standalone typed form block inside a custom page (`$defs/CustomPageFormBlock`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct CustomPageFormBlock {
    pub id: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub form: Form,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub submit_label: Option<String>,
    pub can_save: bool,
}

/// A React component of the host application inside a custom page (`$defs/CustomPageAppBlock`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct CustomPageAppBlock {
    pub id: String,
    /// Name the application registers the component under.
    pub component: String,
    /// Built by the server for the current user.
    pub props: Map<String, Value>,
}

/// One block inside `Page.blocks` on a `kind = "custom"` page (`$defs/CustomPageBlock`).
#[allow(clippy::large_enum_variant)]
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum CustomPageBlock {
    Widgets(CustomPageWidgetGroup),
    Table(CustomPageTableBlock),
    Form(CustomPageFormBlock),
    App(CustomPageAppBlock),
}

/// Response of `GET {path}/_schema?page=<page id>`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Page {
    pub schema: u32,
    pub panel: PanelInfo,
    /// Menu, only with the items the user may open.
    pub navigation: Vec<NavGroup>,
    pub page: PageMeta,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub table: Option<Table>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub form: Option<Form>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub infolist: Option<Infolist>,
    /// Custom actions on a view, edit, or custom page header that the user may run.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub actions: Vec<CustomAction>,
    /// Only the widgets the user may see.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub widgets: Vec<Widget>,
    /// Relation managers on an edit or view page that the user may view.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub relations: Vec<RelationManager>,
    /// React components of the application among the relations of a view page (`schema/v1` 1.23).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub app_sections: Vec<AppSection>,
    /// The server answers `_relation-counts/{resource}/{key}` for this page (`schema/v1` 1.23); omitted when false.
    #[serde(
        default,
        deserialize_with = "super::common::deserialize_const_true",
        skip_serializing_if = "super::common::is_false"
    )]
    pub relation_counts: bool,
    /// Global search bar configuration when the user can search at least one resource.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub global_search: Option<GlobalSearchConfig>,
    /// Panels the current user may access; emitted only when 2 or more panels are accessible.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub panels: Vec<PanelLink>,
    /// Notification center configuration when the panel enables database notifications.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub notifications: Option<NotificationsConfig>,
    /// What the profile page offers, on the profile page only.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub profile: Option<ProfileCapabilities>,
    /// Secondary navigation of a menu cluster, on cluster resource pages and the cluster root page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cluster: Option<ClusterNav>,
    /// Subtitle shown below the page heading on custom pages.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// Ordered blocks of a custom page (`kind = "custom"`), filtered by the user's permissions.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub blocks: Vec<CustomPageBlock>,
    /// Page-level period picker specification, on the dashboard page when configured on the panel.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub period: Option<DashboardPeriodSpec>,
    /// Fixed business KPI strip and optional collapsed detail charts on a resource list page (`schema/v1` 1.20).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub list_kpis: Option<ListKpisSpec>,
    /// Page id the renderer opens instead, on the root page of a panel with `Panel::home` (`schema/v1` 1.21).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub redirect: Option<String>,
}
