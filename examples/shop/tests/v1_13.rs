//! Shop integration tests covering Tinoleaf 0.2.12 / schema v1.13:
//! - `/admin` enables `compact_topbar`, `login_hero` (`/login-hero.svg` with `prefers-reduced-motion`), and
//!   `context_picker` (`Cửa hàng làm việc` → `/shop/working-store`), while `/warehouse` omits all three.
//! - `GET /shop/working-store` and `PUT /shop/working-store` enforce admin access (`401`/`403`), persist
//!   the selected store (or `null` for all stores) in the session, and reject invalid values with `422`.

mod support;

use laravel::testing::prelude::*;
use serde_json::{Value, json};
use support::{admin, assert_schema, shopper};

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

#[laravel::test]
async fn shop_admin_enables_v113_shell_hero_and_working_store_picker(app: Application) -> laravel::Result<()> {
    let boss = admin().await;
    let guest_shopper = shopper().await;

    // 1. /admin Boot and Page emit compact_topbar, login_hero, and context_picker; /warehouse omits them.
    let admin_shell = app.get("/admin/login").await;
    admin_shell.assert_ok();
    let boot = boot_of(&admin_shell.text());
    assert_eq!(boot["panel"]["compact_topbar"], json!(true));
    assert_eq!(
        boot["panel"]["brand"]["login_hero"],
        json!({
            "image_url": "/login-hero.svg",
            "label": "Không gian cửa hàng",
            "title": "Quản lý đơn hàng và hàng hoá tại một nơi.",
            "text": "Theo dõi doanh thu, tồn kho và đơn cần xử lý theo từng cửa hàng.",
        })
    );
    assert_eq!(
        boot["panel"]["context_picker"],
        json!({
            "label": "Cửa hàng làm việc",
            "endpoint": "/shop/working-store",
        })
    );

    let admin_page = app.get("/admin/_schema?page=").acting_as(&boss).await;
    admin_page.assert_ok();
    assert_schema("Page", &admin_page);
    assert_eq!(admin_page.json()["panel"], boot["panel"]);

    let warehouse_shell = app.get("/warehouse/login").await;
    warehouse_shell.assert_ok();
    let wh_boot = boot_of(&warehouse_shell.text());
    assert!(wh_boot["panel"].get("compact_topbar").is_none());
    assert!(wh_boot["panel"]["brand"].get("login_hero").is_none());
    assert!(wh_boot["panel"].get("context_picker").is_none());

    // 2. /login-hero.svg is served as a neutral animated SVG with prefers-reduced-motion.
    let hero_svg = app.get("/login-hero.svg").await;
    hero_svg
        .assert_ok()
        .assert_header_contains("content-type", "image/svg+xml");
    let svg_text = hero_svg.text();
    assert!(svg_text.contains("<svg"));
    assert!(svg_text.contains("prefers-reduced-motion: reduce"));

    // 3. /shop/working-store enforces auth and admin policy, persists session selection, and returns 422 on invalid input.
    let unauth = app
        .get("/shop/working-store")
        .header("accept", "application/json")
        .await;
    unauth.assert_status(401);
    assert_schema("Error", &unauth);

    let forbidden = app
        .get("/shop/working-store")
        .header("accept", "application/json")
        .acting_as(&guest_shopper)
        .await;
    forbidden.assert_status(403);
    assert_schema("Error", &forbidden);

    let initial = app
        .get("/shop/working-store")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    initial.assert_ok();
    assert_schema("ContextChoices", &initial);
    let initial_json = initial.json();
    assert_eq!(initial_json["value"], Value::Null);
    assert_eq!(initial_json["all_label"], json!("Tất cả cửa hàng"));
    assert_eq!(initial_json["options"].as_array().unwrap().len(), 3);

    // Select store quan-1 and verify persistence across session cookies.
    let picked = app
        .put("/shop/working-store")
        .with_cookies_from(&initial)
        .acting_as(&boss)
        .json(json!({ "value": "quan-1" }))
        .await;
    picked.assert_status(204);

    let after_pick = app
        .get("/shop/working-store")
        .header("accept", "application/json")
        .with_cookies_from(&picked)
        .acting_as(&boss)
        .await;
    after_pick.assert_ok();
    assert_schema("ContextChoices", &after_pick);
    assert_eq!(after_pick.json()["value"], json!("quan-1"));

    // Invalid store values return 422 Error and preserve current selection.
    for bad in [json!({ "value": "khong-ton-tai" }), json!({ "value": 123 }), json!({})] {
        let res = app
            .put("/shop/working-store")
            .header("accept", "application/json")
            .with_cookies_from(&after_pick)
            .acting_as(&boss)
            .json(bad)
            .await;
        res.assert_status(422);
        assert_schema("Error", &res);
    }

    let still_quan1 = app
        .get("/shop/working-store")
        .header("accept", "application/json")
        .with_cookies_from(&after_pick)
        .acting_as(&boss)
        .await;
    still_quan1.assert_ok();
    assert_eq!(still_quan1.json()["value"], json!("quan-1"));

    // Reset back to null ("Tất cả cửa hàng").
    let cleared = app
        .put("/shop/working-store")
        .with_cookies_from(&still_quan1)
        .acting_as(&boss)
        .json(json!({ "value": null }))
        .await;
    cleared.assert_status(204);

    let after_clear = app
        .get("/shop/working-store")
        .header("accept", "application/json")
        .with_cookies_from(&cleared)
        .acting_as(&boss)
        .await;
    after_clear.assert_ok();
    assert_schema("ContextChoices", &after_clear);
    assert_eq!(after_clear.json()["value"], Value::Null);

    Ok(())
}
