//! Search of `_rows`: "contains" on every searchable column, ignoring case and Vietnamese marks
//! across SQLite, PostgreSQL, and MySQL; `%`, `_` and `\` match only themselves; at most 100 characters.

mod common;

use common::{assert_schema, category, product, user};
use laravel::testing::prelude::*;
use serde_json::Value;

/// Percent-encodes every byte but the unreserved ones of RFC 3986.
fn encode(text: &str) -> String {
    text.bytes()
        .map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => (byte as char).to_string(),
            _ => format!("%{byte:02X}"),
        })
        .collect()
}

async fn names(app: &Application, user: &common::User, q: &str) -> Vec<String> {
    let response = app
        .get(format!("/admin/_rows/products?sort=name&q={}", encode(q)))
        .header("accept", "application/json")
        .acting_as(user)
        .await;
    response.assert_ok();
    response.json()["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["name"].as_str().unwrap().to_owned())
        .collect()
}

#[laravel::test(app = common::create)]
async fn search_ignores_marks_and_case(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    product("Bánh kem dâu", "BK-01", &cakes, None, true).await;
    product("Đồ uống đá", "DU-01", &cakes, None, true).await;
    product("Bánh mì", "BM-01", &cakes, None, true).await;
    assert_eq!(names(&app, &admin, "banh kem").await, ["Bánh kem dâu"]);
    assert_eq!(names(&app, &admin, "DO UONG").await, ["Đồ uống đá"]);
    assert_eq!(names(&app, &admin, "  bánh ").await, ["Bánh kem dâu", "Bánh mì"]);
    // Text stored decomposed (NFD) is found too.
    product("Ba\u{0301}nh bao", "BB-01", &cakes, None, true).await;
    assert_eq!(names(&app, &admin, "banh bao").await, ["Ba\u{0301}nh bao"]);
    // Every searchable column, joined by OR: `sku` here.
    assert_eq!(names(&app, &admin, "bm-0").await, ["Bánh mì"]);
}

#[laravel::test(app = common::create)]
async fn like_wildcards_match_only_themselves(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    product("Giảm 50% hôm nay", "S-1", &cakes, None, true).await;
    product("Giảm 50 hôm nay", "S-2", &cakes, None, true).await;
    product("Mã A_B", "S-3", &cakes, None, true).await;
    product("Mã AXB", "S-4", &cakes, None, true).await;
    product("Đường dẫn a\\b", "S-5", &cakes, None, true).await;
    assert_eq!(names(&app, &admin, "50%").await, ["Giảm 50% hôm nay"]);
    assert_eq!(names(&app, &admin, "a_b").await, ["Mã A_B"]);
    assert_eq!(names(&app, &admin, "a\\b").await, ["Đường dẫn a\\b"]);
}

#[laravel::test(app = common::create)]
async fn search_stays_inside_query_user(app: Application) {
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    product("Bánh kem dâu", "BK-01", &cakes, None, true).await;
    product("Bánh kem cam", "BK-02", &cakes, Some(&staff), true).await;
    assert_eq!(names(&app, &staff, "banh kem").await, ["Bánh kem cam"]);
}

#[laravel::test(app = common::create)]
async fn the_search_text_has_at_most_100_characters(app: Application) {
    let admin = user("admin").await;
    let longest = "ắ".repeat(100);
    assert!(names(&app, &admin, &longest).await.is_empty());
    let response = app
        .get(format!("/admin/_rows/products?q={}", encode(&"ắ".repeat(101))))
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    response.assert_status(422);
    assert_schema("ValidationError", &response.json());
    assert_eq!(
        response.json()["errors"]["q"][0],
        Value::from("Từ khóa tìm kiếm dài tối đa 100 ký tự.")
    );
}
