//! Shop integration tests covering all six Tinoleaf 0.2.1 / schema v1.7 features:
//! 1. `TextColumn::limit(40)` on warehouse preparing orders and pending-orders widget (rows keep full text).
//! 2. `disabled_when` on `Product::sale_price` when `Product::on_sale == false`.
//! 3. `JsonInput` & `JsonEntry` on `Product::specs` (create/read/update/422 invalid JSON/infolist).
//! 4. `TernaryFilter::default(true)` on `/warehouse/stock` and empty `filter[is_visible]=`.
//! 5. `TableWidget::query` on `/admin/_widgets/don-cho-xac-nhan` (only waiting orders).
//! 6. `Resource::HIDDEN_IN_NAVIGATION` on `TagResource` (hidden in sidebar, still accessible & gated).

mod support;

use app::models::{Order, OrderStatus, Product, User};
use app::seeders;
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use support::{admin, assert_schema, category, shopper};

async fn kitchen() -> User {
    create!(User::factory() { is_warehouse: true }).await.unwrap()
}

#[laravel::test]
async fn product_disabled_when_and_json_specs_work_in_shop(app: Application) {
    let boss = admin().await;
    let cakes = category("Bánh kem", "banh-kem").await;

    // 1. Form schema exposes disabled_when on sale_price and json field on specs.
    let form_schema = app.get("/admin/_schema?page=products/create").acting_as(&boss).await;
    form_schema.assert_ok();
    assert_schema("Page", &form_schema);
    let form_json = form_schema.json();
    let sale_price_field = form_json["form"]["tabs"][0]["sections"][0]["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|item| item["type"] == "fieldset")
        .unwrap()["fields"]
        .as_array()
        .unwrap()
        .iter()
        .find(|field| field["name"] == "sale_price")
        .expect("sale_price field in fieldset");
    assert_eq!(
        sale_price_field["disabled_when"],
        json!({ "field": "on_sale", "op": "eq", "value": false })
    );
    let specs_field = form_json["form"]["tabs"][1]["sections"][0]["fields"]
        .as_array()
        .unwrap()
        .iter()
        .find(|field| field["name"] == "specs")
        .expect("specs json field in tab 2");
    assert_eq!(specs_field["type"], "json");
    assert_eq!(specs_field["rows"], 8);

    // 2. Create with on_sale = false ignores submitted sale_price; invalid JSON specs returns 422.
    let bad_json = app
        .post("/admin/_records/products")
        .acting_as(&boss)
        .json(json!({
            "name": "Bánh JSON lỗi",
            "sku": "BK-V17-BAD",
            "price": 300_000,
            "category_id": cakes.id,
            "specs": "{broken",
        }))
        .await;
    bad_json.assert_status(422);
    assert_schema("ValidationError", &bad_json);
    assert!(bad_json.json()["errors"]["specs"].is_array());

    let created = app
        .post("/admin/_records/products")
        .acting_as(&boss)
        .json(json!({
            "name": "Bánh kem nhãn v17",
            "sku": "BK-V17-01",
            "price": 390_000,
            "category_id": cakes.id,
            "on_sale": false,
            "sale_price": 250_000,
            "specs": "{\"khoi_luong_g\":850,\"bao_quan\":\"Ngăn mát\"}",
        }))
        .await;
    created.assert_status(201);
    let id = created.json()["key"].as_str().unwrap().to_owned();

    let product = Product::query()
        .filter(Product::sku.eq("BK-V17-01"))
        .first()
        .await
        .unwrap()
        .unwrap();
    assert!(!product.on_sale);
    assert_eq!(product.sale_price, None, "sale_price ignored while on_sale is false");
    assert_eq!(
        product.specs,
        Some(json!({ "khoi_luong_g": 850, "bao_quan": "Ngăn mát" }))
    );

    // 3. Record and infolist return pretty-formatted 2-space indented JSON string.
    let record = app.get(format!("/admin/_records/products/{id}")).acting_as(&boss).await;
    record.assert_ok();
    assert_schema("Record", &record);
    let formatted_specs = record.json()["data"]["specs"].as_str().unwrap().to_owned();
    assert!(
        formatted_specs.contains("\n  \""),
        "expected pretty JSON: {formatted_specs}"
    );

    let view_schema = app
        .get(format!("/admin/_schema?page=products/{id}"))
        .acting_as(&boss)
        .await;
    view_schema.assert_ok();
    assert_schema("Page", &view_schema);
    let view_json = view_schema.json();
    let specs_entry = view_json["infolist"]["sections"][0]["entries"]
        .as_array()
        .unwrap()
        .iter()
        .find(|entry| entry["name"] == "specs")
        .expect("specs json entry on view page");
    assert_eq!(specs_entry["type"], "json");

    let infolist = app
        .get(format!("/admin/_infolist/products/{id}"))
        .acting_as(&boss)
        .await;
    infolist.assert_ok();
    assert_schema("InfolistRecord", &infolist);
    assert_eq!(infolist.json()["data"]["specs"], formatted_specs);

    // 4. Turning on_sale = true in the same PATCH unlocks sale_price so it saves;
    //    sending a new sale_price while turning on_sale = false keeps the stored sale_price.
    app.patch(format!("/admin/_records/products/{id}"))
        .acting_as(&boss)
        .json(json!({ "on_sale": true, "sale_price": 340_000 }))
        .await
        .assert_ok();
    let unlocked = Product::find(product.id).await.unwrap().unwrap();
    assert!(unlocked.on_sale);
    assert_eq!(unlocked.sale_price, Some(340_000));

    app.patch(format!("/admin/_records/products/{id}"))
        .acting_as(&boss)
        .json(json!({ "on_sale": false, "sale_price": 199_000 }))
        .await
        .assert_ok();
    let relocked = Product::find(product.id).await.unwrap().unwrap();
    assert!(!relocked.on_sale);
    assert_eq!(
        relocked.sale_price,
        Some(340_000),
        "sale_price keeps stored value when on_sale becomes false"
    );

    // Already off in DB: sending sale_price alone keeps stored sale_price untouched.
    app.patch(format!("/admin/_records/products/{id}"))
        .acting_as(&boss)
        .json(json!({ "sale_price": 123_000 }))
        .await
        .assert_ok();
    let still_locked = Product::find(product.id).await.unwrap().unwrap();
    assert_eq!(
        still_locked.sale_price,
        Some(340_000),
        "sale_price keeps stored value when on_sale is already false"
    );
}

#[laravel::test]
async fn pending_orders_widget_limit_filter_default_and_hidden_tags_work(app: Application) {
    let boss = admin().await;
    let staff = kitchen().await;
    let customer_user = shopper().await;

    let long_note = "Giao trước 17 giờ, gọi điện trước khi tới cổng chung cư toà B và viết chữ Chúc mừng sinh nhật.";
    create!(Order {
        code: "DH-WAIT-1",
        customer_id: None::<u64>,
        items_count: 2u32,
        total: 420_000i64,
        status: OrderStatus::New,
        note: Some(long_note),
        placed_at: laravel::now(),
    })
    .await
    .unwrap();
    create!(Order {
        code: "DH-PAID-1",
        customer_id: None::<u64>,
        items_count: 1u32,
        total: 180_000i64,
        status: OrderStatus::Paid,
        note: Some("Đơn đã thanh toán"),
        placed_at: laravel::now(),
    })
    .await
    .unwrap();

    // 1. TableWidget::query narrows /admin/_widgets/don-cho-xac-nhan to waiting orders only,
    //    and keeps full note text in row payload while schema declares limit: 40.
    let dash_schema = app.get("/admin/_schema?page=").acting_as(&boss).await;
    dash_schema.assert_ok();
    assert_schema("Page", &dash_schema);
    let pending_widget = dash_schema.json()["widgets"]
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["id"] == "don-cho-xac-nhan")
        .cloned()
        .expect("don-cho-xac-nhan widget");
    let note_col = pending_widget["columns"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["name"] == "note")
        .expect("note column on pending widget");
    assert_eq!(note_col["limit"], 40);

    let widget_data = app.get("/admin/_widgets/don-cho-xac-nhan").acting_as(&boss).await;
    widget_data.assert_ok();
    assert_schema("TableWidgetData", &widget_data);
    let rows = widget_data.json()["data"].as_array().unwrap().clone();
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["code"], "DH-WAIT-1");
    assert_eq!(rows[0]["note"], long_note);

    // 2. Warehouse preparing orders also declares limit: 40 and sends full note text.
    let wh_orders_schema = app.get("/warehouse/_schema?page=orders").acting_as(&staff).await;
    wh_orders_schema.assert_ok();
    assert_schema("Page", &wh_orders_schema);
    let wh_orders_json = wh_orders_schema.json();
    let wh_note_col = wh_orders_json["table"]["columns"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["name"] == "note")
        .expect("note column on warehouse orders");
    assert_eq!(wh_note_col["limit"], 40);

    let wh_orders_rows = app.get("/warehouse/_rows/orders").acting_as(&staff).await;
    wh_orders_rows.assert_ok();
    assert_eq!(wh_orders_rows.json()["data"][0]["note"], long_note);

    // 3. Warehouse stock declares default: true on is_visible TernaryFilter; empty filter returns all rows.
    let cakes = category("Bánh kem", "banh-kem").await;
    create!(Product {
        category: &cakes,
        name: "Bánh đang hiện",
        sku: "WH-VIS-1",
        price: 100_000i64,
        stock: 5,
        is_visible: true,
    })
    .await
    .unwrap();
    create!(Product {
        category: &cakes,
        name: "Bánh đang ẩn",
        sku: "WH-HID-1",
        price: 100_000i64,
        stock: 3,
        is_visible: false,
    })
    .await
    .unwrap();

    let stock_schema = app.get("/warehouse/_schema?page=stock").acting_as(&staff).await;
    stock_schema.assert_ok();
    assert_schema("Page", &stock_schema);
    let stock_json = stock_schema.json();
    let vis_filter = stock_json["table"]["filters"]
        .as_array()
        .unwrap()
        .iter()
        .find(|f| f["name"] == "is_visible")
        .expect("is_visible filter on warehouse stock");
    assert_eq!(vis_filter["default"], true);

    let unfiltered = app.get("/warehouse/_rows/stock").acting_as(&staff).await;
    unfiltered.assert_ok();
    assert_eq!(unfiltered.json()["total"], 2);
    let cleared = app
        .get("/warehouse/_rows/stock?filter[is_visible]=")
        .acting_as(&staff)
        .await;
    cleared.assert_ok();
    assert_eq!(cleared.json()["total"], 2);
    let only_visible = app
        .get("/warehouse/_rows/stock?filter[is_visible]=true")
        .acting_as(&staff)
        .await;
    only_visible.assert_ok();
    assert_eq!(only_visible.json()["total"], 1);

    // 4. TagResource is hidden in navigation, yet /admin/_schema?page=tags still obeys permissions.
    let nav_pages: Vec<String> = dash_schema.json()["navigation"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|group| group["items"].as_array().unwrap().iter())
        .filter_map(|item| item["page"].as_str().map(str::to_owned))
        .collect();
    assert!(
        !nav_pages.iter().any(|page| page == "tags"),
        "tags should be hidden from navigation: {nav_pages:?}"
    );
    let tags_schema = app.get("/admin/_schema?page=tags").acting_as(&boss).await;
    tags_schema.assert_ok();
    assert_schema("Page", &tags_schema);
    app.get("/admin/_schema?page=tags")
        .acting_as(&customer_user)
        .await
        .assert_status(403);
}

#[laravel::test]
async fn seeders_populate_v17_product_and_order_fields(app: Application) -> laravel::Result<()> {
    app.seed(seeders::database).await;

    let cake = Product::query()
        .filter(Product::sku.eq("BK-0142"))
        .first()
        .await?
        .expect("seeded BK-0142");
    assert!(cake.on_sale);
    assert_eq!(cake.sale_price, Some(370_000));
    assert_eq!(
        cake.specs
            .as_ref()
            .and_then(|v| v.get("duong_kinh_cm"))
            .and_then(Value::as_i64),
        Some(20)
    );

    let newest = Order::query()
        .filter(Order::code.eq("10482"))
        .first()
        .await?
        .expect("seeded order 10482");
    let note = newest.note.as_deref().expect("seeded order note");
    assert!(note.chars().count() > 40, "expected note > 40 chars: {note}");

    Ok(())
}
