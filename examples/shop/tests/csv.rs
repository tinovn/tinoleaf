//! CSV export and import on the Shop resources: filtered order export, customer/product export,
//! product template and atomic import, and panel access refusal for non-admins.

mod support;

use app::models::{Customer, Order, OrderStatus, Product};
use laravel::http::client::Attachment;
use laravel::model::create;
use laravel::testing::prelude::*;
use laravel::time::civil;
use serde_json::json;
use support::{admin, assert_schema, assert_security_headers, category, shopper};

async fn product_skus() -> Vec<String> {
    let mut skus: Vec<String> = Product::query()
        .get()
        .await
        .unwrap()
        .into_iter()
        .map(|product| product.sku)
        .collect();
    skus.sort();
    skus
}

#[laravel::test]
async fn an_admin_exports_filtered_paid_orders_as_utf8_bom_csv(app: Application) {
    let admin = admin().await;
    let lan = create!(Customer::factory() { name: "Lê Thị Lan" }).await.unwrap();
    let minh = create!(Customer::factory() { name: "Trần Minh" }).await.unwrap();
    let placed_paid = civil::date(2026, 12, 10)
        .at(9, 15, 0, 0)
        .in_tz("Asia/Ho_Chi_Minh")
        .unwrap()
        .timestamp();
    let placed_new = civil::date(2026, 12, 11)
        .at(14, 0, 0, 0)
        .in_tz("Asia/Ho_Chi_Minh")
        .unwrap()
        .timestamp();

    create!(Order {
        code: "DH-PAID-01",
        customer_id: Some(lan.id),
        items_count: 2u32,
        total: 450_000i64,
        status: OrderStatus::Paid,
        placed_at: placed_paid,
    })
    .await
    .unwrap();
    create!(Order {
        code: "DH-NEW-02",
        customer_id: Some(minh.id),
        items_count: 1u32,
        total: 120_000i64,
        status: OrderStatus::New,
        placed_at: placed_new,
    })
    .await
    .unwrap();
    create!(Order {
        code: "DH-CANCEL-03",
        customer_id: None::<u64>,
        items_count: 3u32,
        total: 890_000i64,
        status: OrderStatus::Cancel,
        placed_at: placed_new,
    })
    .await
    .unwrap();

    let response = app
        .get("/admin/_export/orders?filter[status]=paid")
        .acting_as(&admin)
        .await;
    response
        .assert_status(200)
        .assert_header("content-type", "text/csv; charset=utf-8")
        .assert_download("don-hang.csv");
    assert_security_headers(&response);

    let body = response.text();
    assert!(body.starts_with('\u{feff}'), "expected UTF-8 BOM at start of CSV");
    let lines: Vec<&str> = body.trim_start_matches('\u{feff}').split("\r\n").collect();
    assert_eq!(lines[0], "Đơn,Khách hàng,Số món,Tổng,Trạng thái,Lúc đặt,Ghi chú");
    assert_eq!(lines.len(), 3, "header + 1 paid order + trailing empty line: {lines:?}");
    assert!(lines[1].starts_with("DH-PAID-01,Lê Thị Lan,2,450000,Đã thanh toán,"));
    assert!(!body.contains("DH-NEW-02"));
    assert!(!body.contains("DH-CANCEL-03"));

    // Customers and products also expose their configured CSV filenames.
    // Customer CSV masks phone and id_card by default and reveals raw values only on ?unmasked=1 for admin.
    let mut lan = lan;
    laravel::model::update!(lan {
        phone: Some("0901234567".to_owned()),
        id_card: Some("079201001234".to_owned()),
    })
    .await
    .unwrap();

    let cust_masked = app.get("/admin/_export/customers").acting_as(&admin).await;
    cust_masked
        .assert_status(200)
        .assert_header("content-type", "text/csv; charset=utf-8")
        .assert_download("khach-hang.csv");
    let masked_csv = cust_masked.text();
    assert!(masked_csv.contains("090***4567"), "masked phone missing: {masked_csv}");
    assert!(
        masked_csv.contains("********1234"),
        "masked id_card missing: {masked_csv}"
    );
    assert!(!masked_csv.contains("0901234567"));
    assert!(!masked_csv.contains("079201001234"));

    let cust_unmasked = app.get("/admin/_export/customers?unmasked=1").acting_as(&admin).await;
    cust_unmasked
        .assert_status(200)
        .assert_header("content-type", "text/csv; charset=utf-8")
        .assert_download("khach-hang.csv");
    let unmasked_csv = cust_unmasked.text();
    assert!(unmasked_csv.contains("0901234567"), "raw phone missing: {unmasked_csv}");
    assert!(
        unmasked_csv.contains("079201001234"),
        "raw id_card missing: {unmasked_csv}"
    );
    app.get("/admin/_export/products")
        .acting_as(&admin)
        .await
        .assert_status(200)
        .assert_header("content-type", "text/csv; charset=utf-8")
        .assert_download("san-pham.csv");
}

#[laravel::test]
async fn an_admin_downloads_the_product_import_template(app: Application) {
    let admin = admin().await;

    let template = app.get("/admin/_import/products/template").acting_as(&admin).await;
    template
        .assert_status(200)
        .assert_header("content-type", "text/csv; charset=utf-8");
    assert_security_headers(&template);
    assert_eq!(template.text(), "\u{feff}Tên,SKU,ID danh mục,Giá bán (VND),Tồn kho\r\n");
}

#[laravel::test]
async fn an_admin_imports_products_atomically_with_row_errors_then_succeeds(app: Application) {
    let admin = admin().await;
    let cakes = category("Bánh kem", "banh-kem").await;

    let bad_csv = format!(
        "\u{feff}Tên,SKU,ID danh mục,Giá bán (VND),Tồn kho\r\n\
         Bánh kem dâu,CSV-01,{0},320000,15\r\n\
         ,CSV-02,{0},180000,8\r\n\
         Bánh su kem,CSV-03,{0},95000,\r\n",
        cakes.id
    );
    let failed = app
        .post("/admin/_import/products")
        .header("accept", "application/json")
        .acting_as(&admin)
        .attach("file", Attachment::from_data(bad_csv.into_bytes(), "san-pham.csv"))
        .await;
    failed.assert_status(422);
    assert_schema("CsvImportFailed", &failed);
    assert_security_headers(&failed);
    let failed_body = failed.json();
    assert_eq!(failed_body["total_errors"], 1);
    assert_eq!(failed_body["row_errors"].as_array().unwrap().len(), 1);
    assert_eq!(failed_body["row_errors"][0]["line"], 3);
    assert!(failed_body["row_errors"][0]["errors"]["name"].is_array());
    assert!(product_skus().await.is_empty(), "rolled back: no product added");

    let good_csv = format!(
        "\u{feff}Tên,SKU,ID danh mục,Giá bán (VND),Tồn kho\r\n\
         Bánh kem dâu,CSV-01,{0},320000,15\r\n\
         Bánh bông lan cam,CSV-02,{0},180000,8\r\n\
         Bánh su kem,CSV-03,{0},95000,\r\n",
        cakes.id
    );
    let done = app
        .post("/admin/_import/products")
        .header("accept", "application/json")
        .acting_as(&admin)
        .attach("file", Attachment::from_data(good_csv.into_bytes(), "san-pham.csv"))
        .await;
    done.assert_status(200);
    assert_schema("CsvImportResult", &done);
    assert_security_headers(&done);
    assert_eq!(
        done.json(),
        json!({
            "imported": 3,
            "notification": { "status": "success", "title": "Đã nhập 3 sản phẩm" }
        })
    );
    assert_eq!(product_skus().await, ["CSV-01", "CSV-02", "CSV-03"]);

    let third = Product::query()
        .filter(Product::sku.eq("CSV-03"))
        .first()
        .await
        .unwrap()
        .unwrap();
    assert_eq!(
        (third.name.as_str(), third.price, third.category_id),
        ("Bánh su kem", 95_000, cakes.id)
    );
}

#[laravel::test]
async fn a_non_admin_is_forbidden_from_csv_endpoints(app: Application) {
    let shopper = shopper().await;

    for path in [
        "/admin/_export/orders",
        "/admin/_export/customers",
        "/admin/_export/products",
        "/admin/_import/products/template",
    ] {
        let response = app
            .get(path)
            .header("accept", "application/json")
            .acting_as(&shopper)
            .await;
        response.assert_status(403);
        assert_schema("Error", &response);
        assert_security_headers(&response);
    }

    let import = app
        .post("/admin/_import/products")
        .header("accept", "application/json")
        .acting_as(&shopper)
        .attach("file", Attachment::from_data(b"name\nA\n".to_vec(), "san-pham.csv"))
        .await;
    import.assert_status(403);
    assert_schema("Error", &import);
    assert_security_headers(&import);
}
