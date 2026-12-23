//! `Panel::tabs` (schema v1.21): one menu item inside a group, whose pages are tabs above the content.

mod common;

use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

use common::{
    CategoryResource, ProductResource, TestRenderer, User, assert_schema, can_use_panel, category, configure_with, user,
};

fn page(slug: &str, title: &str) -> CustomPage<User> {
    CustomPage::make(slug, title).can_access(can_use_panel)
}

fn is_admin(user: &User) -> bool {
    user.role == "admin"
}

/// Under "Bán hàng": a page, tabs of a table, a page with a badge and another table, a page after the tabs, then
/// tabs only administrators see. "Khác" ends those without `end_tabs()`.
fn panel() -> Panel<User> {
    Panel::make("admin")
        .access(can_use_panel)
        .navigation_group("Bán hàng")
        .custom_page(page("orders", "Đơn hàng"))
        .tabs("hang-hoa", "Hàng hoá", Icon::Cube)
        .resource::<CategoryResource>()
        .custom_page(page("stock", "Tồn kho").navigation_badge(|_| async { Ok(Some(5)) }))
        .resource::<ProductResource>()
        .end_tabs()
        .custom_page(page("quotes", "Báo giá"))
        .tabs("quan-tri", "Quản trị", Icon::Gear)
        .custom_page(CustomPage::make("audit", "Nhật ký").can_access(is_admin))
        .navigation_group("Khác")
        .custom_page(page("help", "Trợ giúp"))
}

fn app_with_tabs() -> Application {
    configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(panel)).create()
}

async fn schema(app: &Application, who: &User, page: &str) -> Value {
    let body = app
        .get(format!("/admin/_schema?page={page}"))
        .header("accept", "application/json")
        .acting_as(who)
        .await
        .assert_ok()
        .json();
    assert_schema("Page", &body);
    body
}

/// The groups of the menu as `(label, page ids)`.
fn menu(body: &Value) -> Vec<(&str, Vec<&str>)> {
    let groups = body["navigation"].as_array().unwrap().iter();
    groups
        .map(|group| {
            let items = group["items"].as_array().unwrap().iter();
            (
                group["label"].as_str().unwrap_or_default(),
                items.map(|item| item["page"].as_str().unwrap()).collect(),
            )
        })
        .collect()
}

#[laravel::test(app = app_with_tabs)]
async fn tabs_stay_inside_their_group(app: Application) {
    let admin = user("admin").await;
    let body = schema(&app, &admin, "").await;
    assert_eq!(
        menu(&body),
        [
            ("", vec![""]),
            ("Bán hàng", vec!["orders", "hang-hoa", "quotes", "quan-tri"]),
            ("Khác", vec!["help"]),
        ]
    );
    assert_eq!(
        body["navigation"][1]["items"][1],
        json!({ "label": "Hàng hoá", "page": "hang-hoa", "icon": "cube", "badge": 12 }),
        "the item counts the badges of its tabs"
    );

    let tabs = json!({
        "slug": "hang-hoa",
        "label": "Hàng hoá",
        "icon": "cube",
        "layout": "tabs",
        "sections": [{ "items": [
            { "label": "Danh mục", "page": "categories", "icon": "tag" },
            { "label": "Tồn kho", "page": "stock", "icon": "doc", "badge": 5 },
            { "label": "Sản phẩm", "page": "products", "icon": "cube", "badge": 7 },
        ]}]
    });
    let record = category("Bánh mì").await;
    for id in [
        "categories".to_owned(),
        "categories/create".to_owned(),
        format!("categories/{}/edit", record.id),
        "stock".to_owned(),
        "products".to_owned(),
    ] {
        assert_eq!(schema(&app, &admin, &id).await["cluster"], tabs, "{id}");
    }
    for id in ["orders", "quotes", "help"] {
        assert!(schema(&app, &admin, id).await.get("cluster").is_none(), "{id}");
    }
}

#[laravel::test(app = app_with_tabs)]
async fn tabs_item_opens_first_visible_tab(app: Application) {
    for (role, tabs, badge) in [
        ("admin", vec!["categories", "stock", "products"], 12),
        ("viewer", vec!["stock", "products"], 5),
    ] {
        let who = user(role).await;
        // The item's page is the one the renderer replaces with the first tab it lists.
        let body = schema(&app, &who, "hang-hoa").await;
        assert_eq!(body["page"]["kind"], json!("cluster"));
        assert_eq!(body["cluster"]["layout"], json!("tabs"));
        let items = body["cluster"]["sections"][0]["items"].as_array().unwrap();
        let pages: Vec<_> = items.iter().map(|item| item["page"].as_str().unwrap()).collect();
        assert_eq!(pages, tabs, "{role}");
        assert_eq!(body["navigation"][1]["items"][1]["badge"], json!(badge), "{role}");
        schema(&app, &who, pages[0]).await;
    }
}

#[laravel::test(app = app_with_tabs)]
async fn tabs_item_hides_without_visible_tabs(app: Application) {
    let staff = user("staff").await;
    let body = schema(&app, &staff, "").await;
    assert_eq!(menu(&body)[1], ("Bán hàng", vec!["orders", "hang-hoa", "quotes"]));
    assert!(!body.to_string().contains("Quản trị"));
    app.get("/admin/_schema?page=quan-tri")
        .header("accept", "application/json")
        .acting_as(&staff)
        .await
        .assert_status(404);
}

fn app_with_tabs_around_a_cluster() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .access(can_use_panel)
            .tabs("one", "Một", Icon::Doc)
            .custom_page(page("a", "A"))
            .tabs("two", "Hai", Icon::Doc)
            .custom_page(page("b", "B"))
            .cluster("side", "Cột bên", Icon::Gear)
            .custom_page(page("c", "C"))
            .tabs("three", "Ba", Icon::Doc)
            .custom_page(page("d", "D"))
            .end_tabs()
            .end_tabs()
            .custom_page(page("e", "E"))
    });
    configure_with(provider).create()
}

#[laravel::test(app = app_with_tabs_around_a_cluster)]
async fn tabs_end_at_the_next_tabs_or_cluster(app: Application) {
    let admin = user("admin").await;
    let body = schema(&app, &admin, "c").await;
    assert_eq!(
        menu(&body),
        [
            ("", vec!["", "one", "two"]),
            ("", vec!["side"]),
            ("", vec!["three", "e"])
        ]
    );
    assert_eq!(body["cluster"]["slug"], json!("side"));
    assert!(
        body["cluster"].get("layout").is_none(),
        "a cluster keeps its side column"
    );
    for (id, slug) in [("a", "one"), ("b", "two"), ("d", "three")] {
        assert_eq!(schema(&app, &admin, id).await["cluster"]["slug"], json!(slug));
    }
}

#[test]
fn panel_check_covers_tabs() {
    let error = |panel: Panel<User>| panel.access(can_use_panel).check().expect_err("refused").to_string();
    let make = || Panel::<User>::make("admin").navigation_group("Nhóm");
    for (error, expected) in [
        (
            error(
                make()
                    .tabs("empty", "Trống", Icon::Doc)
                    .end_tabs()
                    .custom_page(page("a", "A")),
            ),
            "after `.tabs(..)`",
        ),
        (
            error(make().tabs("a", " ", Icon::Doc).custom_page(page("b", "B"))),
            "label to `.tabs(..)`",
        ),
        (
            error(make().tabs("a", "A", Icon::Doc).custom_page(page("a", "A"))),
            "custom page slug `a` collides with cluster `a`",
        ),
        (
            error(
                make()
                    .tabs("a", "A", Icon::Doc)
                    .custom_page(page("b", "B"))
                    .cluster("a", "A", Icon::Doc)
                    .custom_page(page("c", "C")),
            ),
            "two clusters use the slug `a`",
        ),
        (
            error(
                make()
                    .tabs("a", "A", Icon::Doc)
                    .cluster_section("Mục")
                    .custom_page(page("b", "B")),
            ),
            "outside a menu cluster",
        ),
    ] {
        assert!(error.contains(expected), "expected `{expected}` in `{error}`");
    }
}
