//! Shop integration tests covering all Tinoleaf 0.2.2 / schema v1.8 features:
//! 1. `Repeater` (`Product::option_groups`): seeded locked groups/values, auto-assigned `g_`/`v_` codes, lock protection.
//! 2. `visible_when` (`Product::hidden_reason` shown only when `is_visible == false`).
//! 3. `Table::reorderable` (`CategoryResource` by `Category::position`).
//! 4. `RelationManager::has_many` reorder + `before_reorder` (`Category -> products`: hidden after visible).
//! 5. `ActionOutcome::fill_form` (`draft-description` page header action on `ProductResource`).

mod support;

use app::models::{Category, Product};
use app::seeders;
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use support::{admin, assert_schema, category};

#[laravel::test]
async fn shop_repeater_option_groups_codes_and_hidden_reason_work(app: Application) {
    let boss = admin().await;
    let cakes = category("Bánh kem", "banh-kem").await;

    // 1. Product create schema exposes `option_groups` repeater and `hidden_reason` visible_when.
    let schema = app.get("/admin/_schema?page=products/create").acting_as(&boss).await;
    schema.assert_ok();
    assert_schema("Page", &schema);
    let tabs = schema.json()["form"]["tabs"].as_array().unwrap().clone();
    let tab2_fields: Vec<Value> = tabs[1]["sections"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|s| s["fields"].as_array().unwrap().iter().cloned())
        .collect();
    let option_groups_field = tab2_fields
        .iter()
        .find(|f| f["name"] == "option_groups")
        .expect("option_groups repeater field");
    assert_eq!(option_groups_field["type"], "repeater");
    assert_eq!(option_groups_field["item_key"], "code");
    assert_eq!(option_groups_field["lock_field"], "locked");
    assert_eq!(option_groups_field["reorderable"], true);
    let hidden_reason_field = tab2_fields
        .iter()
        .find(|f| f["name"] == "hidden_reason")
        .expect("hidden_reason field");
    assert_eq!(
        hidden_reason_field["visible_when"],
        json!({ "field": "is_visible", "op": "eq", "value": false })
    );

    // 2. Create visible product: `hidden_reason` is dropped (null); new `option_groups` get auto codes `g_1`/`v_1`/`v_2`.
    let created = app
        .post("/admin/_records/products")
        .acting_as(&boss)
        .json(json!({
            "name": "Bánh kem nhãn v18",
            "sku": "BK-V18-01",
            "price": 380_000,
            "category_id": cakes.id,
            "is_visible": true,
            "hidden_reason": "Bị bỏ vì đang hiện",
            "option_groups": [
                {
                    "code": "client_fake",
                    "locked": true,
                    "name": "Kích cỡ",
                    "display": "buttons",
                    "values": [
                        { "label": "S" },
                        { "label": "M" }
                    ]
                }
            ]
        }))
        .await;
    created.assert_status(201);
    let id = created.json()["key"].as_str().unwrap().to_owned();
    let prod = Product::query()
        .filter(Product::sku.eq("BK-V18-01"))
        .first()
        .await
        .unwrap()
        .unwrap();
    assert_eq!(prod.hidden_reason, None);
    let groups = prod.option_groups.as_ref().unwrap().as_array().unwrap();
    assert_eq!(groups[0]["code"], json!("g_1"));
    assert_eq!(groups[0]["locked"], json!(false));
    assert_eq!(groups[0]["values"][0]["code"], json!("v_1"));
    assert_eq!(groups[0]["values"][1]["code"], json!("v_2"));

    // 3. Hide product with reason -> saves `hidden_reason`; append a second option group -> gets `g_2`/`v_3`.
    app.patch(format!("/admin/_records/products/{id}"))
        .acting_as(&boss)
        .json(json!({
            "is_visible": false,
            "hidden_reason": "Hết dâu tươi trong tuần này.",
            "option_groups": [
                {
                    "code": "g_1",
                    "name": "Kích cỡ",
                    "display": "buttons",
                    "values": [
                        { "code": "v_1", "label": "S" },
                        { "code": "v_2", "label": "M" },
                        { "label": "L" }
                    ]
                },
                {
                    "name": "Màu sắc",
                    "display": "swatch",
                    "swatch_note": "Màu tự nhiên"
                }
            ]
        }))
        .await
        .assert_ok();
    let updated = Product::find(prod.id).await.unwrap().unwrap();
    assert!(!updated.is_visible);
    assert_eq!(updated.hidden_reason.as_deref(), Some("Hết dâu tươi trong tuần này."));
    let groups2 = updated.option_groups.as_ref().unwrap().as_array().unwrap();
    assert_eq!(groups2[0]["values"][2]["code"], json!("v_3"));
    assert_eq!(groups2[1]["code"], json!("g_2"));

    // 4. Draft description action returns `fill_form` with `description` referencing product & category names.
    let draft = app
        .post("/admin/_action/products/draft-description")
        .acting_as(&boss)
        .json(json!({ "key": id }))
        .await;
    draft.assert_ok();
    assert_schema("ActionResult", &draft);
    let desc = draft.json()["fill_form"]["description"].as_str().unwrap().to_owned();
    assert!(desc.contains("Bánh kem nhãn v18"), "{desc}");
    assert!(desc.contains("Bánh kem"), "{desc}");
}

#[laravel::test]
async fn shop_category_and_relation_reorder_enforce_order_and_business_rule(app: Application) {
    let boss = admin().await;
    let c1 = create!(Category {
        name: "Bánh kem",
        slug: "banh-kem",
        position: 1,
    })
    .await
    .unwrap();
    let c2 = create!(Category {
        name: "Bánh mì",
        slug: "banh-mi",
        position: 2,
    })
    .await
    .unwrap();
    let c3 = create!(Category {
        name: "Đồ uống",
        slug: "do-uong",
        position: 3,
    })
    .await
    .unwrap();

    // Category list schema has `reorderable: true` and `_reorder` reorders `_rows`.
    let cat_schema = app.get("/admin/_schema?page=categories").acting_as(&boss).await;
    cat_schema.assert_ok();
    assert_schema("Page", &cat_schema);
    assert_eq!(cat_schema.json()["table"]["reorderable"], json!(true));

    app.post("/admin/_records/categories/_reorder")
        .acting_as(&boss)
        .json(json!({ "keys": [c3.id.to_string(), c1.id.to_string(), c2.id.to_string()] }))
        .await
        .assert_status(204);

    let rows = app.get("/admin/_rows/categories").acting_as(&boss).await;
    rows.assert_ok();
    let got_keys: Vec<String> = rows.json()["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["_key"].as_str().unwrap().to_owned())
        .collect();
    assert_eq!(got_keys, vec![c3.id.to_string(), c1.id.to_string(), c2.id.to_string()]);

    // Category -> products `has_many` relation reorder + `before_reorder` rule (hidden after visible).
    let p_vis1 = create!(Product {
        category: &c1,
        name: "Bánh A",
        sku: "ORD-A",
        price: 100_000i64,
        is_visible: true,
        position: 1,
    })
    .await
    .unwrap();
    let p_vis2 = create!(Product {
        category: &c1,
        name: "Bánh B",
        sku: "ORD-B",
        price: 120_000i64,
        is_visible: true,
        position: 2,
    })
    .await
    .unwrap();
    let p_hid = create!(Product {
        category: &c1,
        name: "Bánh ẩn",
        sku: "ORD-H",
        price: 90_000i64,
        is_visible: false,
        position: 3,
    })
    .await
    .unwrap();

    // Placing hidden product before a visible product is refused with 422.
    let refused = app
        .post(format!("/admin/_relations/categories/{}/products/_reorder", c1.id))
        .acting_as(&boss)
        .json(json!({ "keys": [p_hid.id.to_string(), p_vis1.id.to_string(), p_vis2.id.to_string()] }))
        .await;
    refused.assert_status(422);
    assert_eq!(
        refused.json()["errors"]["keys"][0],
        json!("Sản phẩm đang ẩn phải đứng sau sản phẩm đang hiện.")
    );
    assert_eq!(Product::find(p_vis1.id).await.unwrap().unwrap().position, 1);

    // Valid reorder: visible products first (`p_vis2`, `p_vis1`), hidden last (`p_hid`).
    app.post(format!("/admin/_relations/categories/{}/products/_reorder", c1.id))
        .acting_as(&boss)
        .json(json!({ "keys": [p_vis2.id.to_string(), p_vis1.id.to_string(), p_hid.id.to_string()] }))
        .await
        .assert_status(204);

    let rel_rows = app
        .get(format!("/admin/_relations/categories/{}/products/_rows", c1.id))
        .acting_as(&boss)
        .await;
    rel_rows.assert_ok();
    let rel_keys: Vec<String> = rel_rows.json()["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["_key"].as_str().unwrap().to_owned())
        .collect();
    assert_eq!(
        rel_keys,
        vec![p_vis2.id.to_string(), p_vis1.id.to_string(), p_hid.id.to_string()]
    );
}

#[laravel::test]
async fn seeders_populate_v18_option_groups_positions_and_locked_protection(app: Application) -> laravel::Result<()> {
    app.seed(seeders::database).await;
    let boss = admin().await;

    let cake = Product::query()
        .filter(Product::sku.eq("BK-0142"))
        .first()
        .await?
        .expect("seeded BK-0142");
    let groups = cake
        .option_groups
        .as_ref()
        .expect("seeded option_groups")
        .as_array()
        .unwrap();
    assert_eq!(groups.len(), 3);
    assert_eq!(groups[0]["code"], json!("g_1"));
    assert_eq!(groups[0]["locked"], json!(true));
    assert_eq!(groups[0]["values"][0]["locked"], json!(true));

    // Trying to remove locked group `g_1` from seeded BK-0142 fails with 422.
    let del_locked = app
        .patch(format!("/admin/_records/products/{}", cake.id))
        .acting_as(&boss)
        .json(json!({
            "option_groups": [
                { "code": "g_2", "name": "Màu kem phủ", "display": "swatch", "swatch_note": "Tự nhiên" }
            ]
        }))
        .await;
    del_locked.assert_status(422);
    assert_eq!(
        del_locked.json()["errors"]["option_groups"][0],
        json!("Không xóa được «Kích cỡ» vì đã khóa.")
    );

    // Seeded categories have positions 1..=6.
    let cats = Category::query().order_by(Category::position.asc()).get().await?;
    let positions: Vec<i32> = cats.iter().map(|c| c.position).collect();
    assert_eq!(positions, vec![1, 2, 3, 4, 5, 6]);

    // Seeded hidden products carry `hidden_reason` and come after visible products in their category.
    let seasonal = cats.iter().find(|c| c.slug == "theo-mua").expect("theo-mua category");
    let seasonal_products = Product::query()
        .filter(Product::category_id.eq(seasonal.id))
        .filter(Product::deleted_at.is_null())
        .order_by(Product::position.asc())
        .get()
        .await?;
    let mut seen_hidden = false;
    for p in &seasonal_products {
        if !p.is_visible {
            seen_hidden = true;
            assert!(p.hidden_reason.as_deref().is_some_and(|r| !r.is_empty()));
        } else {
            assert!(!seen_hidden, "visible product {} placed after hidden", p.sku);
        }
    }

    Ok(())
}
