//! Several panels of one user type: each checks its own `access(..)`, and a page lists only the panels its
//! user may open.

mod common;

use common::{TestRenderer, User, assert_schema, panel, user};
use laravel::testing::prelude::*;
use serde_json::json;
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

fn is_admin(user: &User) -> bool {
    user.role == "admin"
}

fn anyone(_: &User) -> bool {
    true
}

/// The shop panel for admins only.
fn admin() -> Panel<User> {
    panel().access(is_admin)
}

/// The warehouse for every user.
fn warehouse() -> Panel<User> {
    Panel::make("warehouse")
        .brand("Bếp & Kho")
        .brand_color("#1a40a0")
        .access(anyone)
}

fn create() -> Application {
    common::configure_with(
        TinoleafServiceProvider::<TestRenderer>::new()
            .panel(admin)
            .panel(warehouse),
    )
    .create()
}

#[laravel::test(app = create)]
async fn each_panel_checks_its_own_access_and_lists_the_panels_its_user_may_open(app: Application) {
    let owner = user("admin").await;
    let response = app
        .get("/admin/_schema")
        .header("accept", "application/json")
        .acting_as(&owner)
        .await;
    response.assert_ok();
    let page = response.json();
    assert_schema("Page", &page);
    assert_eq!(
        page["panels"],
        json!([
            {"id": "admin", "name": "Tiệm bánh Lá", "path": "/admin", "current": true},
            {"id": "warehouse", "name": "Bếp & Kho", "path": "/warehouse"},
        ])
    );
    let response = app
        .get("/warehouse/_schema")
        .header("accept", "application/json")
        .acting_as(&owner)
        .await;
    response.assert_ok();
    assert_eq!(response.json()["panel"]["brand"]["color"], "#1a40a0");
    assert_eq!(
        response.json()["panels"],
        json!([
            {"id": "admin", "name": "Tiệm bánh Lá", "path": "/admin"},
            {"id": "warehouse", "name": "Bếp & Kho", "path": "/warehouse", "current": true},
        ])
    );

    // A clerk opens only the warehouse: no picker there, and the shop panel stays closed and unnamed.
    let clerk = user("staff").await;
    let response = app
        .get("/warehouse/_schema")
        .header("accept", "application/json")
        .acting_as(&clerk)
        .await;
    response.assert_ok();
    assert!(response.json().get("panels").is_none(), "{}", response.json());
    for path in ["/admin/_schema", "/admin/_me"] {
        app.get(path)
            .header("accept", "application/json")
            .acting_as(&clerk)
            .await
            .assert_status(403);
    }
    app.get("/warehouse/_me")
        .header("accept", "application/json")
        .acting_as(&clerk)
        .await
        .assert_ok();
}

#[laravel::test(app = common::create)]
async fn one_panel_lists_no_panels(app: Application) {
    let admin = user("admin").await;
    let response = app
        .get("/admin/_schema")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    response.assert_ok();
    assert!(response.json().get("panels").is_none(), "{}", response.json());
}
