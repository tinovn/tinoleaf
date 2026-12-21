//! Shop integration tests for the `shift-ops` ("Vận hành ca") custom page (`kind = "custom"`, schema v1.14):
//! - Guest receives `401` and non-admin shopper receives `403` across schema, widget, table, form, and action endpoints
//!   (with `403` beating `422` even on empty body).
//! - Admin receives a valid `Page` (`kind = "custom"`), navigation badge count of `status = new` orders,
//!   `shift-summary` KPI figures, narrowed `urgent-orders` table rows, `ping-kitchen` header action result,
//!   and cache-backed `handover-note` `GET`/`PUT` persistence with `422` validation on invalid input.

mod support;

use app::models::{Customer, Order, OrderStatus, Product};
use laravel::model::create;
use laravel::testing::prelude::*;
use laravel::time::{Timestamp, civil};
use serde_json::{Value, json};
use support::{admin, assert_schema, assert_security_headers, category, shopper};

fn vn(month: i8, day: i8, hour: i8, minute: i8) -> Timestamp {
    civil::date(2026, month, day)
        .at(hour, minute, 0, 0)
        .in_tz("Asia/Ho_Chi_Minh")
        .unwrap()
        .timestamp()
}

#[laravel::test]
async fn shift_ops_custom_page_enforces_access_and_serves_widgets_table_form_and_action(
    app: Application,
) -> laravel::Result<()> {
    app.travel_to(vn(12, 22, 14, 0));

    let boss = admin().await;
    let guest_shopper = shopper().await;

    let cakes = category("Bánh ngọt", "banh-ngot").await;
    create!(Product {
        category: &cakes,
        name: "Bánh sừng bò",
        sku: "SB-01",
        price: 45_000_i64,
        stock: 4_i32,
    })
    .await?;
    create!(Product {
        category: &cakes,
        name: "Bánh mì bơ tỏi",
        sku: "BT-02",
        price: 35_000_i64,
        stock: 25_i32,
    })
    .await?;

    let lan = create!(Customer {
        name: "Nguyễn Thị Lan",
        email: "lan@example.vn",
        tier: "vip",
        created_at: vn(12, 20, 9, 0),
        updated_at: vn(12, 20, 9, 0),
    })
    .await?;

    create!(Order {
        code: "DH-9001",
        customer_id: Some(lan.id),
        items_count: 2_u32,
        total: 320_000_i64,
        status: OrderStatus::New,
        placed_at: vn(12, 22, 9, 30),
    })
    .await?;
    create!(Order {
        code: "DH-9002",
        customer_id: None::<u64>,
        items_count: 1_u32,
        total: 180_000_i64,
        status: OrderStatus::New,
        placed_at: vn(12, 21, 18, 0),
    })
    .await?;
    create!(Order {
        code: "DH-9003",
        customer_id: Some(lan.id),
        items_count: 3_u32,
        total: 450_000_i64,
        status: OrderStatus::Paid,
        placed_at: vn(12, 22, 11, 0),
    })
    .await?;

    // 1. Guests get 401 and shoppers get 403 everywhere (403 beats 422 on empty PUT/POST body).
    for path in [
        "/admin/_schema?page=shift-ops",
        "/admin/_widgets/shift-summary",
        "/admin/_pages/shift-ops/_tables/urgent-orders",
        "/admin/_pages/shift-ops/_forms/handover-note",
    ] {
        let g = app.get(path).header("accept", "application/json").await;
        g.assert_status(401);
        assert_schema("Error", &g);

        let s = app
            .get(path)
            .header("accept", "application/json")
            .acting_as(&guest_shopper)
            .await;
        s.assert_status(403);
        assert_schema("Error", &s);
    }

    app.put("/admin/_pages/shift-ops/_forms/handover-note")
        .acting_as(&guest_shopper)
        .json(json!({}))
        .await
        .assert_status(403);
    app.post("/admin/_pages/shift-ops/_actions/ping-kitchen")
        .acting_as(&guest_shopper)
        .json(json!({}))
        .await
        .assert_status(403);

    // 2. SPA HTML shell at /admin/shift-ops returns 200.
    let shell = app.get("/admin/shift-ops").await;
    shell.assert_ok();
    assert_security_headers(&shell);

    // 3. Schema page emits kind = "custom", 3 blocks, header action, and navigation badge = 2.
    let page_res = app
        .get("/admin/_schema?page=shift-ops")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    page_res.assert_ok();
    assert_schema("Page", &page_res);
    assert_security_headers(&page_res);
    let page_json = page_res.json();
    assert_eq!(page_json["page"]["kind"], json!("custom"));
    assert_eq!(page_json["page"]["title"], json!("Vận hành ca"));
    assert_eq!(
        page_json["description"],
        json!("Đơn cần xử lý ngay trong ca và sổ bàn giao giữa các ca trực.")
    );
    assert_eq!(page_json["actions"][0]["name"], json!("ping-kitchen"));
    assert_eq!(page_json["blocks"].as_array().unwrap().len(), 3);

    let sales_group = page_json["navigation"]
        .as_array()
        .unwrap()
        .iter()
        .find(|g| g["label"].as_str() == Some("Bán hàng"))
        .expect("Bán hàng group");
    let shift_nav = sales_group["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|item| item["page"].as_str() == Some("shift-ops"))
        .expect("shift-ops nav item");
    assert_eq!(shift_nav["badge"], json!(2));

    // 4. Widget `shift-summary`: 2 new orders, 1 low-stock product, today's revenue = 320k + 450k = 770k.
    let widget_res = app
        .get("/admin/_widgets/shift-summary")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    widget_res.assert_ok();
    assert_schema("StatsData", &widget_res);
    let stats = widget_res.json()["stats"].as_array().unwrap().clone();
    assert_eq!(stats.len(), 3);
    assert_eq!(stats[0]["value"], json!(2));
    assert_eq!(stats[1]["value"], json!(1));
    assert_eq!(stats[2]["value"], json!(770_000));

    // 5. Embedded PageTable `urgent-orders` narrows strictly to `status = new` orders (excluding DH-9003 Paid).
    let rows_res = app
        .get("/admin/_pages/shift-ops/_tables/urgent-orders")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    rows_res.assert_ok();
    assert_schema("Rows", &rows_res);
    let rows = rows_res.json()["data"].as_array().unwrap().clone();
    assert_eq!(rows.len(), 2);
    let codes: Vec<&str> = rows.iter().map(|r| r["code"].as_str().unwrap()).collect();
    assert!(codes.contains(&"DH-9001") && codes.contains(&"DH-9002"));
    let dh9001 = rows.iter().find(|r| r["code"] == "DH-9001").unwrap();
    assert_eq!(dh9001["customer.name"], json!("Nguyễn Thị Lan"));

    // 6. Header action `ping-kitchen` returns ActionResult toast.
    let action_res = app
        .post("/admin/_pages/shift-ops/_actions/ping-kitchen")
        .acting_as(&boss)
        .json(json!({}))
        .await;
    action_res.assert_ok();
    assert_schema("ActionResult", &action_res);
    assert_eq!(
        action_res.json()["notification"]["title"],
        json!("Đã gửi nhắc nhở tới quầy bếp")
    );

    // 7. Standalone PageForm `handover-note` defaults, rejects invalid payload with 422, and persists valid PUT in cache.
    let initial_form = app
        .get("/admin/_pages/shift-ops/_forms/handover-note")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    initial_form.assert_ok();
    assert_schema("Record", &initial_form);
    assert_eq!(initial_form.json()["data"], json!({ "shift": "morning", "note": "" }));

    let invalid_put = app
        .put("/admin/_pages/shift-ops/_forms/handover-note")
        .acting_as(&boss)
        .json(json!({ "shift": "invalid", "note": "" }))
        .await;
    invalid_put.assert_status(422);
    assert_schema("ValidationError", &invalid_put);

    let saved_put = app
        .put("/admin/_pages/shift-ops/_forms/handover-note")
        .acting_as(&boss)
        .json(json!({
            "shift": "evening",
            "note": "Đã kiểm kho lạnh và bàn giao cho ca tối.",
        }))
        .await;
    saved_put.assert_ok();
    assert_schema("ActionResult", &saved_put);
    assert_eq!(
        saved_put.json()["notification"]["title"],
        json!("Đã lưu sổ bàn giao ca")
    );

    let reloaded_form = app
        .get("/admin/_pages/shift-ops/_forms/handover-note")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    reloaded_form.assert_ok();
    assert_schema("Record", &reloaded_form);
    assert_eq!(
        reloaded_form.json()["data"],
        json!({
            "shift": "evening",
            "note": "Đã kiểm kho lạnh và bàn giao cho ca tối.",
        })
    );
    assert_eq!(reloaded_form.json()["can"]["update"], Value::Bool(true));

    Ok(())
}
