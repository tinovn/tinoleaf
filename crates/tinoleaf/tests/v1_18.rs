//! Integration and startup check tests for schema v1.18 (`Panel::appearance`, `Palette`, `PanelFont`, `Corners`).

mod common;

use std::fs;
use std::path::PathBuf;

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

fn fixture(name: &str) -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(format!("../../schema/v1/fixtures/{name}.json"));
    serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap()
}

fn app_with_v118_panels() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new()
        .panel(|| {
            Panel::make("admin")
                .path("/admin")
                .brand("Shop")
                .locale(Locale::Vi)
                .appearance(
                    Appearance::make()
                        .palette(Palette::Ocean)
                        .font(PanelFont::Nunito)
                        .corners(Corners::Soft)
                        .user_choice(),
                )
                .access(can_use_panel)
                .resource::<CategoryResource>()
        })
        .panel(|| {
            Panel::make("branded-choice")
                .path("/branded-choice")
                .brand("Bếp & Kho")
                .brand_color("#0f766e")
                .chrome_color("#134e4a")
                .appearance(
                    Appearance::make()
                        .font(PanelFont::Plex)
                        .corners(Corners::Round)
                        .user_choice(),
                )
                .access(can_use_panel)
                .resource::<CategoryResource>()
        })
        .panel(|| {
            Panel::make("plain")
                .path("/plain")
                .brand("Tiệm bánh Lá")
                .access(can_use_panel)
                .resource::<CategoryResource>()
        });
    configure_with(provider).create()
}

#[laravel::test(app = app_with_v118_panels)]
async fn v1_18_appearance_matches_fixture_and_omits_when_unset(app: Application) -> laravel::Result<()> {
    let admin = user("admin").await;

    // 1. Full appearance matches boot.shop-appearance.json and emits identically in Page.
    let shell = app.get("/admin").await;
    shell.assert_ok();
    let boot = extract_boot_json(&shell.text());
    assert_schema("Boot", &boot);
    assert_eq!(boot, fixture("boot.shop-appearance"));

    let page = app.get("/admin/_schema?page=").acting_as(&admin).await;
    page.assert_ok();
    let page_json = page.json();
    assert_schema("Page", &page_json);
    assert_eq!(page_json["panel"], boot["panel"]);

    // 2. brand_color + chrome_color with appearance (no palette) is allowed and omits palette.
    let branded_shell = app.get("/branded-choice").await;
    branded_shell.assert_ok();
    let branded_boot = extract_boot_json(&branded_shell.text());
    assert_schema("Boot", &branded_boot);
    assert_eq!(
        branded_boot["panel"]["appearance"],
        json!({"font": "plex", "corners": "round", "user_choice": true})
    );

    // 3. Plain panel without .appearance(..) omits appearance completely (Boot unchanged).
    let plain_shell = app.get("/plain").await;
    plain_shell.assert_ok();
    let plain_boot = extract_boot_json(&plain_shell.text());
    assert_schema("Boot", &plain_boot);
    assert!(plain_boot["panel"].get("appearance").is_none());

    let plain_page = app.get("/plain/_schema?page=").acting_as(&admin).await;
    plain_page.assert_ok();
    assert!(plain_page.json()["panel"].get("appearance").is_none());

    Ok(())
}

#[test]
fn v1_18_boot_check_rejects_palette_combined_with_brand_or_chrome_color() {
    let with_brand = Panel::<common::User>::make("admin")
        .brand_color("#1a40a0")
        .appearance(Appearance::make().palette(Palette::Ocean))
        .access(can_use_panel);
    let err = with_brand.check().unwrap_err().to_string();
    assert!(
        err.contains("cannot combine appearance palette with brand_color or chrome_color; remove one of them."),
        "unexpected error: {err}"
    );

    let with_chrome = Panel::<common::User>::make("admin")
        .chrome_color("#0f2a6e")
        .appearance(Appearance::make().palette(Palette::Slate))
        .access(can_use_panel);
    let err = with_chrome.check().unwrap_err().to_string();
    assert!(
        err.contains("cannot combine appearance palette with brand_color or chrome_color; remove one of them."),
        "unexpected error: {err}"
    );

    let without_palette = Panel::<common::User>::make("admin")
        .brand_color("#1a40a0")
        .chrome_color("#0f2a6e")
        .appearance(Appearance::make().font(PanelFont::Source).user_choice())
        .access(can_use_panel);
    assert!(without_palette.check().is_ok());
}
