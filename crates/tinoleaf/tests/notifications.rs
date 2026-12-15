//! The panel's inbox: one user's notifications of one panel, newest first; nobody reads or marks
//! another user's, and one panel's never show in another; a panel without it answers 404.

mod common;

use common::{TestRenderer, User, assert_schema, panel, user};
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::notifications::PanelNotification;
use tinoleaf::prelude::*;

fn anyone(_: &User) -> bool {
    true
}

fn shop() -> Panel<User> {
    panel().database_notifications().notifications_poll_seconds(60)
}

fn warehouse() -> Panel<User> {
    Panel::make("warehouse").access(anyone).database_notifications()
}

fn create() -> Application {
    common::configure_with(
        TinoleafServiceProvider::<TestRenderer>::new()
            .panel(shop)
            .panel(warehouse),
    )
    .create()
}

async fn get(app: &Application, user: &User, path: &str) -> TestResponse {
    app.get(path).header("accept", "application/json").acting_as(user).await
}

async fn post(app: &Application, user: &User, path: &str) -> TestResponse {
    app.post(path)
        .header("accept", "application/json")
        .json(json!({}))
        .acting_as(user)
        .await
}

fn titles(response: &TestResponse) -> Vec<String> {
    response.json()["items"]
        .as_array()
        .expect("items")
        .iter()
        .map(|item| item["title"].as_str().unwrap_or_default().to_owned())
        .collect()
}

#[laravel::test(app = create)]
async fn a_user_reads_and_marks_only_their_own_notifications_of_this_panel(app: Application) {
    let owner = user("admin").await;
    let other = user("admin").await;
    PanelNotification::info("Cũ").send("admin", &owner).await.unwrap();
    PanelNotification::success("Đơn 10467 đã thanh toán")
        .body("Khách Bùi Bảo, 190.000 đ")
        .href("/admin/orders/10467/edit")
        .send("admin", &owner)
        .await
        .unwrap();
    PanelNotification::warning("Của người khác")
        .send("admin", &other)
        .await
        .unwrap();
    PanelNotification::danger("Của kho")
        .send("warehouse", &owner)
        .await
        .unwrap();

    let page = get(&app, &owner, "/admin/_schema").await;
    page.assert_ok();
    assert_eq!(
        page.json()["notifications"],
        json!({"unread_count": 2, "poll_seconds": 60})
    );
    // A record's view page carries the bell and the panel switcher too.
    let cakes = common::category("Bánh kem").await;
    let cake = common::product("Bánh kem dâu", "BK-0001", &cakes, Some(&owner), true).await;
    let view = get(&app, &owner, &format!("/admin/_schema?page=products/{}", cake.id)).await;
    view.assert_ok();
    assert_eq!(view.json()["page"]["kind"], "view", "{}", view.json());
    assert_eq!(
        view.json()["notifications"],
        json!({"unread_count": 2, "poll_seconds": 60})
    );
    assert_eq!(
        view.json()["panels"].as_array().map(Vec::len),
        Some(2),
        "{}",
        view.json()
    );

    let list = get(&app, &owner, "/admin/_notifications").await;
    list.assert_ok();
    assert_schema("NotificationsListResponse", &list.json());
    assert_eq!(list.json()["unread_count"], 2);
    let mut seen = titles(&list);
    seen.sort();
    assert_eq!(seen, ["Cũ", "Đơn 10467 đã thanh toán"]);
    let paid = list.json()["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|item| item["title"] == "Đơn 10467 đã thanh toán")
        .cloned()
        .unwrap();
    assert_eq!(paid["status"], "success");
    assert_eq!(paid["body"], "Khách Bùi Bảo, 190.000 đ");
    assert_eq!(paid["href"], "/admin/orders/10467/edit");
    assert_eq!(paid["read"], false);

    // Another user's notification is 404 and stays unread.
    let others = get(&app, &other, "/admin/_notifications").await.json();
    let others_id = others["items"][0]["id"].as_str().unwrap().to_owned();
    post(&app, &owner, &format!("/admin/_notifications/{others_id}/read"))
        .await
        .assert_status(404);
    assert_eq!(
        get(&app, &other, "/admin/_notifications").await.json()["unread_count"],
        1
    );
    // The warehouse's notification is not the shop's.
    let stock = get(&app, &owner, "/warehouse/_notifications").await.json();
    assert_eq!(stock["unread_count"], 1);
    let stock_id = stock["items"][0]["id"].as_str().unwrap().to_owned();
    post(&app, &owner, &format!("/admin/_notifications/{stock_id}/read"))
        .await
        .assert_status(404);
    post(&app, &owner, "/admin/_notifications/nope/read")
        .await
        .assert_status(404);

    let id = paid["id"].as_str().unwrap();
    let read = post(&app, &owner, &format!("/admin/_notifications/{id}/read")).await;
    read.assert_ok();
    assert_schema("NotificationsUnreadCount", &read.json());
    assert_eq!(read.json()["unread_count"], 1);
    let unread = get(&app, &owner, "/admin/_notifications?unread_only=true").await;
    assert_eq!(titles(&unread), ["Cũ"]);

    let all = post(&app, &owner, "/admin/_notifications/read-all").await;
    all.assert_ok();
    assert_eq!(all.json(), json!({"unread_count": 0}));
    assert_eq!(
        get(&app, &owner, "/warehouse/_notifications").await.json()["unread_count"],
        1
    );
    assert_eq!(
        get(&app, &other, "/admin/_notifications").await.json()["unread_count"],
        1
    );
}

#[laravel::test(app = create)]
async fn a_guest_gets_401(app: Application) {
    app.get("/admin/_notifications")
        .header("accept", "application/json")
        .await
        .assert_status(401);
}

#[laravel::test(app = common::create)]
async fn a_panel_without_notifications_answers_404(app: Application) {
    let admin = user("admin").await;
    get(&app, &admin, "/admin/_notifications").await.assert_status(404);
    post(&app, &admin, "/admin/_notifications/read-all")
        .await
        .assert_status(404);
    let page = get(&app, &admin, "/admin/_schema").await.json();
    assert_eq!(page.get("notifications"), None::<&Value>);
}

#[laravel::test(app = create)]
async fn a_notification_leads_only_inside_the_app(app: Application) {
    let owner = user("admin").await;
    for href in ["https://evil.example/phish", "//evil.example", "javascript:alert(1)"] {
        let error = PanelNotification::info("Xem")
            .href(href)
            .send("admin", &owner)
            .await
            .expect_err("an outside href is refused");
        assert!(error.to_string().contains("must be a path inside the app"), "{error}");
    }
    assert!(PanelNotification::info(" ").send("admin", &owner).await.is_err());
    assert_eq!(
        get(&app, &owner, "/admin/_notifications").await.json()["unread_count"],
        0
    );
}
