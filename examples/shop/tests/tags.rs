//! A product's tags live in the `product_tag` join table: the product form reads and saves them, and
//! deleting a tag drops its joins.

mod support;

use app::models::{Product, Tag};
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::json;
use support::{admin, assert_schema, category, product};

async fn tag(name: &str) -> Tag {
    create!(Tag { name }).await.unwrap()
}

async fn joined(product: &Product) -> Vec<u64> {
    let mut keys: Vec<u64> = product
        .tags()
        .query()
        .get()
        .await
        .unwrap()
        .iter()
        .map(|tag| tag.id)
        .collect();
    keys.sort_unstable();
    keys
}

#[laravel::test]
async fn the_product_form_reads_and_saves_its_tags(app: Application) {
    let admin = admin().await;
    let cakes = category("Bánh kem", "banh-kem").await;
    let best = tag("Bán chạy").await;
    let new = tag("Mới").await;

    let created = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({
            "name": "Bánh kem dâu", "sku": "BK-0142", "price": 390_000, "category_id": cakes.id,
            "tag_ids": [best.id.to_string(), new.id.to_string()],
        }))
        .await;
    created.assert_status(201);
    let strawberry = Product::query()
        .filter(Product::sku.eq("BK-0142"))
        .first()
        .await
        .unwrap()
        .unwrap();
    assert_eq!(joined(&strawberry).await, vec![best.id, new.id]);

    let path = format!("/admin/_records/products/{}", strawberry.id);
    let record = app.get(&path).acting_as(&admin).await;
    record.assert_ok();
    assert_schema("Record", &record);
    assert_eq!(
        record.json()["multi_labels"]["tag_ids"][best.id.to_string()],
        "Bán chạy"
    );

    app.patch(&path)
        .acting_as(&admin)
        .json(json!({ "tag_ids": [new.id.to_string()] }))
        .await
        .assert_ok();
    assert_eq!(joined(&strawberry).await, vec![new.id]);

    let unknown = app
        .patch(&path)
        .acting_as(&admin)
        .json(json!({ "tag_ids": ["999999"] }))
        .await;
    unknown.assert_status(422);
    assert!(unknown.json()["errors"]["tag_ids"].is_array(), "{}", unknown.json());
    assert_eq!(joined(&strawberry).await, vec![new.id]);
}

#[laravel::test]
async fn deleting_a_tag_drops_its_joins(app: Application) {
    let admin = admin().await;
    let cakes = category("Bánh kem", "banh-kem").await;
    let strawberry = product(&cakes, "Bánh kem dâu", "BK-0142", 390_000).await;
    let best = tag("Bán chạy").await;
    strawberry.tags().attach(vec![best.id]).await.unwrap();

    app.delete(format!("/admin/_records/tags/{}", best.id))
        .acting_as(&admin)
        .await
        .assert_status(204);
    app.assert_database_count("product_tag", 0).await;
    assert!(Product::find(strawberry.id).await.unwrap().is_some());
}
