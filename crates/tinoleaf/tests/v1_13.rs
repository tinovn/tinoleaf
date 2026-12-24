//! Integration and startup check tests for schema v1.13 (`Panel::compact_topbar`, `Panel::login_hero`, `Panel::context_picker`).

mod common;

use std::fs;
use std::path::PathBuf;

use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::prelude::*;
use tinoleaf::{Profile, TinoleafServiceProvider};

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

fn app_with_v113_panels() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new()
        .panel(|| {
            Panel::make("admin")
                .path("/admin")
                .brand("Shop")
                .locale(Locale::Vi)
                .staff_area()
                .environment_label("Bản thử")
                .profile(Profile::new())
                .compact_topbar()
                .login_hero(
                    LoginHero::new("/images/shop-login-hero.svg")
                        .label("Không gian cửa hàng")
                        .title("Quản lý đơn hàng và hàng hoá tại một nơi.")
                        .text("Theo dõi doanh thu, tồn kho và đơn cần xử lý theo từng cửa hàng."),
                )
                .context_picker(ContextPicker::new("Cửa hàng làm việc", "/shop/working-store"))
                .access(can_use_panel)
                .resource::<CategoryResource>()
        })
        .panel(|| {
            Panel::make("hero-min")
                .path("/hero-min")
                .brand("Tối giản")
                .login_hero(LoginHero::new("/anh/dang-nhap.svg"))
                .access(can_use_panel)
                .resource::<CategoryResource>()
        })
        .panel(|| {
            Panel::make("plain")
                .path("/plain")
                .brand("Mặc định")
                .access(can_use_panel)
                .resource::<CategoryResource>()
        });
    configure_with(provider).create()
}

#[laravel::test(app = app_with_v113_panels)]
async fn v1_13_fields_match_boot_fixture_and_emit_in_page_and_omit_when_unset(app: Application) -> laravel::Result<()> {
    let admin = user("admin").await;

    // 1. Compact Shop panel Boot matches boot.shop-compact.json byte-semantically, and Page carries the same PanelInfo.
    let shell = app.get("/admin").await;
    shell.assert_ok();
    let boot = extract_boot_json(&shell.text());
    assert_schema("Boot", &boot);
    assert_eq!(boot, fixture("boot.shop-compact"));

    let page = app.get("/admin/_schema?page=").acting_as(&admin).await;
    page.assert_ok();
    let page_json = page.json();
    assert_schema("Page", &page_json);
    assert_eq!(page_json["panel"], boot["panel"]);

    // 2. Minimal LoginHero omits optional label/title/text in both Boot and Page.
    let min_shell = app.get("/hero-min").await;
    min_shell.assert_ok();
    let min_boot = extract_boot_json(&min_shell.text());
    assert_schema("Boot", &min_boot);
    assert_eq!(
        min_boot["panel"]["brand"]["login_hero"],
        json!({"image_url": "/anh/dang-nhap.svg"})
    );
    assert!(min_boot["panel"].get("compact_topbar").is_none());
    assert!(min_boot["panel"].get("context_picker").is_none());

    let min_page = app.get("/hero-min/_schema?page=").acting_as(&admin).await;
    min_page.assert_ok();
    assert_schema("Page", &min_page.json());
    assert_eq!(
        min_page.json()["panel"]["brand"]["login_hero"],
        json!({"image_url": "/anh/dang-nhap.svg"})
    );

    // 3. Plain panel omits all three new fields.
    let plain_shell = app.get("/plain").await;
    plain_shell.assert_ok();
    let plain_boot = extract_boot_json(&plain_shell.text());
    assert_schema("Boot", &plain_boot);
    assert!(plain_boot["panel"].get("compact_topbar").is_none());
    assert!(plain_boot["panel"].get("flush_tabs").is_none());
    assert!(plain_boot["panel"].get("context_picker").is_none());
    assert!(plain_boot["panel"]["brand"].get("login_hero").is_none());

    let plain_page = app.get("/plain/_schema?page=").acting_as(&admin).await;
    plain_page.assert_ok();
    assert_schema("Page", &plain_page.json());
    assert!(plain_page.json()["panel"].get("compact_topbar").is_none());
    assert!(plain_page.json()["panel"].get("context_picker").is_none());
    assert!(plain_page.json()["panel"]["brand"].get("login_hero").is_none());

    Ok(())
}

#[test]
fn panel_check_rejects_invalid_v1_13_configurations_and_accepts_bounds() {
    let base = || Panel::make("admin").access(can_use_panel);
    let url_2049 = format!("/{}", "a".repeat(2048));

    let bad_cases = [
        (
            base().login_scene().login_hero(LoginHero::new("/anh/dang-nhap.svg")),
            "cannot combine `.login_hero(..)` with `.login_scene()`",
        ),
        (
            base().login_hero(LoginHero::new("//evil.example/hero.svg")),
            "login_hero image_url",
        ),
        (
            base().login_hero(LoginHero::new("anh/hero.svg")),
            "login_hero image_url",
        ),
        (
            base().login_hero(LoginHero::new("/anh\\hero.svg")),
            "login_hero image_url",
        ),
        (
            base().login_hero(LoginHero::new("/anh/dang nhap.svg")),
            "login_hero image_url",
        ),
        (
            base().login_hero(LoginHero::new(url_2049.clone())),
            "login_hero image_url",
        ),
        (
            base().login_hero(LoginHero::new("/anh/hero.svg").label("   ")),
            "login_hero label must be 1 to 40 characters",
        ),
        (
            base().login_hero(LoginHero::new("/anh/hero.svg").label("đ".repeat(41))),
            "login_hero label must be 1 to 40 characters",
        ),
        (
            base().login_hero(LoginHero::new("/anh/hero.svg").title(" ")),
            "login_hero title must be empty (no title) or 1 to 120 characters",
        ),
        (
            base().login_hero(LoginHero::new("/anh/hero.svg").title("đ".repeat(121))),
            "login_hero title must be empty (no title) or 1 to 120 characters",
        ),
        (
            base().login_hero(LoginHero::new("/anh/hero.svg").text("\n")),
            "login_hero text must be empty (no text) or 1 to 240 characters",
        ),
        (
            base().login_hero(LoginHero::new("/anh/hero.svg").text("đ".repeat(241))),
            "login_hero text must be empty (no text) or 1 to 240 characters",
        ),
        (base().login_footer(Some(" ")), "login_footer must be `None`"),
        (
            base().login_footer(Some(&"đ".repeat(201))),
            "login_footer must be `None`",
        ),
        (
            base().context_picker(ContextPicker::new("  ", "/quan-ly/_don-vi")),
            "context_picker label must be 1 to 40 characters",
        ),
        (
            base().context_picker(ContextPicker::new("đ".repeat(41), "/quan-ly/_don-vi")),
            "context_picker label must be 1 to 40 characters",
        ),
        (
            base().context_picker(ContextPicker::new("Đơn vị làm việc", "https://evil.example/ctx")),
            "context_picker endpoint",
        ),
        (
            base().context_picker(ContextPicker::new("Đơn vị làm việc", url_2049)),
            "context_picker endpoint",
        ),
    ];

    for (panel, want) in bad_cases {
        let err = panel.check().expect_err("expected Panel::check to fail").to_string();
        assert!(err.contains(want), "got {err:?}, want substring {want:?}");
    }

    base()
        .compact_topbar()
        .login_hero(
            LoginHero::new("/anh/dang-nhap.svg")
                .label("đ".repeat(40))
                .title("đ".repeat(120))
                .text("đ".repeat(240)),
        )
        .context_picker(ContextPicker::new("đ".repeat(40), "/quan-ly/_don-vi-lam-viec"))
        .check()
        .expect("valid v1.13 panel at max character bounds must pass check()");
}

fn app_without_sign_in_texts() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .staff_area()
            .hide_staff_badge()
            .single_locale()
            .login_hero(LoginHero::new("/anh/hero.svg").title("").text(""))
            .login_footer(None)
            .access(can_use_panel)
            .resource::<CategoryResource>()
    });
    configure_with(provider).create()
}

/// `schema/v1` 1.22: the panel may drop the default line and the default hero copy, not only replace them.
#[laravel::test(app = app_without_sign_in_texts)]
async fn boot_says_which_sign_in_texts_are_dropped(app: Application) {
    let boot = extract_boot_json(&app.get("/admin/login").await.text());
    assert_schema("Boot", &boot);
    let brand = &boot["panel"]["brand"];
    assert_eq!(brand["login_footer"], "");
    assert_eq!(
        brand["login_hero"],
        json!({ "image_url": "/anh/hero.svg", "title": "", "text": "" })
    );
    assert_eq!(boot["panel"]["area"], "staff");
    assert_eq!(boot["panel"]["hide_staff_badge"], true);
    assert_eq!(boot["panel"]["single_locale"], true);
}
