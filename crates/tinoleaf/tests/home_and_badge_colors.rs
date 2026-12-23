//! `Panel::home` and the colors of the menu counts (schema v1.21).

mod common;

use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

use common::{
    CategoryResource, ProductResource, TestRenderer, User, assert_schema, can_use_panel, configure_with, user,
};

fn page(slug: &str) -> CustomPage<User> {
    CustomPage::make(slug, slug).can_access(can_use_panel)
}

fn counted(slug: &str, count: u64, color: Option<Color>) -> CustomPage<User> {
    page(slug)
        .navigation_badge(move |_| async move { Ok(Some(count)) })
        .navigation_badge_color(move |_| color)
}

fn is_admin(user: &User) -> bool {
    user.role == "admin"
}

fn app(panel: fn() -> Panel<User>) -> Application {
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

fn items(body: &Value) -> Vec<&Value> {
    let groups = body["navigation"].as_array().unwrap().iter();
    groups.flat_map(|group| group["items"].as_array().unwrap()).collect()
}

fn pages(body: &Value) -> Vec<&str> {
    items(body).iter().map(|item| item["page"].as_str().unwrap()).collect()
}

fn app_with_colors() -> Application {
    app(|| {
        Panel::make("admin")
            .access(can_use_panel)
            .custom_page(counted("late", 3, Some(Color::Danger)))
            .custom_page(counted("plain", 3, None))
            .custom_page(counted("zero", 0, Some(Color::Danger)))
            .custom_page(page("no-count").navigation_badge_color(|_| Some(Color::Danger)))
            .tabs("mixed", "Mixed", Icon::Doc)
            .custom_page(counted("neutral", 1, Some(Color::Neutral)))
            .custom_page(counted("warning", 1, Some(Color::Warning)))
            .custom_page(counted("info", 1, Some(Color::Info)))
            .custom_page(counted("nothing-due", 0, Some(Color::Danger)))
            .custom_page(counted("audit", 1, Some(Color::Danger)).can_access(is_admin))
            .tabs("colorless", "Colorless", Icon::Doc)
            .custom_page(counted("first", 1, None))
            .cluster("side", "Side", Icon::Gear)
            .custom_page(counted("done", 2, Some(Color::Success)))
            .custom_page(counted("idle", 2, Some(Color::Neutral)))
    })
}

#[laravel::test(app = app_with_colors)]
async fn badge_color_needs_a_count_and_groups_take_the_strongest(app: Application) {
    // Only an administrator sees "audit", the one tab whose count is red.
    for (role, mixed) in [("admin", "danger"), ("viewer", "warning")] {
        let who = user(role).await;
        let body = schema(&app, &who, "").await;
        let colors: Vec<_> = items(&body)
            .iter()
            .filter_map(|item| Some((item["page"].as_str()?, item.get("badge_color")?.as_str()?)))
            .collect();
        assert_eq!(
            colors,
            [("late", "danger"), ("mixed", mixed), ("side", "success")],
            "{role}"
        );
    }
    let admin = user("admin").await;
    let body = schema(&app, &admin, "neutral").await;
    assert_eq!(
        body["cluster"]["sections"][0]["items"][1],
        json!({ "label": "warning", "page": "warning", "icon": "doc", "badge": 1, "badge_color": "warning" })
    );
}

/// Administrators start on their audit log, which the menu hides; the others on the category list, which `viewer`
/// may not open.
fn app_with_home() -> Application {
    app(|| {
        Panel::make("admin")
            .access(can_use_panel)
            .home(|user: &User| if is_admin(user) { "audit" } else { "categories" })
            .custom_page(
                CustomPage::make("audit", "Audit")
                    .can_access(is_admin)
                    .hidden_in_navigation(),
            )
            .tabs("goods", "Goods", Icon::Cube)
            .resource::<ProductResource>()
            .resource::<CategoryResource>()
    })
}

#[laravel::test(app = app_with_home)]
async fn home_redirects_each_user_to_a_page_they_may_open(app: Application) {
    for (role, home) in [("admin", "audit"), ("staff", "categories"), ("viewer", "goods")] {
        let who = user(role).await;
        let body = schema(&app, &who, "").await;
        assert_eq!(body["redirect"], json!(home), "{role}");
        assert_eq!(pages(&body), ["goods"], "{role}: no dashboard item");
        let opened = schema(&app, &who, home).await;
        assert!(opened.get("redirect").is_none(), "only the root page redirects");
        assert_eq!(pages(&opened), ["goods"], "{role}");
    }
}

fn app_with_nothing_to_open() -> Application {
    app(|| {
        Panel::make("admin")
            .access(can_use_panel)
            .home(|_| String::from("missing"))
            .custom_page(CustomPage::make("audit", "Audit").can_access(is_admin))
    })
}

#[laravel::test(app = app_with_nothing_to_open)]
async fn home_without_a_visible_page_does_not_redirect(app: Application) {
    let body = schema(&app, &user("viewer").await, "").await;
    assert!(body.get("redirect").is_none());
    assert_eq!(body["navigation"], json!([]));
    // An unknown slug counts as a page the user may not open.
    let body = schema(&app, &user("admin").await, "").await;
    assert_eq!(body["redirect"], json!("audit"));
}

fn app_without_home() -> Application {
    app(|| Panel::make("admin").access(can_use_panel).custom_page(page("a")))
}

#[laravel::test(app = app_without_home)]
async fn a_panel_without_home_keeps_its_dashboard(app: Application) {
    let body = schema(&app, &user("admin").await, "").await;
    assert_eq!(pages(&body), ["", "a"]);
    assert!(body.get("redirect").is_none());
}

#[test]
fn panel_check_refuses_home_with_dashboard_widgets() {
    let panel = || {
        Panel::<User>::make("admin")
            .access(can_use_panel)
            .custom_page(page("a"))
    };
    panel().home(|_| "a").check().expect("a home without widgets");
    let widget = StatsWidget::make("today").stat(Stat::number("Count", |_| async { Ok(StatValue::new(1)) }));
    let error = panel().home(|_| "a").widget(widget).check().unwrap_err().to_string();
    assert!(error.contains("`home(..)` replaces the dashboard"), "{error}");
}
