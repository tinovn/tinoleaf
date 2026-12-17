//! Integration tests for schema v1.11 / `Panel::login_scene` in `Boot` (HTML shell) and `Page` (`_schema`).

mod common;

use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

use common::{CategoryResource, TestRenderer, assert_schema, can_use_panel, configure_with, user};

fn extract_boot_json(html: &str) -> Value {
    let marker = "data-boot=\"";
    let start = html.find(marker).expect("data-boot attribute") + marker.len();
    let end = html[start..].find('"').expect("closing quote for data-boot");
    let escaped = &html[start..start + end];
    let unescaped = escaped
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&");
    serde_json::from_str(&unescaped).expect("valid Boot JSON")
}

fn app_with_login_scene() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new()
        .panel(|| {
            Panel::make("branded")
                .path("/branded")
                .brand("Tiệm bánh Lá")
                .logo_url("/images/logo.svg")
                .chrome_color("#134e4a")
                .login_scene()
                .access(can_use_panel)
                .resource::<CategoryResource>()
        })
        .panel(|| {
            Panel::make("plain")
                .path("/plain")
                .brand("Logo mặc định")
                .logo_url("/images/logo.svg")
                .access(can_use_panel)
                .resource::<CategoryResource>()
        })
        .panel(|| {
            Panel::make("scene-only")
                .path("/scene-only")
                .brand("Chỉ hình lá")
                .login_scene()
                .access(can_use_panel)
                .resource::<CategoryResource>()
        });
    configure_with(provider).create()
}

#[laravel::test(app = app_with_login_scene)]
async fn login_scene_appears_in_boot_and_page_and_is_absent_when_unset(app: Application) -> laravel::Result<()> {
    let admin = user("admin").await;

    // Panel with logo_url + login_scene emits login_scene: true in both Boot and Page.
    let branded_shell = app.get("/branded").await;
    branded_shell.assert_ok();
    let branded_boot = extract_boot_json(&branded_shell.text());
    assert_schema("Boot", &branded_boot);
    assert_eq!(branded_boot["panel"]["brand"]["logo_url"], json!("/images/logo.svg"));
    assert_eq!(branded_boot["panel"]["brand"]["chrome_color"], json!("#134e4a"));
    assert_eq!(branded_boot["panel"]["brand"]["login_scene"], json!(true));

    let branded_page = app.get("/branded/_schema?page=").acting_as(&admin).await;
    branded_page.assert_ok();
    assert_schema("Page", &branded_page.json());
    assert_eq!(
        branded_page.json()["panel"]["brand"]["logo_url"],
        json!("/images/logo.svg")
    );
    assert_eq!(branded_page.json()["panel"]["brand"]["login_scene"], json!(true));

    // Panel without login_scene omits the key in both Boot and Page.
    let plain_shell = app.get("/plain").await;
    plain_shell.assert_ok();
    let plain_boot = extract_boot_json(&plain_shell.text());
    assert_schema("Boot", &plain_boot);
    assert_eq!(plain_boot["panel"]["brand"]["logo_url"], json!("/images/logo.svg"));
    assert!(plain_boot["panel"]["brand"].get("login_scene").is_none());

    let plain_page = app.get("/plain/_schema?page=").acting_as(&admin).await;
    plain_page.assert_ok();
    assert_schema("Page", &plain_page.json());
    assert!(plain_page.json()["panel"]["brand"].get("login_scene").is_none());

    // Panel with login_scene and no logo_url boots cleanly and still emits login_scene: true.
    let scene_only_shell = app.get("/scene-only").await;
    scene_only_shell.assert_ok();
    let scene_only_boot = extract_boot_json(&scene_only_shell.text());
    assert_schema("Boot", &scene_only_boot);
    assert!(scene_only_boot["panel"]["brand"].get("logo_url").is_none());
    assert_eq!(scene_only_boot["panel"]["brand"]["login_scene"], json!(true));

    let scene_only_page = app.get("/scene-only/_schema?page=").acting_as(&admin).await;
    scene_only_page.assert_ok();
    assert_schema("Page", &scene_only_page.json());
    assert_eq!(scene_only_page.json()["panel"]["brand"]["login_scene"], json!(true));

    Ok(())
}
