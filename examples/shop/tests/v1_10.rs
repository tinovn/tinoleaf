//! Shop integration tests covering all Tinoleaf 0.2.4 / schema v1.10 features:
//! 1. Warehouse panel `chrome_color("#134e4a")` in `Boot` and `Page` (admin panel omits it).
//! 2. Product page header link action `view-category` ("Xem danh mục") -> `{base}/categories/{category_id}/edit`, `POST _action` returns `404`.
//! 3. Order row link action `view-customer` ("Xem khách hàng", `new_tab`) -> `{base}/customers/{customer_id}`; hidden on guest orders; `POST _action` returns `404`.
//! 4. Customer `orders` relation `hidden_on_edit().allow_on_view()`: absent on edit, writable on view.
//! 5. Product `tags` relation `empty_state` + `empty_action("Xem danh sách nhãn", {base}/tags)` on edit and view pages.

mod support;

use app::models::{Customer, Order, OrderStatus, Product, User};
use app::seeders;
use laravel::Application;
use laravel::model::create;
use laravel::storage;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use support::{admin, assert_schema, category, product};

fn subpath_app() -> Application {
    app::testing::configure()
        .with_envs([("ADMIN_PATH", "/rust/admin")])
        .create()
}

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

#[laravel::test]
async fn shop_warehouse_chrome_color_appears_in_boot_and_page(app: Application) -> laravel::Result<()> {
    let staff = create!(User::factory() { is_warehouse: true }).await?;
    let boss = admin().await;

    let shell = app.get("/warehouse").await;
    shell.assert_ok();
    let boot = extract_boot_json(&shell.text());
    assert_eq!(boot["panel"]["brand"]["color"], json!("#0f766e"));
    assert_eq!(boot["panel"]["brand"]["chrome_color"], json!("#134e4a"));

    let page = app.get("/warehouse/_schema?page=").acting_as(&staff).await;
    page.assert_ok();
    assert_schema("Page", &page);
    assert_eq!(page.json()["panel"]["brand"]["color"], json!("#0f766e"));
    assert_eq!(page.json()["panel"]["brand"]["chrome_color"], json!("#134e4a"));

    // Admin panel keeps default frame (no chrome_color).
    let admin_page = app.get("/admin/_schema?page=").acting_as(&boss).await;
    admin_page.assert_ok();
    assert_schema("Page", &admin_page);
    assert!(admin_page.json()["panel"]["brand"].get("chrome_color").is_none());

    Ok(())
}

#[laravel::test]
async fn shop_link_actions_hidden_relation_and_empty_action_work(app: Application) -> laravel::Result<()> {
    let _disk = storage::manager().fake("local").unwrap();
    app.seed(seeders::database).await;
    let boss = admin().await;

    // 1. Product edit & view pages expose `view-category` link action + `tags` relation `empty_state.action`.
    let cakes = category("Bánh thử", "banh-thu").await;
    let untagged = product(&cakes, "Bánh chưa nhãn", "TEST-UNTAGGED", 120_000).await;

    for suffix in ["/edit", ""] {
        let page = app
            .get(format!("/admin/_schema?page=products/{}{suffix}", untagged.id))
            .acting_as(&boss)
            .await;
        page.assert_ok();
        assert_schema("Page", &page);

        let view_cat = page.json()["actions"]
            .as_array()
            .unwrap()
            .iter()
            .find(|a| a["name"] == "view-category")
            .expect("view-category link action")
            .clone();
        assert_eq!(view_cat["label"], json!("Xem danh mục"));
        assert_eq!(view_cat["icon"], json!("tag"));
        assert_eq!(view_cat["link"], json!(true));
        assert!(view_cat.get("new_tab").is_none());
        assert_eq!(view_cat["url"], json!(format!("/admin/categories/{}/edit", cakes.id)));

        let tags_rel = page.json()["relations"]
            .as_array()
            .unwrap()
            .iter()
            .find(|r| r["name"] == "tags")
            .expect("tags relation")
            .clone();
        assert_eq!(
            tags_rel["table"]["empty_state"],
            json!({
                "title": "Sản phẩm chưa có nhãn",
                "description": "Gắn nhãn để lọc sản phẩm nhanh hơn.",
                "action": {
                    "label": "Xem danh sách nhãn",
                    "url": "/admin/tags"
                }
            })
        );
    }

    // Seeded catalog already includes products without tags.
    let mut untagged_seeded = 0usize;
    for p in Product::query().get().await? {
        if p.tags().query().count().await? == 0 {
            untagged_seeded += 1;
        }
    }
    assert!(untagged_seeded > 0, "expected seeded products without tags");

    // POST _action to product link action returns 404.
    app.post("/admin/_action/products/view-category")
        .acting_as(&boss)
        .json(json!({ "key": untagged.id.to_string() }))
        .await
        .assert_status(404);

    // 2. Order list exposes `view-customer` row link action (`new_tab: true`); rows with customer carry `_action_urls`, guest rows hide it.
    let order_schema = app.get("/admin/_schema?page=orders").acting_as(&boss).await;
    order_schema.assert_ok();
    assert_schema("Page", &order_schema);
    let view_cust = order_schema.json()["table"]["actions"]
        .as_array()
        .unwrap()
        .iter()
        .find(|a| a["name"] == "view-customer")
        .expect("view-customer row link action")
        .clone();
    assert_eq!(view_cust["label"], json!("Xem khách hàng"));
    assert_eq!(view_cust["icon"], json!("user"));
    assert_eq!(view_cust["link"], json!(true));
    assert_eq!(view_cust["new_tab"], json!(true));
    assert!(view_cust.get("url").is_none());

    let customer = create!(Customer::factory() { name: "Khách thử 1.10" }).await?;
    let with_cust = create!(Order {
        code: "DH-V110-CUST",
        customer_id: Some(customer.id),
        items_count: 1u32,
        total: 200_000i64,
        status: OrderStatus::New,
        placed_at: laravel::now(),
    })
    .await?;
    let guest_order = create!(Order {
        code: "DH-V110-GUEST",
        customer_id: None::<u64>,
        items_count: 1u32,
        total: 150_000i64,
        status: OrderStatus::New,
        placed_at: laravel::now(),
    })
    .await?;

    let rows = app
        .get("/admin/_rows/orders?q=DH-V110&per_page=10")
        .acting_as(&boss)
        .await;
    rows.assert_ok();
    assert_schema("Rows", &rows);
    let list = rows.json()["data"].as_array().unwrap().clone();
    let row_cust = list
        .iter()
        .find(|r| r["_key"] == json!(with_cust.id.to_string()))
        .expect("customer order row");
    assert_eq!(row_cust["_can"]["actions"]["view-customer"], json!(true));
    assert_eq!(
        row_cust["_action_urls"]["view-customer"],
        json!(format!("/admin/customers/{}", customer.id))
    );

    let row_guest = list
        .iter()
        .find(|r| r["_key"] == json!(guest_order.id.to_string()))
        .expect("guest order row");
    assert_eq!(row_guest["_can"]["actions"]["view-customer"], json!(false));
    assert!(row_guest.get("_action_urls").is_none());

    // POST _action to order row link action returns 404.
    app.post("/admin/_action/orders/view-customer")
        .acting_as(&boss)
        .json(json!({ "key": with_cust.id.to_string() }))
        .await
        .assert_status(404);

    // 3. Customer orders relation is hidden on edit and writable on view.
    let cust_edit = app
        .get(format!("/admin/_schema?page=customers/{}/edit", customer.id))
        .acting_as(&boss)
        .await;
    cust_edit.assert_ok();
    assert_schema("Page", &cust_edit);
    assert!(cust_edit.json().get("relations").is_none());

    let cust_view = app
        .get(format!("/admin/_schema?page=customers/{}", customer.id))
        .acting_as(&boss)
        .await;
    cust_view.assert_ok();
    assert_schema("Page", &cust_view);
    let orders_rel = &cust_view.json()["relations"][0];
    assert_eq!(orders_rel["name"], json!("orders"));
    assert_eq!(orders_rel["can"]["create"], json!(true));

    Ok(())
}

#[laravel::test(app = subpath_app)]
async fn shop_v110_urls_follow_configured_admin_path(app: Application) -> laravel::Result<()> {
    let boss = admin().await;
    let cakes = category("Bánh subpath", "banh-subpath").await;
    let item = product(&cakes, "Bánh subpath", "SUB-001", 100_000).await;
    let customer = create!(Customer::factory() { name: "Khách subpath" }).await?;
    let order = create!(Order {
        code: "DH-SUB-01",
        customer_id: Some(customer.id),
        items_count: 1u32,
        total: 100_000i64,
        status: OrderStatus::New,
        placed_at: laravel::now(),
    })
    .await?;

    let prod_edit = app
        .get(format!("/rust/admin/_schema?page=products/{}/edit", item.id))
        .acting_as(&boss)
        .await;
    prod_edit.assert_ok();
    assert_schema("Page", &prod_edit);
    let view_cat = prod_edit.json()["actions"]
        .as_array()
        .unwrap()
        .iter()
        .find(|a| a["name"] == "view-category")
        .expect("view-category")
        .clone();
    assert_eq!(
        view_cat["url"],
        json!(format!("/rust/admin/categories/{}/edit", cakes.id))
    );
    let tags_rel = prod_edit.json()["relations"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["name"] == "tags")
        .expect("tags relation")
        .clone();
    assert_eq!(
        tags_rel["table"]["empty_state"]["action"]["url"],
        json!("/rust/admin/tags")
    );

    let order_rows = app.get("/rust/admin/_rows/orders?q=DH-SUB-01").acting_as(&boss).await;
    order_rows.assert_ok();
    assert_schema("Rows", &order_rows);
    let row = &order_rows.json()["data"][0];
    assert_eq!(row["_key"], json!(order.id.to_string()));
    assert_eq!(
        row["_action_urls"]["view-customer"],
        json!(format!("/rust/admin/customers/{}", customer.id))
    );

    Ok(())
}
