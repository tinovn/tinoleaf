//! Trung tâm thông báo của Shop: thao tác đơn hàng gửi thông báo cho mọi quản trị viên với `href`
//! theo `ADMIN_PATH`, và `seed_demo_notifications` chạy lặp không nhân đôi thông báo.

mod support;

use app::console::demo_notifications::seed_demo_notifications;
use app::models::{Order, OrderStatus};
use laravel::Application;
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::json;
use support::{admin, assert_schema, shopper};

fn subpath_app() -> Application {
    app::testing::configure()
        .with_envs([("ADMIN_PATH", "/rust/admin")])
        .create()
}

#[laravel::test]
async fn confirming_and_cancelling_an_order_notify_every_admin(app: Application) {
    let first_admin = admin().await;
    let second_admin = admin().await;
    let _shopper = shopper().await;

    let order = create!(Order::factory() {
        code: "10501",
        status: OrderStatus::New,
    })
    .await
    .unwrap();

    for boss in [&first_admin, &second_admin] {
        let before = app
            .get("/admin/_notifications")
            .header("accept", "application/json")
            .acting_as(boss)
            .await;
        before.assert_ok();
        assert_schema("NotificationsListResponse", &before);
        assert_eq!(before.json()["unread_count"], 0);
    }

    let confirmed = app
        .post("/admin/_action/orders/confirm-order")
        .header("accept", "application/json")
        .acting_as(&first_admin)
        .json(json!({ "key": order.id.to_string() }))
        .await;
    confirmed.assert_ok();
    assert_schema("ActionResult", &confirmed);

    let expected_href = format!("/admin/orders/{}", order.id);
    for boss in [&first_admin, &second_admin] {
        let inbox = app
            .get("/admin/_notifications")
            .header("accept", "application/json")
            .acting_as(boss)
            .await;
        inbox.assert_ok();
        assert_schema("NotificationsListResponse", &inbox);
        let body = inbox.json();
        assert_eq!(body["unread_count"], 1);
        assert_eq!(body["items"][0]["title"], "Đơn #10501 đã chuyển sang Đang giao");
        assert_eq!(body["items"][0]["href"], expected_href);
        assert_eq!(body["items"][0]["status"], "success");
    }

    let cancelled = app
        .post("/admin/_action/orders/cancel-order")
        .header("accept", "application/json")
        .acting_as(&second_admin)
        .json(json!({
            "key": order.id.to_string(),
            "data": { "reason": "Khách yêu cầu huỷ đơn trước khi giao", "restock": true },
        }))
        .await;
    cancelled.assert_ok();
    assert_schema("ActionResult", &cancelled);

    for boss in [&first_admin, &second_admin] {
        let inbox = app
            .get("/admin/_notifications")
            .header("accept", "application/json")
            .acting_as(boss)
            .await;
        inbox.assert_ok();
        let body = inbox.json();
        assert_eq!(body["unread_count"], 2);
        let items = body["items"].as_array().unwrap();
        assert!(
            items
                .iter()
                .any(|item| item["title"] == "Đơn #10501 đã huỷ" && item["href"] == expected_href),
            "{body:#}"
        );
    }
}

#[laravel::test(app = subpath_app)]
async fn order_notifications_follow_configured_admin_path(app: Application) {
    let boss = admin().await;
    let order = create!(Order::factory() {
        code: "10502",
        status: OrderStatus::New,
    })
    .await
    .unwrap();

    app.post("/rust/admin/_action/orders/confirm-order")
        .header("accept", "application/json")
        .acting_as(&boss)
        .json(json!({ "key": order.id.to_string() }))
        .await
        .assert_ok();

    let inbox = app
        .get("/rust/admin/_notifications")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    inbox.assert_ok();
    assert_eq!(
        inbox.json()["items"][0]["href"],
        format!("/rust/admin/orders/{}", order.id)
    );
}

#[laravel::test]
async fn seed_demo_notifications_is_idempotent(app: Application) {
    let boss = admin().await;
    let latest = create!(Order::factory() {
        code: "10509",
        status: OrderStatus::New,
    })
    .await
    .unwrap();

    seed_demo_notifications(&boss).await.unwrap();
    seed_demo_notifications(&boss).await.unwrap();

    let inbox = app
        .get("/admin/_notifications")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    inbox.assert_ok();
    assert_schema("NotificationsListResponse", &inbox);
    let body = inbox.json();
    let items = body["items"].as_array().unwrap();
    // Không có API công khai đánh dấu đã đọc trong thư viện Tinoleaf nên chỉ tạo 2 thông báo chưa đọc.
    assert_eq!(items.len(), 2);
    assert_eq!(body["unread_count"], 2);
    assert!(
        items
            .iter()
            .any(|item| item["href"] == format!("/admin/orders/{}", latest.id)),
        "{body:#}"
    );
}
