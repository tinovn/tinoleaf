//! Security headers on every response under the panel path, errors of the framework included, and a
//! shell that runs under its own CSP (no inline script or style).

mod common;

use common::{TestRenderer, assert_security_headers, fixture, panel, user};
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

fn subpath_panel() -> Panel<common::User> {
    panel().path("/rust/admin").asset_prefix("/rust")
}

fn subpath_app() -> Application {
    common::configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(subpath_panel)).create()
}

fn demo_panel() -> Panel<common::User> {
    panel()
        .demo_login("Quản trị Shop", "admin@example.com", "tinoleaf-demo-2026")
        .demo_login("Người dùng không có quyền", "user@example.com", "tinoleaf-demo-2026")
}

fn demo_app() -> Application {
    common::configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(demo_panel)).create()
}

fn boot_of(html: &str) -> Value {
    let start = html.find("data-boot=\"").expect("data-boot") + "data-boot=\"".len();
    let end = start + html[start..].find('"').expect("end of data-boot");
    let raw = html[start..end]
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&");
    serde_json::from_str(&raw).expect("data-boot is JSON")
}

#[laravel::test(app = common::create)]
async fn the_shell_has_the_headers_no_inline_code_and_the_boot_data(app: Application) {
    let response = app.get("/admin/products").await;
    response
        .assert_ok()
        .assert_header_contains("content-type", "text/html")
        .assert_see("/vendor/tinoleaf/tinoleaf.js?id=")
        .assert_see("/vendor/tinoleaf/tinoleaf.css?id=")
        .assert_see("<title>Tiệm bánh Lá</title>");
    assert_security_headers(&response);
    let html = response.text();
    assert!(
        !html.contains("<script>") && !html.contains("<style"),
        "no inline script or style"
    );
    assert!(!html.contains(" style="), "no style attribute");
    assert_eq!(boot_of(&html), fixture("boot.shop"));
}

#[laravel::test(app = common::create)]
async fn the_bundle_is_served(app: Application) {
    app.get("/vendor/tinoleaf/tinoleaf.js")
        .await
        .assert_ok()
        .assert_header_contains("content-type", "javascript");
    app.get("/vendor/tinoleaf/tinoleaf.css")
        .await
        .assert_ok()
        .assert_header_contains("content-type", "css");
}

#[laravel::test(app = common::create)]
async fn json_and_every_error_have_the_headers(app: Application) {
    let admin = user("admin").await;
    let customer = user("customer").await;
    let json_get = |path: &'static str| app.get(path).header("accept", "application/json");
    let responses = [
        json_get("/admin/_me").acting_as(&admin).await,
        json_get("/admin/_me").await,
        json_get("/admin/_me").acting_as(&customer).await,
        json_get("/admin/_schema?page=nope").acting_as(&admin).await,
        json_get("/admin/_nothing").await,
        app.post("/admin/_login").json(json!({})).await,
        app.post("/admin/_logout")
            .header("sec-fetch-site", "cross-site")
            .header("accept", "application/json")
            .await,
    ];
    let statuses: Vec<u16> = responses.iter().map(|r| r.status().as_u16()).collect();
    assert_eq!(statuses, [200, 401, 403, 404, 404, 422, 403]);
    for response in &responses {
        assert_security_headers(response);
    }
}

#[laravel::test(app = common::create)]
async fn a_429_has_the_headers(app: Application) {
    for i in 0..20 {
        app.post("/admin/_login")
            .json(json!({ "email": format!("x{i}@example.com"), "password": "x" }))
            .await;
    }
    let response = app
        .post("/admin/_login")
        .json(json!({ "email": "y@example.com", "password": "x" }))
        .await;
    response.assert_status(429);
    assert_security_headers(&response);
}

#[laravel::test(app = common::create)]
async fn routes_outside_the_panel_are_left_alone(app: Application) {
    let response = app.get("/outside").await;
    response.assert_ok().assert_header_missing("content-security-policy");
    assert_ne!(
        response.header("x-frame-options"),
        Some("DENY"),
        "the app's own header stays"
    );
    assert_ne!(response.header("cache-control"), Some("no-store"));
}

#[laravel::test(app = common::create)]
async fn a_wrong_method_has_the_headers(app: Application) {
    let admin = user("admin").await;
    let responses = [
        app.put("/admin/_me")
            .header("accept", "application/json")
            .acting_as(&admin)
            .await,
        app.delete("/admin/_rows/products")
            .header("accept", "application/json")
            .acting_as(&admin)
            .await,
    ];
    for response in &responses {
        assert_eq!(response.status().as_u16(), 405);
        assert_security_headers(response);
    }
}

#[laravel::test(app = subpath_app)]
async fn the_shell_uses_asset_prefix_while_bundle_stays_at_root(app: Application) {
    let response = app.get("/rust/admin/login").await;
    response
        .assert_ok()
        .assert_header_contains("content-type", "text/html")
        .assert_see(r#"href="/rust/vendor/tinoleaf/tinoleaf.css?id="#)
        .assert_see(r#"src="/rust/vendor/tinoleaf/tinoleaf.js?id="#);
    assert_security_headers(&response);

    let html = response.text();
    assert!(
        !html.contains(r#"href="http"#) && !html.contains(r#"src="http"#),
        "prefixed assets should be root-relative: {html}"
    );
    assert_eq!(boot_of(&html)["panel"]["path"], "/rust/admin");

    app.get("/vendor/tinoleaf/tinoleaf.js")
        .await
        .assert_ok()
        .assert_header_contains("content-type", "javascript");
    app.get("/vendor/tinoleaf/tinoleaf.css")
        .await
        .assert_ok()
        .assert_header_contains("content-type", "css");
    app.get("/rust/vendor/tinoleaf/tinoleaf.js").await.assert_status(404);
}

#[laravel::test(app = demo_app)]
async fn the_shell_lists_demo_logins_only_when_the_panel_sets_them(app: Application) {
    let response = app.get("/admin/login").await;
    response.assert_ok();
    assert_eq!(
        boot_of(&response.text())["demo_logins"],
        fixture("boot.demo")["demo_logins"]
    );
}
