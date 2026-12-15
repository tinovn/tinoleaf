//! Ảnh sản phẩm trong Shop: tải PNG qua `_uploads`, lưu vào sản phẩm, hiện `media` trên
//! `_rows/products`, đọc lại qua `_files`, kiểm ảnh seeder và chặn quyền cho khách / người thường.

mod support;

use app::models::{Product, User};
use app::seeders;
use laravel::http::client::Attachment;
use laravel::model::create;
use laravel::storage;
use laravel::testing::prelude::*;
use serde_json::json;
use support::{admin, assert_schema, assert_security_headers, category};

/// Đầu tệp PNG hợp lệ kích thước `width` × `height`.
fn png_bytes(width: u32, height: u32) -> Vec<u8> {
    let mut bytes = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".to_vec();
    bytes.extend_from_slice(&width.to_be_bytes());
    bytes.extend_from_slice(&height.to_be_bytes());
    bytes.extend_from_slice(&[8, 6, 0, 0, 0, 0, 0, 0, 0]);
    bytes
}

#[laravel::test]
async fn an_admin_uploads_a_product_png_and_reads_it_from_rows_and_files(app: Application) {
    let disk = storage::manager().fake("local").unwrap();
    let boss = admin().await;
    let cakes = category("Bánh kem", "banh-kem").await;
    let png = png_bytes(256, 256);

    let staged = app
        .post("/admin/_uploads/products/image_path")
        .header("accept", "application/json")
        .attach("file", Attachment::from_data(png.clone(), "banh-dau.png"))
        .acting_as(&boss)
        .await;
    staged.assert_ok();
    assert_schema("FileItem", &staged);
    let upload_value = staged.json()["value"].as_str().unwrap().to_owned();
    assert!(upload_value.starts_with("upload:"), "{upload_value}");

    let created = app
        .post("/admin/_records/products")
        .header("accept", "application/json")
        .acting_as(&boss)
        .json(json!({
            "name": "Bánh kem việt quất mới",
            "sku": "BK-IMG-01",
            "price": 320_000,
            "category_id": cakes.id,
            "image_path": upload_value,
        }))
        .await;
    created.assert_status(201);
    assert_schema("Saved", &created);
    let key = created.json()["key"].as_str().unwrap().to_owned();

    let rows = app
        .get("/admin/_rows/products?q=BK-IMG-01")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    rows.assert_ok();
    assert_schema("Rows", &rows);
    let expected_url = format!("/admin/_files/products/{key}/image_path");
    assert_eq!(rows.json()["data"][0]["media"]["image_path"], expected_url);
    let stored_path = rows.json()["data"][0]["image_path"].as_str().unwrap().to_owned();
    assert!(
        stored_path.starts_with("products/") && stored_path.ends_with(".png"),
        "{stored_path}"
    );
    disk.assert_exists(&stored_path).await;

    let file = app.get(&expected_url).acting_as(&boss).await;
    file.assert_status(200);
    file.assert_header("content-type", "image/png");
    file.assert_header("x-content-type-options", "nosniff");
    file.assert_header_contains("content-security-policy", "sandbox");
    file.assert_header_contains("content-disposition", "inline");
    assert_eq!(file.text(), String::from_utf8_lossy(&png));

    let infolist = app
        .get(format!("/admin/_infolist/products/{key}"))
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    infolist.assert_ok();
    assert_schema("InfolistRecord", &infolist);
    assert_eq!(infolist.json()["data"]["image_path"], stored_path);

    // The image column comes first; the title is the product name, as on the list.
    for page in [format!("products/{key}"), format!("products/{key}/edit")] {
        let schema = app
            .get(format!("/admin/_schema?page={page}"))
            .header("accept", "application/json")
            .acting_as(&boss)
            .await;
        schema.assert_ok();
        assert_eq!(schema.json()["page"]["title"], "Bánh kem việt quất mới", "{page}");
    }
}

#[laravel::test]
async fn catalog_seeder_sets_readable_images_on_the_first_two_products(app: Application) {
    let disk = storage::manager().fake("local").unwrap();
    let boss = admin().await;
    app.seed(seeders::catalog).await;

    for (sku, expected_name) in [("BK-0142", "Bánh kem dâu 20 cm"), ("BK-0023", "Bánh kem socola 20 cm")] {
        let product = Product::query()
            .filter(Product::sku.eq(sku))
            .first()
            .await
            .unwrap()
            .expect("seeded product");
        assert_eq!(product.name, expected_name);
        let path = product.image_path.as_deref().expect("seeded image_path");
        assert!(path.starts_with("products/") && path.ends_with(".webp"), "{path}");
        disk.assert_exists(path).await;

        let url = format!("/admin/_files/products/{}/image_path", product.id);
        let file = app.get(&url).acting_as(&boss).await;
        file.assert_status(200);
        file.assert_header("content-type", "image/webp");
        file.assert_header("x-content-type-options", "nosniff");
        assert!(!file.text().is_empty(), "seeded image for {sku} must be non-empty");
    }

    let third = Product::query()
        .filter(Product::sku.eq("BK-0036"))
        .first()
        .await
        .unwrap()
        .expect("third seeded product");
    assert!(third.image_path.is_none());
}

#[laravel::test]
async fn non_admin_gets_403_and_guest_gets_401_on_product_files(app: Application) {
    let _disk = storage::manager().fake("local").unwrap();
    app.seed(seeders::catalog).await;

    let cake = Product::query()
        .filter(Product::sku.eq("BK-0142"))
        .first()
        .await
        .unwrap()
        .expect("seeded strawberry cake");
    let url = format!("/admin/_files/products/{}/image_path", cake.id);

    let guest = app.get(&url).header("accept", "application/json").await;
    guest.assert_status(401);
    assert_security_headers(&guest);

    let shopper = create!(User::factory() {
        email: "user@example.com",
        is_admin: false,
    })
    .await
    .unwrap();
    let forbidden = app
        .get(&url)
        .header("accept", "application/json")
        .acting_as(&shopper)
        .await;
    forbidden.assert_status(403);
    assert_security_headers(&forbidden);
}
