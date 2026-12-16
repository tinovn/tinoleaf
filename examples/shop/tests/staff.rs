//! The staff table: only the owner sees it and locks or unlocks an account. A locked account is signed out
//! everywhere at once and cannot sign in until it is unlocked; nobody locks their own account. The account
//! menu shows the role, and the profile page is on when the panel is not a public demo.

mod support;

use app::models::User;
use laravel::model::create;
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use serde_json::json;
use support::{admin, assert_schema};

async fn staff(role: &str) -> User {
    create!(User::factory() { is_admin: true, role }).await.unwrap()
}

async fn lock(app: &Application, owner: &User, staff: &User, reason: &str) -> TestResponse {
    app.post("/admin/_action/staff/lock")
        .header("accept", "application/json")
        .acting_as(owner)
        .json(json!({ "key": staff.id.to_string(), "data": { "reason": reason } }))
        .await
}

#[laravel::test]
async fn only_the_owner_sees_the_staff_table(app: Application) {
    let owner = staff("owner").await;
    let manager = staff("manager").await;
    let rows = app
        .get("/admin/_rows/staff")
        .header("accept", "application/json")
        .acting_as(&owner)
        .await;
    rows.assert_ok();
    assert_schema("Rows", &rows);
    assert_eq!(rows.json()["data"].as_array().unwrap().len(), 2);

    for user in [&manager, &admin().await] {
        app.get("/admin/_rows/staff")
            .header("accept", "application/json")
            .acting_as(user)
            .await
            .assert_status(403);
    }
    let me = app
        .get("/admin/_me")
        .header("accept", "application/json")
        .acting_as(&owner)
        .await;
    assert_schema("Me", &me);
    assert_eq!(me.json()["roles"], "Chủ cửa hàng");
}

#[laravel::test]
async fn a_locked_account_is_signed_out_and_cannot_sign_in_until_unlocked(app: Application) {
    let owner = staff("owner").await;
    let manager = staff("manager").await;
    let signed_in = app
        .post("/admin/_login")
        .json(json!({ "email": manager.email, "password": "password" }))
        .await;
    signed_in.assert_status(204);

    // A reason is required, and nobody locks their own account.
    lock(&app, &owner, &manager, "").await.assert_status(422);
    lock(&app, &owner, &owner, "Thử tự khoá chính mình")
        .await
        .assert_status(403);
    // Only the owner locks.
    lock(&app, &manager, &owner, "Quản lý thử khoá chủ cửa hàng")
        .await
        .assert_status(403);

    let locked = lock(&app, &owner, &manager, "Nghỉ việc từ hôm nay").await;
    locked.assert_ok();
    assert_schema("ActionResult", &locked);
    let status = app
        .get("/admin/_me")
        .header("accept", "application/json")
        .with_cookies_from(&signed_in)
        .await
        .status();
    assert!(
        matches!(status.as_u16(), 401 | 403),
        "open session after the lock: {status}"
    );
    app.post("/admin/_login")
        .json(json!({ "email": manager.email, "password": "password" }))
        .await
        .assert_status(422);
    let row = app
        .get("/admin/_rows/staff")
        .header("accept", "application/json")
        .acting_as(&owner)
        .await
        .json();
    let locked_row = row["data"]
        .as_array()
        .unwrap()
        .iter()
        .find(|item| item["email"] == manager.email.as_str())
        .unwrap()
        .clone();
    assert_eq!(locked_row["lock_reason"], "Nghỉ việc từ hôm nay");
    assert_eq!(locked_row["_can"]["actions"]["lock"], false);
    assert_eq!(locked_row["_can"]["actions"]["unlock"], true);

    app.post("/admin/_action/staff/unlock")
        .header("accept", "application/json")
        .acting_as(&owner)
        .json(json!({ "key": manager.id.to_string() }))
        .await
        .assert_ok();
    app.post("/admin/_login")
        .json(json!({ "email": manager.email, "password": "password" }))
        .await
        .assert_status(204);
}

#[laravel::test]
async fn the_profile_page_is_on(app: Application) {
    let owner = staff("owner").await;
    let page = app
        .get("/admin/_schema?page=profile")
        .header("accept", "application/json")
        .acting_as(&owner)
        .await;
    page.assert_ok();
    assert_schema("Page", &page);
    assert_eq!(page.json()["page"]["kind"], "profile");
    assert_eq!(page.json()["profile"]["two_factor"], true);
    assert_eq!(page.json()["panel"]["area"], "staff");
}
