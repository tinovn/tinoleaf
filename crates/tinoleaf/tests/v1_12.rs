//! Integration, security, and boot-check tests for schema v1.12 / Tinoleaf 0.2.7 menu clusters:
//! 1. `Panel::cluster` and `Panel::cluster_section` ordering, untitled `NavGroup` placement,
//!    and badge aggregation (including error isolation and hidden/denied resource skipping).
//! 2. `Page.cluster` on list, create, edit, and view pages of cluster resources (absent outside
//!    clusters), `can_view_any` filtering, empty-section pruning, and `HIDDEN_IN_NAVIGATION` inside
//!    a cluster.
//! 3. `GET {path}/_schema?page=<cluster>` root page (`kind = "cluster"`), `404` when empty,
//!    panel access gates (`401`/`403`), and HTML shell `GET {path}/<cluster>` returning `200`.
//! 4. Every `Panel::check` boot rule for menu clusters.

mod common;

use std::sync::atomic::{AtomicUsize, Ordering};

use laravel::db::Builder;
use laravel::model::{create, model, update};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::json;
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

use common::{
    CategoryResource, ProductResource, TestRenderer, User, assert_schema, can_use_panel, category, configure_with,
    product, user,
};

#[model(table = "categories")]
pub struct LeadItem {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model(table = "v19_parents")]
pub struct StaffOnlyItem {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model(table = "combos")]
pub struct HiddenClusterItem {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model(table = "albums")]
pub struct BrokenBadgeItem {
    pub id: u64,
    pub title: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model(table = "bundles")]
pub struct ZeroBadgeItem {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model(table = "cakes")]
pub struct TrailingItem {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input(fills = LeadItem)]
#[validate(authenticated)]
pub struct LeadInput {
    #[validate(required)]
    pub name: String,
}

#[laravel::input(fills = StaffOnlyItem)]
#[validate(authenticated)]
pub struct StaffOnlyInput {
    #[validate(required)]
    pub name: String,
}

#[laravel::input(fills = HiddenClusterItem)]
#[validate(authenticated)]
pub struct HiddenClusterInput {
    #[validate(required)]
    pub name: String,
}

#[laravel::input(fills = BrokenBadgeItem)]
#[validate(authenticated)]
pub struct BrokenBadgeInput {
    #[validate(required)]
    pub title: String,
}

#[laravel::input(fills = ZeroBadgeItem)]
#[validate(authenticated)]
pub struct ZeroBadgeInput {
    #[validate(required)]
    pub name: String,
}

#[laravel::input(fills = TrailingItem)]
#[validate(authenticated)]
pub struct TrailingInput {
    #[validate(required)]
    pub name: String,
}

static HIDDEN_BADGE_CALLS: AtomicUsize = AtomicUsize::new(0);
static DENIED_BADGE_CALLS: AtomicUsize = AtomicUsize::new(0);

/// Cluster resource visible to `admin` and `staff` (not `viewer`), with infolist and badge `3`.
struct LeadClusterResource;

impl Resource for LeadClusterResource {
    type Model = LeadItem;
    type User = User;
    type CreateInput = LeadInput;
    type UpdateInput = LeadInput;

    const SLUG: &'static str = "lead-items";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "mục đầu"
    }
    fn plural_label() -> &'static str {
        "Mục đầu"
    }
    fn table(table: Table<LeadItem>) -> Table<LeadItem> {
        table
            .column(TextColumn::make(LeadItem::name).label("Tên"))
            .action(ViewAction)
            .action(EditAction)
    }
    fn form(form: Form<LeadItem>) -> Form<LeadItem> {
        form.field(TextInput::make(LeadItem::name).label("Tên").required())
    }
    fn infolist(infolist: Infolist<LeadItem>) -> Infolist<LeadItem> {
        infolist.entry(TextEntry::make(LeadItem::name).label("Tên"))
    }
    fn query(_user: &User) -> Builder<LeadItem> {
        LeadItem::query()
    }
    fn can_view_any(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_view(user: &User, _record: &LeadItem) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_update(user: &User, _record: &LeadItem) -> bool {
        user.role == "admin"
    }
    fn can_delete(user: &User, _record: &LeadItem) -> bool {
        user.role == "admin"
    }
    async fn create(input: LeadInput) -> laravel::Result<LeadItem> {
        create!(LeadItem { ..input }).await
    }
    async fn update(mut record: LeadItem, input: LeadInput) -> laravel::Result<LeadItem> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: LeadItem) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
    async fn navigation_badge(_user: &User) -> laravel::Result<Option<u64>> {
        Ok(Some(3))
    }
}

/// Admin-only cluster resource with badge `5`; `staff` and `viewer` cannot view it.
struct AdminOnlyClusterResource;

impl Resource for AdminOnlyClusterResource {
    type Model = StaffOnlyItem;
    type User = User;
    type CreateInput = StaffOnlyInput;
    type UpdateInput = StaffOnlyInput;

    const SLUG: &'static str = "admin-only";
    const ICON: Icon = Icon::Users;

    fn label() -> &'static str {
        "mục quản trị"
    }
    fn plural_label() -> &'static str {
        "Mục quản trị"
    }
    fn table(table: Table<StaffOnlyItem>) -> Table<StaffOnlyItem> {
        table.column(TextColumn::make(StaffOnlyItem::name).label("Tên"))
    }
    fn form(form: Form<StaffOnlyItem>) -> Form<StaffOnlyItem> {
        form.field(TextInput::make(StaffOnlyItem::name).label("Tên").required())
    }
    fn query(_user: &User) -> Builder<StaffOnlyItem> {
        StaffOnlyItem::query()
    }
    fn can_view_any(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_view(user: &User, _record: &StaffOnlyItem) -> bool {
        user.role == "admin"
    }
    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_update(user: &User, _record: &StaffOnlyItem) -> bool {
        user.role == "admin"
    }
    fn can_delete(user: &User, _record: &StaffOnlyItem) -> bool {
        user.role == "admin"
    }
    async fn create(input: StaffOnlyInput) -> laravel::Result<StaffOnlyItem> {
        create!(StaffOnlyItem { ..input }).await
    }
    async fn update(mut record: StaffOnlyItem, input: StaffOnlyInput) -> laravel::Result<StaffOnlyItem> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: StaffOnlyItem) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
    async fn navigation_badge(user: &User) -> laravel::Result<Option<u64>> {
        if user.role != "admin" {
            DENIED_BADGE_CALLS.fetch_add(1, Ordering::SeqCst);
        }
        Ok(Some(5))
    }
}

/// Hidden-in-navigation resource placed inside a cluster: its pages still carry `Page.cluster` when
/// siblings are visible, it is omitted from `cluster.sections`, and its badge is never queried.
struct HiddenClusterResource;

impl Resource for HiddenClusterResource {
    type Model = HiddenClusterItem;
    type User = User;
    type CreateInput = HiddenClusterInput;
    type UpdateInput = HiddenClusterInput;

    const SLUG: &'static str = "hidden-cluster";
    const ICON: Icon = Icon::Inbox;
    const HIDDEN_IN_NAVIGATION: bool = true;

    fn label() -> &'static str {
        "mục ẩn"
    }
    fn plural_label() -> &'static str {
        "Mục ẩn"
    }
    fn table(table: Table<HiddenClusterItem>) -> Table<HiddenClusterItem> {
        table
            .column(TextColumn::make(HiddenClusterItem::name).label("Tên"))
            .action(ViewAction)
            .action(EditAction)
    }
    fn form(form: Form<HiddenClusterItem>) -> Form<HiddenClusterItem> {
        form.field(TextInput::make(HiddenClusterItem::name).label("Tên").required())
    }
    fn infolist(infolist: Infolist<HiddenClusterItem>) -> Infolist<HiddenClusterItem> {
        infolist.entry(TextEntry::make(HiddenClusterItem::name).label("Tên"))
    }
    fn query(_user: &User) -> Builder<HiddenClusterItem> {
        HiddenClusterItem::query()
    }
    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }
    fn can_view(user: &User, _record: &HiddenClusterItem) -> bool {
        can_use_panel(user)
    }
    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_update(user: &User, _record: &HiddenClusterItem) -> bool {
        user.role == "admin"
    }
    fn can_delete(user: &User, _record: &HiddenClusterItem) -> bool {
        user.role == "admin"
    }
    async fn create(input: HiddenClusterInput) -> laravel::Result<HiddenClusterItem> {
        create!(HiddenClusterItem { ..input }).await
    }
    async fn update(mut record: HiddenClusterItem, input: HiddenClusterInput) -> laravel::Result<HiddenClusterItem> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: HiddenClusterItem) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
    async fn navigation_badge(_user: &User) -> laravel::Result<Option<u64>> {
        HIDDEN_BADGE_CALLS.fetch_add(1, Ordering::SeqCst);
        Ok(Some(99))
    }
}

/// Cluster resource whose `navigation_badge` fails: the error must be isolated and treated as absent.
struct BrokenBadgeResource;

impl Resource for BrokenBadgeResource {
    type Model = BrokenBadgeItem;
    type User = User;
    type CreateInput = BrokenBadgeInput;
    type UpdateInput = BrokenBadgeInput;

    const SLUG: &'static str = "broken-badge";
    const ICON: Icon = Icon::Bell;

    fn label() -> &'static str {
        "mục lỗi badge"
    }
    fn plural_label() -> &'static str {
        "Mục lỗi badge"
    }
    fn table(table: Table<BrokenBadgeItem>) -> Table<BrokenBadgeItem> {
        table.column(TextColumn::make(BrokenBadgeItem::title).label("Tiêu đề"))
    }
    fn form(form: Form<BrokenBadgeItem>) -> Form<BrokenBadgeItem> {
        form.field(TextInput::make(BrokenBadgeItem::title).label("Tiêu đề").required())
    }
    fn query(_user: &User) -> Builder<BrokenBadgeItem> {
        BrokenBadgeItem::query()
    }
    fn can_view_any(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_view(user: &User, _record: &BrokenBadgeItem) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(_user: &User, _record: &BrokenBadgeItem) -> bool {
        false
    }
    fn can_delete(_user: &User, _record: &BrokenBadgeItem) -> bool {
        false
    }
    async fn create(_input: BrokenBadgeInput) -> laravel::Result<BrokenBadgeItem> {
        Err(laravel::abort(403))
    }
    async fn update(_record: BrokenBadgeItem, _input: BrokenBadgeInput) -> laravel::Result<BrokenBadgeItem> {
        Err(laravel::abort(403))
    }
    async fn delete(_record: BrokenBadgeItem) -> laravel::Result<()> {
        Err(laravel::abort(403))
    }
    async fn navigation_badge(_user: &User) -> laravel::Result<Option<u64>> {
        Err(laravel::abort_with(500, "simulated badge failure"))
    }
}

/// Cluster resource with no badge (returns `Ok(None)`), used to verify badge omission on clusters.
struct NoBadgeClusterResource;

impl Resource for NoBadgeClusterResource {
    type Model = ZeroBadgeItem;
    type User = User;
    type CreateInput = ZeroBadgeInput;
    type UpdateInput = ZeroBadgeInput;

    const SLUG: &'static str = "no-badge";
    const ICON: Icon = Icon::Doc;

    fn label() -> &'static str {
        "tài liệu"
    }
    fn plural_label() -> &'static str {
        "Tài liệu"
    }
    fn table(table: Table<ZeroBadgeItem>) -> Table<ZeroBadgeItem> {
        table.column(TextColumn::make(ZeroBadgeItem::name).label("Tên"))
    }
    fn form(form: Form<ZeroBadgeItem>) -> Form<ZeroBadgeItem> {
        form.field(TextInput::make(ZeroBadgeItem::name).label("Tên").required())
    }
    fn query(_user: &User) -> Builder<ZeroBadgeItem> {
        ZeroBadgeItem::query()
    }
    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }
    fn can_view(user: &User, _record: &ZeroBadgeItem) -> bool {
        can_use_panel(user)
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(_user: &User, _record: &ZeroBadgeItem) -> bool {
        false
    }
    fn can_delete(_user: &User, _record: &ZeroBadgeItem) -> bool {
        false
    }
    async fn create(_input: ZeroBadgeInput) -> laravel::Result<ZeroBadgeItem> {
        Err(laravel::abort(403))
    }
    async fn update(_record: ZeroBadgeItem, _input: ZeroBadgeInput) -> laravel::Result<ZeroBadgeItem> {
        Err(laravel::abort(403))
    }
    async fn delete(_record: ZeroBadgeItem) -> laravel::Result<()> {
        Err(laravel::abort(403))
    }
}

/// Regular resource in a `navigation_group` declared *after* a cluster, verifying reopening a group.
struct TrailingGroupResource;

impl Resource for TrailingGroupResource {
    type Model = TrailingItem;
    type User = User;
    type CreateInput = TrailingInput;
    type UpdateInput = TrailingInput;

    const SLUG: &'static str = "trailing";
    const ICON: Icon = Icon::Flag;

    fn label() -> &'static str {
        "mục cuối"
    }
    fn plural_label() -> &'static str {
        "Mục cuối"
    }
    fn table(table: Table<TrailingItem>) -> Table<TrailingItem> {
        table.column(TextColumn::make(TrailingItem::name).label("Tên"))
    }
    fn form(form: Form<TrailingItem>) -> Form<TrailingItem> {
        form.field(TextInput::make(TrailingItem::name).label("Tên").required())
    }
    fn query(_user: &User) -> Builder<TrailingItem> {
        TrailingItem::query()
    }
    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }
    fn can_view(user: &User, _record: &TrailingItem) -> bool {
        can_use_panel(user)
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(_user: &User, _record: &TrailingItem) -> bool {
        false
    }
    fn can_delete(_user: &User, _record: &TrailingItem) -> bool {
        false
    }
    async fn create(_input: TrailingInput) -> laravel::Result<TrailingItem> {
        Err(laravel::abort(403))
    }
    async fn update(_record: TrailingItem, _input: TrailingInput) -> laravel::Result<TrailingItem> {
        Err(laravel::abort(403))
    }
    async fn delete(_record: TrailingItem) -> laravel::Result<()> {
        Err(laravel::abort(403))
    }
}

/// Panel layout tested across all roles:
/// - `navigation_group("Hàng hoá")`: `ProductResource`
/// - `cluster("cai-dat", "Cài đặt", Icon::Gear)`:
///     - untitled section: `LeadClusterResource` (admin+staff, badge 3)
///     - `cluster_section("Ẩn và lỗi")`: `HiddenClusterResource` (hidden, badge 99), `BrokenBadgeResource` (admin+staff, error badge)
///     - `cluster_section("Quản trị")`: `AdminOnlyClusterResource` (admin only, badge 5)
/// - `cluster("tai-lieu", "Tài liệu", Icon::Book)`: `NoBadgeClusterResource` (all panel users, no badge)
/// - `navigation_group("Khác")`: `TrailingGroupResource` (all panel users)
fn cluster_panel() -> Panel<User> {
    Panel::make("admin")
        .path("/admin")
        .brand("Tiệm bánh Lá")
        .access(can_use_panel)
        .navigation_group("Hàng hoá")
        .resource::<ProductResource>()
        .resource::<CategoryResource>()
        .cluster("cai-dat", "Cài đặt", Icon::Gear)
        .resource::<LeadClusterResource>()
        .cluster_section("Ẩn và lỗi")
        .resource::<HiddenClusterResource>()
        .resource::<BrokenBadgeResource>()
        .cluster_section("Quản trị")
        .resource::<AdminOnlyClusterResource>()
        .cluster("tai-lieu", "Tài liệu", Icon::Doc)
        .resource::<NoBadgeClusterResource>()
        .navigation_group("Khác")
        .resource::<TrailingGroupResource>()
}

fn app_with_clusters() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(cluster_panel);
    configure_with(provider).create()
}

/// Cluster resource returning `Some(0)` badge to verify zero is emitted (distinct from `None`).
struct ExactZeroBadgeResource;

impl Resource for ExactZeroBadgeResource {
    type Model = ZeroBadgeItem;
    type User = User;
    type CreateInput = ZeroBadgeInput;
    type UpdateInput = ZeroBadgeInput;

    const SLUG: &'static str = "zero-badge";
    const ICON: Icon = Icon::Bell;

    fn label() -> &'static str {
        "thông báo"
    }
    fn plural_label() -> &'static str {
        "Thông báo"
    }
    fn table(table: Table<ZeroBadgeItem>) -> Table<ZeroBadgeItem> {
        table.column(TextColumn::make(ZeroBadgeItem::name).label("Tên"))
    }
    fn form(form: Form<ZeroBadgeItem>) -> Form<ZeroBadgeItem> {
        form.field(TextInput::make(ZeroBadgeItem::name).label("Tên").required())
    }
    fn query(_user: &User) -> Builder<ZeroBadgeItem> {
        ZeroBadgeItem::query()
    }
    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }
    fn can_view(user: &User, _record: &ZeroBadgeItem) -> bool {
        can_use_panel(user)
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(_user: &User, _record: &ZeroBadgeItem) -> bool {
        false
    }
    fn can_delete(_user: &User, _record: &ZeroBadgeItem) -> bool {
        false
    }
    async fn create(_input: ZeroBadgeInput) -> laravel::Result<ZeroBadgeItem> {
        Err(laravel::abort(403))
    }
    async fn update(_record: ZeroBadgeItem, _input: ZeroBadgeInput) -> laravel::Result<ZeroBadgeItem> {
        Err(laravel::abort(403))
    }
    async fn delete(_record: ZeroBadgeItem) -> laravel::Result<()> {
        Err(laravel::abort(403))
    }
    async fn navigation_badge(_user: &User) -> laravel::Result<Option<u64>> {
        Ok(Some(0))
    }
}

fn app_with_leading_zero_badge_cluster() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .path("/admin")
            .brand("Tiệm bánh Lá")
            .access(can_use_panel)
            .cluster("cai-dat", "Cài đặt", Icon::Gear)
            .resource::<ExactZeroBadgeResource>()
    });
    configure_with(provider).create()
}

fn app_with_hidden_only_cluster() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .path("/admin")
            .brand("Tiệm bánh Lá")
            .access(can_use_panel)
            .cluster("an-het", "Ẩn hết", Icon::Gear)
            .resource::<HiddenClusterResource>()
    });
    configure_with(provider).create()
}

async fn schema_get(app: &Application, who: &User, page: &str) -> laravel::testing::TestResponse {
    app.get(format!("/admin/_schema?page={page}"))
        .header("accept", "application/json")
        .acting_as(who)
        .await
}

#[laravel::test(app = app_with_clusters)]
async fn cluster_navigation_badges_permissions_and_ordering_work(app: Application) -> laravel::Result<()> {
    HIDDEN_BADGE_CALLS.store(0, Ordering::SeqCst);
    DENIED_BADGE_CALLS.store(0, Ordering::SeqCst);

    let admin = user("admin").await;
    let staff = user("staff").await;
    let viewer = user("viewer").await;

    // 1. Admin sees: Tổng quan, Hàng hoá [Sản phẩm], untitled [Cài đặt (badge 3+5=8)], untitled [Tài liệu (no badge)], Khác [Mục cuối].
    let dash_admin = schema_get(&app, &admin, "").await;
    dash_admin.assert_ok();
    let body = dash_admin.json();
    assert_schema("Page", &body);
    assert!(body.get("cluster").is_none(), "dashboard must omit Page.cluster");
    assert_eq!(
        body["navigation"],
        json!([
            {
                "items": [{ "label": "Tổng quan", "page": "", "icon": "gauge" }]
            },
            {
                "label": "Hàng hoá",
                "items": [
                    { "label": "Sản phẩm", "page": "products", "icon": "cube", "badge": 7 },
                    { "label": "Danh mục", "page": "categories", "icon": "tag" }
                ]
            },
            {
                "items": [{ "label": "Cài đặt", "page": "cai-dat", "icon": "gear", "badge": 8 }]
            },
            {
                "items": [{ "label": "Tài liệu", "page": "tai-lieu", "icon": "doc" }]
            },
            {
                "label": "Khác",
                "items": [{ "label": "Mục cuối", "page": "trailing", "icon": "flag" }]
            }
        ])
    );
    assert_eq!(
        HIDDEN_BADGE_CALLS.load(Ordering::SeqCst),
        0,
        "hidden resource in cluster must never query navigation_badge"
    );

    // 2. Staff sees `LeadClusterResource` (badge 3) + `BrokenBadgeResource` (error ignored), cannot see `AdminOnlyClusterResource`.
    let dash_staff = schema_get(&app, &staff, "").await;
    dash_staff.assert_ok();
    let staff_body = dash_staff.json();
    assert_schema("Page", &staff_body);
    assert_eq!(
        staff_body["navigation"],
        json!([
            {
                "items": [{ "label": "Tổng quan", "page": "", "icon": "gauge" }]
            },
            {
                "label": "Hàng hoá",
                "items": [
                    { "label": "Sản phẩm", "page": "products", "icon": "cube" },
                    { "label": "Danh mục", "page": "categories", "icon": "tag" }
                ]
            },
            {
                "items": [{ "label": "Cài đặt", "page": "cai-dat", "icon": "gear", "badge": 3 }]
            },
            {
                "items": [{ "label": "Tài liệu", "page": "tai-lieu", "icon": "doc" }]
            },
            {
                "label": "Khác",
                "items": [{ "label": "Mục cuối", "page": "trailing", "icon": "flag" }]
            }
        ])
    );
    assert_eq!(
        DENIED_BADGE_CALLS.load(Ordering::SeqCst),
        0,
        "denied resource in cluster must never query navigation_badge"
    );

    // 3. Viewer cannot view any non-hidden resource in `cai-dat`, so `cai-dat` disappears from navigation.
    let dash_viewer = schema_get(&app, &viewer, "").await;
    dash_viewer.assert_ok();
    let viewer_body = dash_viewer.json();
    assert_schema("Page", &viewer_body);
    assert_eq!(
        viewer_body["navigation"],
        json!([
            {
                "items": [{ "label": "Tổng quan", "page": "", "icon": "gauge" }]
            },
            {
                "label": "Hàng hoá",
                "items": [{ "label": "Sản phẩm", "page": "products", "icon": "cube" }]
            },
            {
                "items": [{ "label": "Tài liệu", "page": "tai-lieu", "icon": "doc" }]
            },
            {
                "label": "Khác",
                "items": [{ "label": "Mục cuối", "page": "trailing", "icon": "flag" }]
            }
        ])
    );

    Ok(())
}

#[laravel::test(app = app_with_clusters)]
async fn page_cluster_appears_on_all_four_pages_and_filters_by_permission(app: Application) -> laravel::Result<()> {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let viewer = user("viewer").await;

    let lead = create!(LeadItem { name: "Mục dẫn" }).await?;
    let hidden = create!(HiddenClusterItem { name: "Mục ẩn 1" }).await?;
    let cat = category("Bánh kem").await;
    let prod = product("Bánh dâu", "BD-CL-1", &cat, None, true).await;

    let expected_admin_cluster = json!({
        "slug": "cai-dat",
        "label": "Cài đặt",
        "icon": "gear",
        "sections": [
            {
                "items": [
                    { "label": "Mục đầu", "page": "lead-items", "icon": "tag", "badge": 3 }
                ]
            },
            {
                "label": "Ẩn và lỗi",
                "items": [
                    { "label": "Mục lỗi badge", "page": "broken-badge", "icon": "bell" }
                ]
            },
            {
                "label": "Quản trị",
                "items": [
                    { "label": "Mục quản trị", "page": "admin-only", "icon": "users", "badge": 5 }
                ]
            }
        ]
    });

    // 1. All four page kinds of `lead-items` (list, create, edit, view) carry `Page.cluster`.
    for (page_id, expected_kind) in [
        ("lead-items".to_owned(), "list"),
        ("lead-items/create".to_owned(), "create"),
        (format!("lead-items/{}/edit", lead.id), "edit"),
        (format!("lead-items/{}", lead.id), "view"),
    ] {
        let res = schema_get(&app, &admin, &page_id).await;
        res.assert_ok();
        let body = res.json();
        assert_schema("Page", &body);
        assert_eq!(body["page"]["kind"], json!(expected_kind));
        assert_eq!(
            body["cluster"], expected_admin_cluster,
            "missing or mismatched cluster on {page_id}"
        );
    }

    // 2. Non-cluster resource (`products`) omits `Page.cluster` on list, create, edit, and view.
    for page_id in [
        "products".to_owned(),
        "products/create".to_owned(),
        format!("products/{}/edit", prod.id),
        format!("products/{}", prod.id),
    ] {
        let res = schema_get(&app, &admin, &page_id).await;
        res.assert_ok();
        let body = res.json();
        assert_schema("Page", &body);
        assert!(
            body.get("cluster").is_none(),
            "non-cluster resource page {page_id} must omit cluster"
        );
    }

    // 3. Staff sees `lead-items` with `Page.cluster` pruned of the admin-only "Quản trị" section.
    let staff_list = schema_get(&app, &staff, "lead-items").await;
    staff_list.assert_ok();
    let staff_body = staff_list.json();
    assert_schema("Page", &staff_body);
    assert_eq!(
        staff_body["cluster"],
        json!({
            "slug": "cai-dat",
            "label": "Cài đặt",
            "icon": "gear",
            "sections": [
                {
                    "items": [
                        { "label": "Mục đầu", "page": "lead-items", "icon": "tag", "badge": 3 }
                    ]
                },
                {
                    "label": "Ẩn và lỗi",
                    "items": [
                        { "label": "Mục lỗi badge", "page": "broken-badge", "icon": "bell" }
                    ]
                }
            ]
        })
    );

    // 4. Hidden resource inside cluster still carries `Page.cluster` on list/create/edit/view when
    //    siblings are visible, yet is not listed as a sub-item itself.
    for page_id in [
        "hidden-cluster".to_owned(),
        "hidden-cluster/create".to_owned(),
        format!("hidden-cluster/{}/edit", hidden.id),
        format!("hidden-cluster/{}", hidden.id),
    ] {
        let res = schema_get(&app, &admin, &page_id).await;
        res.assert_ok();
        let body = res.json();
        assert_schema("Page", &body);
        assert_eq!(body["cluster"], expected_admin_cluster);
    }

    // When viewer opens `hidden-cluster` (viewer cannot see any non-hidden sibling in `cai-dat`),
    // `Page.cluster` is omitted so `ClusterNav.sections` stays valid (>= 1 section).
    let viewer_hidden = schema_get(&app, &viewer, "hidden-cluster").await;
    viewer_hidden.assert_ok();
    let viewer_hidden_body = viewer_hidden.json();
    assert_schema("Page", &viewer_hidden_body);
    assert!(viewer_hidden_body.get("cluster").is_none());

    // Direct resource data endpoints remain at the unchanged resource slug.
    let rows = app
        .get("/admin/_rows/lead-items")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    rows.assert_ok();
    assert_schema("Rows", &rows.json());
    assert!(
        rows.json()["data"]
            .as_array()
            .unwrap()
            .iter()
            .any(|row| row["_key"] == json!(lead.id.to_string()) && row["name"] == json!("Mục dẫn")),
        "expected lead row at unchanged resource slug"
    );

    let infolist = app
        .get(format!("/admin/_infolist/lead-items/{}", lead.id))
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    infolist.assert_ok();
    assert_schema("InfolistRecord", &infolist.json());
    assert_eq!(infolist.json()["data"]["name"], json!("Mục dẫn"));

    Ok(())
}

#[laravel::test(app = app_with_clusters)]
async fn cluster_root_page_shell_and_access_gates_work(app: Application) -> laravel::Result<()> {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let customer = user("customer").await;

    // 1. Access gates on `_schema?page=cai-dat`.
    app.get("/admin/_schema?page=cai-dat")
        .header("accept", "application/json")
        .await
        .assert_status(401);
    schema_get(&app, &customer, "cai-dat").await.assert_status(403);

    // 2. Admin receives `page.kind = "cluster"` with `can` all false, `navigation`, and `cluster`.
    let root = schema_get(&app, &admin, "cai-dat").await;
    root.assert_ok();
    let body = root.json();
    assert_schema("Page", &body);
    assert_eq!(
        body["page"],
        json!({
            "kind": "cluster",
            "title": "Cài đặt",
            "can": { "create": false, "update": false, "delete": false }
        })
    );
    assert!(body.get("table").is_none());
    assert!(body.get("form").is_none());
    assert!(body.get("infolist").is_none());
    assert_eq!(body["cluster"]["slug"], json!("cai-dat"));
    assert_eq!(body["cluster"]["label"], json!("Cài đặt"));
    assert_eq!(body["cluster"]["icon"], json!("gear"));
    assert_eq!(body["cluster"]["sections"].as_array().unwrap().len(), 3);

    // 3. Viewer has no visible items in `cai-dat` -> 404.
    schema_get(&app, &viewer, "cai-dat").await.assert_status(404);

    // 4. Invalid subpaths under a cluster slug -> 404.
    for bad in ["cai-dat/create", "cai-dat/1", "cai-dat/1/edit"] {
        schema_get(&app, &admin, bad).await.assert_status(404);
    }

    // 5. HTML shell at `/admin/cai-dat` returns 200 with boot payload (not 404).
    let shell = app.get("/admin/cai-dat").await;
    shell.assert_ok();
    let html = shell.text();
    assert!(html.contains("id=\"tinoleaf\""), "expected SPA shell: {html}");
    assert!(html.contains("data-boot=\""), "expected data-boot in shell: {html}");

    Ok(())
}

#[laravel::test(app = app_with_leading_zero_badge_cluster)]
async fn leading_cluster_stands_in_own_untitled_group_and_keeps_zero_badge(app: Application) -> laravel::Result<()> {
    let admin = user("admin").await;

    let dash = schema_get(&app, &admin, "").await;
    dash.assert_ok();
    let body = dash.json();
    assert_schema("Page", &body);
    assert_eq!(
        body["navigation"],
        json!([
            { "items": [{ "label": "Tổng quan", "page": "", "icon": "gauge" }] },
            { "items": [{ "label": "Cài đặt", "page": "cai-dat", "icon": "gear", "badge": 0 }] }
        ])
    );

    let root = schema_get(&app, &admin, "cai-dat").await;
    root.assert_ok();
    let root_body = root.json();
    assert_schema("Page", &root_body);
    assert_eq!(
        root_body["cluster"],
        json!({
            "slug": "cai-dat",
            "label": "Cài đặt",
            "icon": "gear",
            "sections": [
                {
                    "items": [
                        { "label": "Thông báo", "page": "zero-badge", "icon": "bell", "badge": 0 }
                    ]
                }
            ]
        })
    );

    Ok(())
}

#[laravel::test(app = app_with_hidden_only_cluster)]
async fn hidden_only_cluster_is_omitted_from_navigation_and_returns_404_at_root(
    app: Application,
) -> laravel::Result<()> {
    let admin = user("admin").await;

    let dash = schema_get(&app, &admin, "").await;
    dash.assert_ok();
    assert_schema("Page", &dash.json());
    assert_eq!(
        dash.json()["navigation"],
        json!([{ "items": [{ "label": "Tổng quan", "page": "", "icon": "gauge" }] }])
    );

    schema_get(&app, &admin, "an-het").await.assert_status(404);

    let list = schema_get(&app, &admin, "hidden-cluster").await;
    list.assert_ok();
    assert_schema("Page", &list.json());
    assert!(list.json().get("cluster").is_none());

    Ok(())
}

fn base_panel() -> Panel<User> {
    Panel::make("admin").brand("Shop").access(can_use_panel)
}

#[test]
fn boot_checks_validate_every_cluster_rule() {
    // Valid panel with untitled and titled cluster sections boots cleanly.
    cluster_panel().check().expect("valid cluster panel passes check");

    // 1. Invalid cluster slug shapes.
    for bad_slug in ["", "-cai-dat", "Cai_Dat", "cai dat", "cai/dat", &"a".repeat(65)] {
        let err = base_panel()
            .cluster(bad_slug, "Cài đặt", Icon::Gear)
            .resource::<CategoryResource>()
            .check()
            .expect_err(&format!("bad cluster slug `{bad_slug}` must fail"));
        let msg = err.to_string();
        assert!(msg.contains("cluster slug"), "unexpected error for `{bad_slug}`: {msg}");
    }

    // 2. Reserved cluster slugs (`profile`, `login`, `logout`, or starting with `_`).
    for reserved in ["profile", "login", "logout", "_internal", "_schema"] {
        let err = base_panel()
            .cluster(reserved, "Cài đặt", Icon::Gear)
            .resource::<CategoryResource>()
            .check()
            .expect_err(&format!("reserved cluster slug `{reserved}` must fail"));
        let msg = err.to_string();
        assert!(
            msg.contains("reserved") && msg.contains(reserved),
            "unexpected error for `{reserved}`: {msg}"
        );
    }

    // 3. Duplicate cluster slug.
    let dup_cluster = base_panel()
        .cluster("cai-dat", "Cài đặt 1", Icon::Gear)
        .resource::<CategoryResource>()
        .cluster("cai-dat", "Cài đặt 2", Icon::Sliders)
        .resource::<ProductResource>()
        .check()
        .expect_err("duplicate cluster slug must fail");
    assert!(
        dup_cluster.to_string().contains("two clusters use the slug `cai-dat`"),
        "{dup_cluster}"
    );

    // 4. Cluster slug colliding with a resource slug (both orders).
    let collide_after = base_panel()
        .resource::<CategoryResource>()
        .cluster("categories", "Danh mục nhóm", Icon::Gear)
        .resource::<ProductResource>()
        .check()
        .expect_err("cluster slug colliding with resource must fail");
    assert!(
        collide_after
            .to_string()
            .contains("cluster slug `categories` collides with resource `categories`"),
        "{collide_after}"
    );

    let collide_before = base_panel()
        .cluster("categories", "Danh mục nhóm", Icon::Gear)
        .resource::<ProductResource>()
        .navigation_group("Khác")
        .resource::<CategoryResource>()
        .check()
        .expect_err("cluster slug colliding with later resource must fail");
    assert!(
        collide_before
            .to_string()
            .contains("cluster slug `categories` collides with resource `categories`"),
        "{collide_before}"
    );

    // 5. Cluster with no resource (at end, before navigation_group, or with only a section header).
    for (case, panel) in [
        (
            "trailing empty cluster",
            base_panel().cluster("rong", "Rỗng", Icon::Gear),
        ),
        (
            "empty cluster closed by navigation_group",
            base_panel()
                .cluster("rong", "Rỗng", Icon::Gear)
                .navigation_group("Khác")
                .resource::<CategoryResource>(),
        ),
        (
            "cluster with section but no resource",
            base_panel()
                .cluster("rong", "Rỗng", Icon::Gear)
                .cluster_section("Phần trống"),
        ),
    ] {
        let err = panel.check().expect_err(case);
        assert!(
            err.to_string().contains("cluster `rong` has no resource"),
            "{case}: {err}"
        );
    }

    // 6. `cluster_section` called outside a cluster.
    for (case, panel) in [
        (
            "before any cluster",
            base_panel().cluster_section("Lạc chỗ").resource::<CategoryResource>(),
        ),
        (
            "inside navigation_group",
            base_panel()
                .navigation_group("Bán hàng")
                .cluster_section("Lạc chỗ")
                .resource::<CategoryResource>(),
        ),
        (
            "after navigation_group closed cluster",
            base_panel()
                .cluster("cai-dat", "Cài đặt", Icon::Gear)
                .resource::<CategoryResource>()
                .navigation_group("Bán hàng")
                .cluster_section("Lạc chỗ")
                .resource::<ProductResource>(),
        ),
    ] {
        let err = panel.check().expect_err(case);
        assert!(
            err.to_string()
                .contains("`cluster_section(..)` was called outside a menu cluster"),
            "{case}: {err}"
        );
    }

    // 7. Empty / whitespace-only cluster label or cluster_section label.
    for blank in ["", "   "] {
        let err = base_panel()
            .cluster("cai-dat", blank, Icon::Gear)
            .resource::<CategoryResource>()
            .check()
            .expect_err("blank cluster label must fail");
        assert!(
            err.to_string().contains("cluster `cai-dat` label cannot be empty"),
            "{err}"
        );

        let sec_err = base_panel()
            .cluster("cai-dat", "Cài đặt", Icon::Gear)
            .cluster_section(blank)
            .resource::<CategoryResource>()
            .check()
            .expect_err("blank cluster_section label must fail");
        assert!(
            sec_err
                .to_string()
                .contains("cluster `cai-dat` has a `cluster_section(..)` with an empty label"),
            "{sec_err}"
        );
    }
}
