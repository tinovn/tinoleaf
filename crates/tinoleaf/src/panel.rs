use std::any::Any;
use std::sync::Arc;

use laravel::auth::Authenticatable;
use laravel::model::Model;
use serde_json::Value;

use crate::content_sources::ContentSources;
use crate::custom_page::CustomPage;
use crate::password_reset::{PasswordReset, PasswordResetSetup, ResetUsers};
use crate::profile::Profile;
use crate::resource::BoxFuture;
pub(crate) use crate::resource::ErasedResource;
use crate::resource::{Erased, Resource};
use crate::saved_views::SavedViews;
use crate::schema::{
    Appearance, Brand, ClusterLayout, ContextPickerRef, DemoLogin, Icon, Locale, LoginHero, PanelArea, PanelInfo,
    PanelLink,
};
use crate::sign_in::{ErasedSignInProvider, SignInProvider};
use crate::two_factor::TotpSecretCipher;
use crate::widget::{DashboardPeriod, DashboardWidget};

/// One admin area at `path`, for the app's user type `U`:
///
/// ```ignore
/// Panel::make("admin")
///     .brand("Tiệm bánh Lá")
///     .access(AdminPolicy::view_panel)
///     .navigation_group("Bán hàng")
///     .resource::<OrderResource>()
///     .navigation_group("Hàng hoá")
///     .resource::<ProductResource>()
/// ```
///
/// `access` is required: a panel without it does not boot.
pub struct Panel<U> {
    pub(crate) id: String,
    pub(crate) path: String,
    pub(crate) asset_prefix: String,
    pub(crate) brand: Brand,
    pub(crate) appearance: Option<Appearance>,
    pub(crate) locale: Locale,
    pub(crate) timezone: String,
    pub(crate) access: Option<fn(&U) -> bool>,
    pub(crate) login_guard: Option<fn(&U) -> bool>,
    pub(crate) home: Option<HomeFn<U>>,
    pub(crate) entries: Vec<PanelNavEntry<U>>,
    pub(crate) stray_cluster_section: Option<String>,
    pub(crate) widgets: Vec<DashboardWidget<U>>,
    pub(crate) dashboard_period: Option<DashboardPeriod>,
    pub(crate) demo_logins: Vec<DemoLogin>,
    pub(crate) global_search_placeholder: Option<String>,
    pub(crate) database_notifications: bool,
    pub(crate) notifications_poll_seconds: Option<u32>,
    pub(crate) table_preferences: bool,
    pub(crate) saved_views: Option<SavedViews<U>>,
    pub(crate) area: Option<PanelArea>,
    pub(crate) environment_label: Option<String>,
    pub(crate) compact_topbar: bool,
    pub(crate) hide_staff_badge: bool,
    pub(crate) single_locale: bool,
    pub(crate) flush_tabs: bool,
    pub(crate) empty_entry_text: Option<String>,
    pub(crate) context_picker: Option<ContextPicker>,
    pub(crate) user_roles: Option<fn(&U) -> Option<String>>,
    pub(crate) profile: Option<Profile>,
    pub(crate) find_user: Option<FindUser<U>>,
    pub(crate) password_reset: Option<PasswordResetSetup<U>>,
    pub(crate) sign_in: Option<Arc<dyn ErasedSignInProvider<U>>>,
    pub(crate) login_ip_limit: u32,
    pub(crate) content_sources: ContentSources,
    /// The app's cipher for TOTP secrets, set on every panel by the service provider; `None` uses `APP_KEY`.
    pub(crate) totp_cipher: Option<Arc<dyn TotpSecretCipher>>,
}

/// Working-context picker shown on the left side of the top bar, backed by an application endpoint:
///
/// ```ignore
/// Panel::make("admin")
///     .context_picker(ContextPicker::new("Đơn vị làm việc", "/quan-ly/_don-vi-lam-viec"))
/// ```
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ContextPicker {
    pub(crate) label: String,
    pub(crate) endpoint: String,
}

impl ContextPicker {
    /// Creates a working-context picker with accessible `label` (1 to 40 characters) and same-origin `endpoint`.
    #[must_use]
    pub fn new(label: impl Into<String>, endpoint: impl Into<String>) -> Self {
        Self {
            label: label.into(),
            endpoint: endpoint.into(),
        }
    }
}

/// The page id of a user's home page: see [`Panel::home`].
pub(crate) type HomeFn<U> = Arc<dyn Fn(&U) -> String + Send + Sync>;

/// Loads a user by its auth id, as JSON, for the second step of a sign-in.
pub(crate) type FindUser<U> = fn(Value) -> BoxFuture<'static, laravel::Result<Option<U>>>;

/// One entry in a panel's navigation in declaration order: either a menu heading group (or initial
/// untitled group) or a menu cluster standing in its own untitled sidebar group.
pub(crate) enum PanelNavEntry<U> {
    Group(NavigationGroup<U>),
    Cluster(ClusterSpec<U>),
}

/// One member inside a navigation group or cluster section, in declaration order.
pub(crate) enum NavMember<U> {
    Resource(Arc<dyn ErasedResource<U>>),
    CustomPage(Arc<CustomPage<U>>),
}

impl<U> Clone for NavMember<U> {
    fn clone(&self) -> Self {
        match self {
            Self::Resource(resource) => Self::Resource(resource.clone()),
            Self::CustomPage(page) => Self::CustomPage(page.clone()),
        }
    }
}

/// Items under one menu heading; the first group may have none.
pub(crate) struct NavigationGroup<U> {
    pub(crate) label: Option<String>,
    pub(crate) items: Vec<GroupItem<U>>,
    /// Whether the last item is a `tabs(..)` still taking members.
    tabs_open: bool,
}

/// One item under a menu heading: a page, or one standing for a row of tabs.
pub(crate) enum GroupItem<U> {
    Member(NavMember<U>),
    Tabs(ClusterSpec<U>),
}

impl<U> NavigationGroup<U> {
    fn new(label: Option<String>) -> Self {
        Self {
            label,
            items: Vec::new(),
            tabs_open: false,
        }
    }

    fn members(&self) -> impl Iterator<Item = &NavMember<U>> {
        self.items.iter().flat_map(|item| match item {
            GroupItem::Member(member) => EntryMembers::One(Some(member)),
            GroupItem::Tabs(tabs) => EntryMembers::cluster(tabs),
        })
    }
}

/// Related resources and custom pages behind one sidebar item, with a secondary navigation: a menu cluster in its
/// own untitled group, or a row of tabs inside a group.
pub(crate) struct ClusterSpec<U> {
    pub(crate) slug: String,
    pub(crate) label: String,
    pub(crate) icon: Icon,
    pub(crate) sections: Vec<ClusterSectionSpec<U>>,
    pub(crate) layout: Option<ClusterLayout>,
}

/// One titled or untitled section inside a menu cluster.
pub(crate) struct ClusterSectionSpec<U> {
    pub(crate) label: Option<String>,
    pub(crate) members: Vec<NavMember<U>>,
}

impl<U: Send + Sync + 'static> ClusterSpec<U> {
    /// Adds to the last section, or to a first one without a label.
    fn push(&mut self, member: NavMember<U>) {
        if self.sections.is_empty() {
            self.sections.push(ClusterSectionSpec {
                label: None,
                members: Vec::new(),
            });
        }
        self.sections
            .last_mut()
            .expect("a cluster section exists")
            .members
            .push(member);
    }

    pub(crate) fn members(&self) -> impl Iterator<Item = &NavMember<U>> {
        self.sections.iter().flat_map(|section| section.members.iter())
    }

    pub(crate) fn resources(&self) -> impl Iterator<Item = &Arc<dyn ErasedResource<U>>> {
        self.members().filter_map(|member| match member {
            NavMember::Resource(resource) => Some(resource),
            NavMember::CustomPage(_) => None,
        })
    }

    pub(crate) fn custom_pages(&self) -> impl Iterator<Item = &Arc<CustomPage<U>>> {
        self.members().filter_map(|member| match member {
            NavMember::CustomPage(page) => Some(page),
            NavMember::Resource(_) => None,
        })
    }

    pub(crate) fn has_visible_resource(&self, user: &U) -> bool {
        self.members().any(|member| match member {
            NavMember::Resource(resource) => !resource.hidden_in_navigation() && resource.can_view_any(user),
            NavMember::CustomPage(page) => !page.hidden_in_navigation && page.allows(user),
        })
    }
}

impl<U> Clone for PanelNavEntry<U> {
    fn clone(&self) -> Self {
        match self {
            Self::Group(group) => Self::Group(group.clone()),
            Self::Cluster(cluster) => Self::Cluster(cluster.clone()),
        }
    }
}

impl<U> Clone for NavigationGroup<U> {
    fn clone(&self) -> Self {
        Self {
            label: self.label.clone(),
            items: self.items.clone(),
            tabs_open: self.tabs_open,
        }
    }
}

impl<U> Clone for GroupItem<U> {
    fn clone(&self) -> Self {
        match self {
            Self::Member(member) => Self::Member(member.clone()),
            Self::Tabs(tabs) => Self::Tabs(tabs.clone()),
        }
    }
}

impl<U> Clone for ClusterSpec<U> {
    fn clone(&self) -> Self {
        Self {
            slug: self.slug.clone(),
            label: self.label.clone(),
            icon: self.icon,
            sections: self.sections.clone(),
            layout: self.layout,
        }
    }
}

impl<U> Clone for ClusterSectionSpec<U> {
    fn clone(&self) -> Self {
        Self {
            label: self.label.clone(),
            members: self.members.clone(),
        }
    }
}

enum EntryMembers<'a, U> {
    One(Option<&'a NavMember<U>>),
    Cluster {
        sections: std::slice::Iter<'a, ClusterSectionSpec<U>>,
        current: std::slice::Iter<'a, NavMember<U>>,
    },
}

impl<'a, U> EntryMembers<'a, U> {
    fn cluster(cluster: &'a ClusterSpec<U>) -> Self {
        Self::Cluster {
            sections: cluster.sections.iter(),
            current: [].iter(),
        }
    }
}

impl<'a, U> Iterator for EntryMembers<'a, U> {
    type Item = &'a NavMember<U>;

    fn next(&mut self) -> Option<Self::Item> {
        match self {
            Self::One(member) => member.take(),
            Self::Cluster { sections, current } => loop {
                if let Some(member) = current.next() {
                    return Some(member);
                }
                let next_section = sections.next()?;
                *current = next_section.members.iter();
            },
        }
    }
}

impl<U> Clone for Panel<U> {
    fn clone(&self) -> Self {
        Self {
            id: self.id.clone(),
            path: self.path.clone(),
            asset_prefix: self.asset_prefix.clone(),
            brand: self.brand.clone(),
            appearance: self.appearance.clone(),
            locale: self.locale,
            timezone: self.timezone.clone(),
            access: self.access,
            login_guard: self.login_guard,
            home: self.home.clone(),
            entries: self.entries.clone(),
            stray_cluster_section: self.stray_cluster_section.clone(),
            widgets: self.widgets.clone(),
            dashboard_period: self.dashboard_period.clone(),
            demo_logins: self.demo_logins.clone(),
            global_search_placeholder: self.global_search_placeholder.clone(),
            database_notifications: self.database_notifications,
            notifications_poll_seconds: self.notifications_poll_seconds,
            table_preferences: self.table_preferences,
            saved_views: self.saved_views.clone(),
            area: self.area,
            environment_label: self.environment_label.clone(),
            compact_topbar: self.compact_topbar,
            hide_staff_badge: self.hide_staff_badge,
            single_locale: self.single_locale,
            flush_tabs: self.flush_tabs,
            empty_entry_text: self.empty_entry_text.clone(),
            context_picker: self.context_picker.clone(),
            user_roles: self.user_roles,
            profile: self.profile.clone(),
            find_user: self.find_user,
            password_reset: self.password_reset.clone(),
            sign_in: self.sign_in.clone(),
            login_ip_limit: self.login_ip_limit,
            content_sources: self.content_sources.clone(),
            totp_cipher: self.totp_cipher.clone(),
        }
    }
}

impl<U: Send + Sync + 'static> Panel<U> {
    /// A panel at `/{id}`, in Vietnamese, in the Asia/Ho_Chi_Minh time zone, branded `id`.
    pub fn make(id: &str) -> Self {
        Self {
            id: id.to_owned(),
            path: format!("/{id}"),
            asset_prefix: String::new(),
            brand: Brand {
                name: id.to_owned(),
                logo_url: None,
                color: None,
                chrome_color: None,
                login_scene: false,
                login_hero: None,
                login_footer: None,
            },
            appearance: None,
            locale: Locale::Vi,
            timezone: "Asia/Ho_Chi_Minh".to_owned(),
            access: None,
            login_guard: None,
            home: None,
            entries: Vec::new(),
            stray_cluster_section: None,
            widgets: Vec::new(),
            dashboard_period: None,
            demo_logins: Vec::new(),
            global_search_placeholder: None,
            database_notifications: false,
            notifications_poll_seconds: None,
            table_preferences: false,
            saved_views: None,
            area: None,
            environment_label: None,
            compact_topbar: false,
            hide_staff_badge: false,
            single_locale: false,
            flush_tabs: false,
            empty_entry_text: None,
            context_picker: None,
            user_roles: None,
            profile: None,
            find_user: None,
            password_reset: None,
            sign_in: None,
            login_ip_limit: 20,
            content_sources: ContentSources::new(),
            totp_cipher: None,
        }
    }

    /// URL prefix, such as `/admin`.
    #[must_use]
    pub fn path(mut self, path: &str) -> Self {
        self.path = path.to_owned();
        self
    }

    /// Optional URL path prefix prepended to `/vendor/tinoleaf/` asset URLs in the HTML shell,
    /// such as `/rust` when a reverse proxy strips that prefix before forwarding asset requests.
    /// Empty by default; the app itself still serves the bundle at `/vendor/tinoleaf/`.
    #[must_use]
    pub fn asset_prefix(mut self, prefix: &str) -> Self {
        self.asset_prefix = prefix.to_owned();
        self
    }

    /// Name in the sidebar and the browser tab.
    #[must_use]
    pub fn brand(mut self, name: impl Into<String>) -> Self {
        self.brand.name = name.into();
        self
    }

    /// Logo image served by the app itself (the panel's CSP allows images from the same origin only).
    #[must_use]
    pub fn logo_url(mut self, url: impl Into<String>) -> Self {
        self.brand.logo_url = Some(url.into());
        self
    }

    /// Brand colour as `#rrggbb`, such as `#1a40a0`: buttons, the selected menu item and brand text take it,
    /// at AA contrast on light and dark surfaces. Default Tino green.
    #[must_use]
    pub fn brand_color(mut self, color: impl Into<String>) -> Self {
        self.brand.color = Some(color.into());
        self
    }

    /// Frame background colour (sidebar, top bar, and sign-in hero) as `#rrggbb`, such as `#0f2a6e`:
    /// the renderer derives the frame tokens at AA contrast in light and dark modes, independently of
    /// [`Panel::brand_color`]. Absent keeps the area's default frame.
    #[must_use]
    pub fn chrome_color(mut self, color: impl Into<String>) -> Self {
        self.brand.chrome_color = Some(color.into());
        self
    }

    /// Keeps the 3D leaf scene in the sign-in hero even when [`Panel::logo_url`] is set.
    #[must_use]
    pub fn login_scene(mut self) -> Self {
        self.brand.login_scene = true;
        self
    }

    /// Replaces the sign-in hero artwork (3D leaf scene or hero logo) with a same-origin image and optional copy.
    /// Mutually exclusive with [`Panel::login_scene`].
    #[must_use]
    pub fn login_hero(mut self, hero: LoginHero) -> Self {
        self.brand.login_hero = Some(hero);
        self
    }

    /// The line at the bottom of the sign-in pages (`schema/v1` 1.22), at most 200 characters; `None` shows no line.
    /// Without this call the line says the panel is built with Tinoleaf.
    #[must_use]
    pub fn login_footer(mut self, text: Option<&str>) -> Self {
        self.brand.login_footer = Some(text.unwrap_or_default().to_owned());
        self
    }

    /// Configures the panel's default colour palette, font, corner style, and optional user customization drawer
    /// (`schema/v1` 1.18). Setting `palette` cannot be combined with [`Panel::brand_color`] or [`Panel::chrome_color`].
    #[must_use]
    pub fn appearance(mut self, appearance: Appearance) -> Self {
        self.appearance = Some(appearance);
        self
    }

    /// Language of the interface and of Tinoleaf's own messages. Default Vietnamese.
    #[must_use]
    pub fn locale(mut self, locale: Locale) -> Self {
        self.locale = locale;
        self
    }

    /// Keeps the panel in [`Panel::locale`] only (`schema/v1` 1.22): no language switch on the sign-in page and the top
    /// bar, and a language the browser remembers is ignored. Default: users switch between Vietnamese and English.
    #[must_use]
    pub fn single_locale(mut self) -> Self {
        self.single_locale = true;
        self
    }

    /// IANA time zone the renderer shows dates in.
    #[must_use]
    pub fn timezone(mut self, timezone: impl Into<String>) -> Self {
        self.timezone = timezone.into();
        self
    }

    /// Who may use the panel at all (`view_panel`). Checked on login before the session is kept, and on
    /// every request.
    #[must_use]
    pub fn access(mut self, view_panel: fn(&U) -> bool) -> Self {
        self.access = Some(view_panel);
        self
    }

    /// The app's own login rules the panel's login page must not bypass (locked, banned, two-factor).
    #[must_use]
    pub fn login_guard(mut self, guard: fn(&U) -> bool) -> Self {
        self.login_guard = Some(guard);
        self
    }

    /// The page each user starts on instead of the dashboard, as the slug of a resource or a custom page:
    ///
    /// ```ignore
    /// .home(|user: &User| if user.role == "support" { "inbox" } else { "orders" })
    /// ```
    ///
    /// The menu then has no dashboard item. A user who may not open the page starts on the first item of their
    /// menu. It cannot be combined with [`widget`](Self::widget): nobody would see the dashboard.
    #[must_use]
    pub fn home<F, S>(mut self, home: F) -> Self
    where
        F: Fn(&U) -> S + Send + Sync + 'static,
        S: Into<String>,
    {
        self.home = Some(Arc::new(move |user| home(user).into()));
        self
    }

    /// Checks sign-ins with the app's own `provider` instead of the stored password: see [`SignInProvider`].
    ///
    /// One session serves every panel of the same user type, so give each of them the provider, unless its
    /// users may also sign in with the stored password. It cannot be combined with
    /// [`Profile::two_factor`](crate::Profile::two_factor) on any of them: the provider asks for the code.
    #[must_use]
    pub fn sign_in(mut self, provider: impl SignInProvider<U>) -> Self {
        self.sign_in = Some(Arc::new(provider));
        self
    }

    /// Sign-ins one IP address (an IPv6 /64) may try in 15 minutes over every account, right ones included.
    /// Default 20. Codes of two-step sign-in are counted apart, under the same limit. Raise it when many people
    /// share a few addresses, such as an office behind a VPN; the limits by account stay.
    #[must_use]
    pub fn login_ip_limit(mut self, attempts: u32) -> Self {
        self.login_ip_limit = attempts;
        self
    }

    /// Lets the panel's pages load from more than their own origin, for the app's React components: a WebSocket, a
    /// PDF in a frame, a QR image. Replaces what an earlier call set. See [`ContentSources`].
    #[must_use]
    pub fn content_sources(mut self, sources: ContentSources) -> Self {
        self.content_sources = sources;
        self
    }

    /// Public demo only: an account listed on the login page, the first one filling the form. The
    /// password is sent to every visitor, so never call this on a real panel. At most five.
    #[must_use]
    pub fn demo_login(
        mut self,
        label: impl Into<String>,
        email: impl Into<String>,
        password: impl Into<String>,
    ) -> Self {
        self.demo_logins.push(DemoLogin {
            label: label.into(),
            email: email.into(),
            password: password.into(),
        });
        self
    }

    /// Starts a menu heading; the resources added after it go under it (closing any active menu cluster).
    #[must_use]
    pub fn navigation_group(mut self, label: impl Into<String>) -> Self {
        self.entries
            .push(PanelNavEntry::Group(NavigationGroup::new(Some(label.into()))));
        self
    }

    /// Starts one menu item for several pages, inside the open `navigation_group(..)`: the resources and custom
    /// pages added after it are tabs above the content, in that order, until `end_tabs()` or the next `tabs(..)`,
    /// `navigation_group(..)` or `cluster(..)`.
    ///
    /// ```ignore
    /// .navigation_group("Bán hàng")
    /// .resource::<OrderResource>()
    /// .tabs("khach-hang", "Khách hàng", Icon::Users)
    /// .resource::<CustomerResource>()
    /// .resource::<CompanyResource>()
    /// .end_tabs()
    /// .resource::<QuoteResource>()
    /// ```
    ///
    /// The item opens the first tab the user may see, counts the badges of those tabs together, and is left out
    /// when there is none. Each page keeps its own address; `slug` is the item's (`{path}/khach-hang`). After a
    /// `cluster(..)`, which has no group, the item goes into an untitled group of its own.
    #[must_use]
    pub fn tabs(mut self, slug: impl Into<String>, label: impl Into<String>, icon: Icon) -> Self {
        let tabs = ClusterSpec {
            slug: slug.into(),
            label: label.into(),
            icon,
            sections: Vec::new(),
            layout: Some(ClusterLayout::Tabs),
        };
        let group = self.open_group();
        group.items.push(GroupItem::Tabs(tabs));
        group.tabs_open = true;
        self
    }

    /// Ends the `tabs(..)` before it: what is added next goes into the menu group again. Without open tabs it does
    /// nothing.
    #[must_use]
    pub fn end_tabs(mut self) -> Self {
        if let Some(PanelNavEntry::Group(group)) = self.entries.last_mut() {
            group.tabs_open = false;
        }
        self
    }

    /// The group menu items go into, with a new untitled one when the panel has none yet or is in a cluster.
    fn open_group(&mut self) -> &mut NavigationGroup<U> {
        if !matches!(self.entries.last(), Some(PanelNavEntry::Group(_))) {
            self.entries.push(PanelNavEntry::Group(NavigationGroup::new(None)));
        }
        match self.entries.last_mut() {
            Some(PanelNavEntry::Group(group)) => group,
            _ => unreachable!("the last entry is a group"),
        }
    }

    /// Starts a menu cluster: closes any open `navigation_group`, places one untitled item in the sidebar,
    /// and puts subsequent `.resource::<R>()` calls into this cluster until the next `navigation_group(..)`
    /// or `cluster(..)`.
    #[must_use]
    pub fn cluster(mut self, slug: impl Into<String>, label: impl Into<String>, icon: Icon) -> Self {
        self.entries.push(PanelNavEntry::Cluster(ClusterSpec {
            slug: slug.into(),
            label: label.into(),
            icon,
            sections: Vec::new(),
            layout: None,
        }));
        self
    }

    /// Opens a titled section inside the active menu cluster. Resources added before the first
    /// `cluster_section(..)` go into an untitled section; calling this outside a cluster stops `Panel::check`.
    #[must_use]
    pub fn cluster_section(mut self, label: impl Into<String>) -> Self {
        let label = label.into();
        match self.entries.last_mut() {
            Some(PanelNavEntry::Cluster(cluster)) => {
                cluster.sections.push(ClusterSectionSpec {
                    label: Some(label),
                    members: Vec::new(),
                });
            }
            _ => {
                if self.stray_cluster_section.is_none() {
                    self.stray_cluster_section = Some(label);
                }
            }
        }
        self
    }

    #[must_use]
    pub fn resource<R: Resource<User = U>>(mut self) -> Self {
        self.push_member(NavMember::Resource(Arc::new(Erased::<R>::new())));
        self
    }

    /// Registers a standalone [`CustomPage`] at the root menu, inside the active `navigation_group(..)`,
    /// or inside the active `cluster(..)` / `cluster_section(..)`.
    #[must_use]
    pub fn custom_page(mut self, page: CustomPage<U>) -> Self {
        self.push_member(NavMember::CustomPage(Arc::new(page)));
        self
    }

    fn push_member(&mut self, member: NavMember<U>) {
        if let Some(PanelNavEntry::Cluster(cluster)) = self.entries.last_mut() {
            return cluster.push(member);
        }
        let group = self.open_group();
        match group.items.last_mut() {
            Some(GroupItem::Tabs(tabs)) if group.tabs_open => tabs.push(member),
            _ => group.items.push(GroupItem::Member(member)),
        }
    }

    /// A dashboard widget, in the order shown: [`StatsWidget`](crate::StatsWidget) or
    /// [`TableWidget`](crate::TableWidget).
    #[must_use]
    pub fn widget(mut self, widget: impl Into<DashboardWidget<U>>) -> Self {
        self.widgets.push(widget.into());
        self
    }

    /// Configures a page-level period picker on the dashboard header (`schema/v1` 1.14).
    #[must_use]
    pub fn dashboard_period(mut self, period: DashboardPeriod) -> Self {
        self.dashboard_period = Some(period);
        self
    }

    /// Custom placeholder text shown inside the topbar global search input (`⌘K`).
    #[must_use]
    pub fn global_search_placeholder(mut self, placeholder: impl Into<String>) -> Self {
        self.global_search_placeholder = Some(placeholder.into());
        self
    }

    /// A bell in the top bar with each user's inbox of this panel, kept in the table that
    /// [`notifications::create_table`](crate::notifications::create_table) makes. Send to it with
    /// [`PanelNotification`](crate::notifications::PanelNotification).
    #[must_use]
    pub fn database_notifications(mut self) -> Self {
        self.database_notifications = true;
        self
    }

    /// Seconds between two refreshes of the bell while the page is visible, 30 to 300. Without it the
    /// bell refreshes when the user opens it or changes page.
    #[must_use]
    pub fn notifications_poll_seconds(mut self, seconds: u32) -> Self {
        self.notifications_poll_seconds = Some(seconds);
        self
    }

    /// Persists each user's table column visibility, order, and row density in the table that
    /// [`table_preferences::create_table`](crate::table_preferences::create_table) makes (`schema/v1` 1.15).
    #[must_use]
    pub fn table_preferences(mut self) -> Self {
        self.table_preferences = true;
        self
    }

    /// Enables personal and team-shared table shortcuts stored in the table that
    /// [`saved_views::create_table`](crate::saved_views::create_table) makes (`schema/v1` 1.16).
    ///
    /// Team sharing is denied by default (`false`) unless [`SavedViews::can_share`] is configured.
    #[must_use]
    pub fn saved_views(mut self, config: SavedViews<U>) -> Self {
        self.saved_views = Some(config);
        self
    }

    pub(crate) fn has_saved_views(&self) -> bool {
        self.saved_views.is_some()
    }

    pub(crate) fn can_share_views(&self, user: &U) -> bool {
        self.saved_views.as_ref().is_some_and(|sv| sv.allows_share(user))
    }

    /// Draws the staff area: a staff badge on the top bar and the sign-in page, for panels the shop's own
    /// staff use rather than its customers.
    #[must_use]
    pub fn staff_area(mut self) -> Self {
        self.area = Some(PanelArea::Staff);
        self
    }

    /// Leaves the staff badge of [`Panel::staff_area`] out of the top bar and the sign-in page (`schema/v1` 1.22): the
    /// panel keeps the dark frame.
    #[must_use]
    pub fn hide_staff_badge(mut self) -> Self {
        self.hide_staff_badge = true;
        self
    }

    /// A chip on the top bar naming the environment, such as "Sản xuất" or "Thử nghiệm", 1 to 40 characters.
    #[must_use]
    pub fn environment_label(mut self, label: impl Into<String>) -> Self {
        self.environment_label = Some(label.into());
        self
    }

    /// Moves the language switch, theme toggle, and [`Panel::environment_label`] into the account menu at all widths.
    #[must_use]
    pub fn compact_topbar(mut self) -> Self {
        self.compact_topbar = true;
        self
    }

    /// Draws every group of [`Panel::tabs`] as the same bar along the edges of the frame, above lists and custom pages alike
    /// (`schema/v1` 1.24). The bar keeps its place while the page below scrolls and while the next one loads. Without it
    /// only pages that fill the frame (`.full()`) have the bar, and the others a card of tabs. It changes the look only: the
    /// pages of one record have no tabs of their group either way.
    #[must_use]
    pub fn flush_tabs(mut self) -> Self {
        self.flush_tabs = true;
        self
    }

    /// What entries without a value show on record pages, 1 to 40 characters, such as "Chưa có" (`schema/v1` 1.23).
    /// `TextEntry::placeholder` wins for its entry. Default: a dash.
    #[must_use]
    pub fn empty_entry_text(mut self, text: impl Into<String>) -> Self {
        self.empty_entry_text = Some(text.into());
        self
    }

    /// Connects a working-context picker on the left side of the top bar to an application-owned endpoint.
    #[must_use]
    pub fn context_picker(mut self, picker: ContextPicker) -> Self {
        self.context_picker = Some(picker);
        self
    }

    /// The user's roles as one line for the account menu, such as "Chủ cửa hàng" (`Me.roles`); `None` shows none.
    #[must_use]
    pub fn user_roles(mut self, roles: fn(&U) -> Option<String>) -> Self {
        self.user_roles = Some(roles);
        self
    }

    /// Configured placeholder text for the topbar global search input, if set.
    pub(crate) fn global_search_placeholder_text(&self) -> Option<&str> {
        self.global_search_placeholder.as_deref()
    }

    pub(crate) fn info(&self) -> PanelInfo {
        PanelInfo {
            id: self.id.clone(),
            path: self.path.clone(),
            brand: self.brand.clone(),
            appearance: self.appearance.as_ref().filter(|a| !a.is_empty()).cloned(),
            locale: self.locale,
            timezone: self.timezone.clone(),
            area: self.area,
            environment_label: self.environment_label.clone(),
            has_profile: self.profile.is_some(),
            compact_topbar: self.compact_topbar,
            hide_staff_badge: self.hide_staff_badge,
            single_locale: self.single_locale,
            flush_tabs: self.flush_tabs,
            empty_entry_text: self.empty_entry_text.clone(),
            context_picker: self.context_picker.as_ref().map(|picker| ContextPickerRef {
                label: picker.label.clone(),
                endpoint: picker.endpoint.clone(),
            }),
        }
    }

    /// `view_panel`: false without `access(..)`, so a panel never opens by default.
    pub(crate) fn allows(&self, user: &U) -> bool {
        self.access.is_some_and(|view_panel| view_panel(user))
    }

    pub(crate) fn passes_login_guard(&self, user: &U) -> bool {
        self.login_guard.is_none_or(|guard| guard(user))
    }

    pub(crate) fn find_resource(&self, slug: &str) -> Option<&Arc<dyn ErasedResource<U>>> {
        self.resources().find(|resource| resource.slug() == slug)
    }

    pub(crate) fn nav_members(&self) -> impl Iterator<Item = &NavMember<U>> {
        self.entries.iter().flat_map(|entry| {
            let (group, cluster) = match entry {
                PanelNavEntry::Group(group) => (Some(group), None),
                PanelNavEntry::Cluster(cluster) => (None, Some(cluster)),
            };
            group
                .into_iter()
                .flat_map(NavigationGroup::members)
                .chain(cluster.into_iter().flat_map(EntryMembers::cluster))
        })
    }

    pub(crate) fn resources(&self) -> impl Iterator<Item = &Arc<dyn ErasedResource<U>>> {
        self.nav_members().filter_map(|member| match member {
            NavMember::Resource(resource) => Some(resource),
            NavMember::CustomPage(_) => None,
        })
    }

    pub(crate) fn custom_pages(&self) -> impl Iterator<Item = &Arc<CustomPage<U>>> {
        self.nav_members().filter_map(|member| match member {
            NavMember::CustomPage(page) => Some(page),
            NavMember::Resource(_) => None,
        })
    }

    pub(crate) fn find_custom_page(&self, slug: &str) -> Option<&Arc<CustomPage<U>>> {
        self.custom_pages().find(|page| page.slug == slug)
    }

    pub(crate) fn cluster_for_custom_page(&self, page_slug: &str) -> Option<&ClusterSpec<U>> {
        self.clusters()
            .find(|cluster| cluster.custom_pages().any(|page| page.slug == page_slug))
    }

    /// Menu clusters and rows of tabs, in declaration order.
    pub(crate) fn clusters(&self) -> impl Iterator<Item = &ClusterSpec<U>> {
        self.entries.iter().flat_map(|entry| {
            let (items, cluster) = match entry {
                PanelNavEntry::Group(group) => (group.items.as_slice(), None),
                PanelNavEntry::Cluster(cluster) => (&[][..], Some(cluster)),
            };
            let tabs = items.iter().filter_map(|item| match item {
                GroupItem::Tabs(tabs) => Some(tabs),
                GroupItem::Member(_) => None,
            });
            cluster.into_iter().chain(tabs)
        })
    }

    pub(crate) fn find_cluster(&self, slug: &str) -> Option<&ClusterSpec<U>> {
        self.clusters().find(|cluster| cluster.slug == slug)
    }

    pub(crate) fn cluster_for_resource(&self, resource_slug: &str) -> Option<&ClusterSpec<U>> {
        self.clusters()
            .find(|cluster| cluster.resources().any(|resource| resource.slug() == resource_slug))
    }

    /// Finds a detail `ChartWidget` declared inside any resource's `list_kpis`, returning the erased
    /// widget and whether `user` satisfies the owning resource's `can_view_any(user)`.
    pub(crate) fn find_list_kpi_chart(&self, id: &str, user: &U) -> Option<(DashboardWidget<U>, bool)> {
        self.resources().find_map(|resource| {
            resource
                .find_list_kpi_chart(id)
                .map(|widget| (widget, resource.can_view_any(user)))
        })
    }
}

impl<U> Panel<U>
where
    U: Model + Authenticatable<Id = <U as Model>::Key>,
{
    /// A profile page at `{path}/profile`, linked from the account menu: see [`Profile`]. The user type is a
    /// model whose key is its auth id, as for the framework's `model::Users`.
    #[must_use]
    pub fn profile(mut self, profile: Profile) -> Self {
        self.profile = Some(profile);
        self.find_user = Some(find_user::<U>);
        self
    }
}

impl<U> Panel<U>
where
    U: Model + Authenticatable<Id = <U as Model>::Key> + laravel::auth::__private::DerivedAuthenticatable,
{
    /// "Forgot password?" on the login page: a one-time link by email that sets a new password, then the user
    /// signs in again (two-step sign-in still applies). Off by default; see [`PasswordReset`]. The user type
    /// derives `Authenticatable` on a model, as for the framework's `model::Users`: users are found by their
    /// username column (`email`).
    #[must_use]
    pub fn password_reset(mut self, config: PasswordReset<U>) -> Self {
        self.password_reset = Some(PasswordResetSetup {
            config,
            users: ResetUsers::new(),
        });
        self
    }
}

/// The query `model::Users::find` runs. Who may sign in is then checked again (`access`, `login_guard`), and
/// later requests load the user through the app's own provider.
fn find_user<U: Model + Authenticatable<Id = <U as Model>::Key>>(
    id: Value,
) -> BoxFuture<'static, laravel::Result<Option<U>>> {
    Box::pin(async move {
        let key: <U as Model>::Key = serde_json::from_value(id)?;
        laravel::model::__query::<U>().find(key).await
    })
}

/// Every panel of the app, so that a page links to the other panels its user may open.
pub(crate) struct Panels(Vec<Arc<dyn Any + Send + Sync>>);

impl Panels {
    pub(crate) fn new(panels: Vec<Arc<dyn Any + Send + Sync>>) -> Self {
        Self(panels)
    }

    /// The user lookup of a panel of user type `U` that offers two-step sign-in, if one does. One session
    /// serves every panel of the app, so then each of them asks a user who turned it on for a code at sign-in.
    pub(crate) fn two_factor<U: Send + Sync + 'static>(&self) -> Option<FindUser<U>> {
        self.0
            .iter()
            .filter_map(|panel| panel.downcast_ref::<Panel<U>>())
            .filter(|panel| {
                panel
                    .profile
                    .as_ref()
                    .is_some_and(|profile| profile.two_factor_issuer.is_some())
            })
            .find_map(|panel| panel.find_user)
    }

    /// Whether the panel `id` is the first panel of user type `U` that offers "Forgot password?": that one adds
    /// the user lookup to the container, once for all of them.
    pub(crate) fn first_password_reset<U: Send + Sync + 'static>(&self, id: &str) -> bool {
        self.0
            .iter()
            .filter_map(|panel| panel.downcast_ref::<Panel<U>>())
            .find(|panel| panel.password_reset.is_some())
            .is_some_and(|panel| panel.id == id)
    }

    /// The panels of user type `U` that `user` may open, `current` marked, when there are at least two;
    /// none otherwise. A panel the user may not open is left out, so its existence is not shown. Panels of
    /// another user type sign in through their own guard and are not listed.
    pub(crate) fn links<U: Send + Sync + 'static>(&self, current: &Panel<U>, user: &U) -> Vec<PanelLink> {
        let links: Vec<PanelLink> = self
            .0
            .iter()
            .filter_map(|panel| panel.downcast_ref::<Panel<U>>())
            .filter(|panel| panel.allows(user) && panel.passes_login_guard(user))
            .map(|panel| PanelLink {
                id: panel.id.clone(),
                name: panel.brand.name.clone(),
                path: panel.path.clone(),
                current: panel.id == current.id,
            })
            .collect();
        if links.len() < 2 { Vec::new() } else { links }
    }
}
