//! Shop integration tests covering all Tinoleaf 0.2.3 / schema v1.9 features:
//! 1. Dependent options (`show_if_group` / `show_if_value`) inside `Product::option_groups` Repeater + seeded `BK-0142`.
//! 2. Page link on `OrderResource` `code` column (`_urls.code` -> `/admin/orders/{id}`, CSV stays plain text).
//! 3. Download link on `ProductResource` infolist ("Tải ảnh gốc" -> `/admin/_files/products/{id}/image_path`).

mod support;

use app::models::{Order, Product};
use app::seeders;
use laravel::storage;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use support::{admin, assert_schema, shopper};

#[laravel::test]
async fn shop_product_dependent_options_seed_post_options_and_save_work(app: Application) -> laravel::Result<()> {
    let _disk = storage::manager().fake("local").unwrap();
    app.seed(seeders::database).await;
    let boss = admin().await;
    let user = shopper().await;

    // 1. Product edit schema exposes `show_if_group` and `show_if_value` with `options_from_server` and `depends_on`.
    let cake = Product::query()
        .filter(Product::sku.eq("BK-0142"))
        .first()
        .await?
        .expect("seeded BK-0142");
    let schema = app
        .get(format!("/admin/_schema?page=products/{}/edit", cake.id))
        .acting_as(&boss)
        .await;
    schema.assert_ok();
    assert_schema("Page", &schema);

    let tabs = schema.json()["form"]["tabs"].as_array().unwrap().clone();
    let option_groups_field = tabs[1]["sections"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|s| s["fields"].as_array().unwrap().iter())
        .find(|f| f["name"] == "option_groups")
        .expect("option_groups repeater field")
        .clone();
    let sub_fields = option_groups_field["fields"].as_array().unwrap();
    let show_if_group = sub_fields
        .iter()
        .find(|f| f["name"] == "show_if_group")
        .expect("show_if_group");
    assert_eq!(show_if_group["options_from_server"], json!(true));
    assert!(show_if_group.get("options").is_none());

    let show_if_value = sub_fields
        .iter()
        .find(|f| f["name"] == "show_if_value")
        .expect("show_if_value");
    assert_eq!(show_if_value["options_from_server"], json!(true));
    assert_eq!(show_if_value["depends_on"], json!(["show_if_group"]));
    assert_eq!(
        show_if_value["visible_when"],
        json!({ "field": "show_if_group", "op": "filled" })
    );

    // 2. Seeder sets group 2 (`g_2`) of BK-0142 to `show_if_group: "g_1"`, `show_if_value: "v_2"`.
    let groups = cake.option_groups.clone().expect("seeded option_groups");
    assert_eq!(groups[1]["code"], json!("g_2"));
    assert_eq!(groups[1]["show_if_group"], json!("g_1"));
    assert_eq!(groups[1]["show_if_value"], json!("v_2"));

    // 3. POST _options for `show_if_group` lists ONLY groups strictly before `item_index[0]`.
    let group_opts = app
        .post("/admin/_options/products/option_groups.show_if_group")
        .acting_as(&boss)
        .json(json!({
            "record": cake.id.to_string(),
            "form": { "option_groups": groups },
            "item": groups[1],
            "item_index": [1]
        }))
        .await;
    group_opts.assert_ok();
    assert_schema("Options", &group_opts);
    assert_eq!(
        group_opts.json()["data"],
        json!([{ "value": "g_1", "label": "Kích cỡ" }])
    );

    // Non-admin is forbidden before callback runs.
    app.post("/admin/_options/products/option_groups.show_if_group")
        .acting_as(&user)
        .json(json!({ "form": {} }))
        .await
        .assert_status(403);

    // 4. POST _options for `show_if_value` lists values of selected preceding group and folds Vietnamese `q`.
    let value_opts = app
        .post("/admin/_options/products/option_groups.show_if_value")
        .acting_as(&boss)
        .json(json!({
            "record": cake.id.to_string(),
            "form": { "option_groups": groups },
            "item": groups[1],
            "item_index": [1],
            "q": "20 cm"
        }))
        .await;
    value_opts.assert_ok();
    assert_schema("Options", &value_opts);
    assert_eq!(
        value_opts.json()["data"],
        json!([{ "value": "v_2", "label": "M (20 cm)" }])
    );

    // 5. Save re-validation: selecting a group AFTER index 1 (`g_3`) or an invalid value (`v_99`) returns 422.
    let mut bad_group = groups.clone();
    bad_group[1]["show_if_group"] = json!("g_3");
    bad_group[1]["show_if_value"] = json!("v_4");
    let refused_group = app
        .patch(format!("/admin/_records/products/{}", cake.id))
        .acting_as(&boss)
        .json(json!({ "option_groups": bad_group }))
        .await;
    refused_group.assert_status(422);
    assert!(
        refused_group.json()["errors"]["option_groups.1.show_if_group"].is_array(),
        "{}",
        refused_group.json()
    );

    let mut bad_val = groups.clone();
    bad_val[1]["show_if_value"] = json!("v_99");
    let refused_val = app
        .patch(format!("/admin/_records/products/{}", cake.id))
        .acting_as(&boss)
        .json(json!({ "option_groups": bad_val }))
        .await;
    refused_val.assert_status(422);
    assert!(
        refused_val.json()["errors"]["option_groups.1.show_if_value"].is_array(),
        "{}",
        refused_val.json()
    );

    // Valid update (`show_if_value: "v_3"`) saves cleanly.
    let mut good_groups = groups.clone();
    good_groups[1]["show_if_value"] = json!("v_3");
    app.patch(format!("/admin/_records/products/{}", cake.id))
        .acting_as(&boss)
        .json(json!({ "option_groups": good_groups }))
        .await
        .assert_ok();
    let reloaded = Product::find(cake.id).await?.unwrap();
    assert_eq!(reloaded.option_groups.unwrap()[1]["show_if_value"], json!("v_3"));

    Ok(())
}

#[laravel::test]
async fn shop_order_code_link_and_product_download_entry_work(app: Application) -> laravel::Result<()> {
    let _disk = storage::manager().fake("local").unwrap();
    app.seed(seeders::database).await;
    let boss = admin().await;

    // 1. Order list schema sets `link: "page"` on `code`, `_rows` returns `_urls.code`, CSV stays plain text.
    let order_schema = app.get("/admin/_schema?page=orders").acting_as(&boss).await;
    order_schema.assert_ok();
    assert_schema("Page", &order_schema);
    let code_col = order_schema.json()["table"]["columns"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["name"] == "code")
        .expect("order code column")
        .clone();
    assert_eq!(code_col["link"], json!("page"));

    let order_rows = app.get("/admin/_rows/orders?per_page=10").acting_as(&boss).await;
    order_rows.assert_ok();
    assert_schema("Rows", &order_rows);
    let first_row = &order_rows.json()["data"][0];
    let first_key = first_row["_key"].as_str().unwrap().to_owned();
    assert_eq!(first_row["_urls"]["code"], json!(format!("/admin/orders/{first_key}")));

    let order_count = Order::query().count().await?;
    assert!(order_count > 0);
    let csv = app.get("/admin/_export/orders").acting_as(&boss).await;
    csv.assert_ok();
    assert!(!csv.text().contains("/admin/orders/"), "CSV must not include URLs");

    // 2. Product view schema sets `link: "download"` on "Tải ảnh gốc"; seeded image has `_urls`, product without image omits `_urls`.
    let with_image = Product::query()
        .filter(Product::sku.eq("BK-0142"))
        .first()
        .await?
        .expect("BK-0142");
    let without_image = Product::query()
        .filter(Product::sku.eq("BK-0036"))
        .first()
        .await?
        .expect("BK-0036");

    let view_schema = app
        .get(format!("/admin/_schema?page=products/{}", with_image.id))
        .acting_as(&boss)
        .await;
    view_schema.assert_ok();
    assert_schema("Page", &view_schema);
    let download_entry: Value = view_schema.json()["infolist"]["sections"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|s| s["entries"].as_array().unwrap().iter())
        .find(|e| e["type"] == "text" && e["name"] == "image_path")
        .expect("product download entry")
        .clone();
    assert_eq!(download_entry["label"], json!("Tải ảnh gốc"));
    assert_eq!(download_entry["link"], json!("download"));

    let info_with = app
        .get(format!("/admin/_infolist/products/{}", with_image.id))
        .acting_as(&boss)
        .await;
    info_with.assert_ok();
    assert_schema("InfolistRecord", &info_with);
    let expected_dl = format!("/admin/_files/products/{}/image_path", with_image.id);
    assert_eq!(info_with.json()["_urls"]["image_path"], json!(expected_dl));

    // Downloading the target URL serves the seeded image bytes.
    let file = app.get(&expected_dl).acting_as(&boss).await;
    file.assert_ok();
    file.assert_header("content-type", "image/webp");

    let info_without = app
        .get(format!("/admin/_infolist/products/{}", without_image.id))
        .acting_as(&boss)
        .await;
    info_without.assert_ok();
    assert_schema("InfolistRecord", &info_without);
    assert!(info_without.json().get("_urls").is_none());

    Ok(())
}
