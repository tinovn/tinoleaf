//! `_export` and `_import`: permissions before the query or the file, the `_rows` pipeline within
//! `query(user)`, only declared columns, inert formulas, and an import that keeps every row or none.

mod common;

use common::{
    CategoryResource, EditProduct, NewProduct, Product, ProductResource, User, assert_schema, category, product, user,
};
use laravel::db::Builder;
use laravel::http::client::Attachment;
use laravel::model::{create, update};
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use serde_json::json;
use tinoleaf::prelude::*;

/// Products with CSV: every panel user but viewers exports and imports; an import takes three rows of at
/// most 1 KB.
struct Goods;

fn may_exchange(user: &User) -> bool {
    user.role != "viewer"
}

impl Resource for Goods {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "goods";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "sản phẩm"
    }
    fn plural_label() -> &'static str {
        "Sản phẩm"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        ProductResource::table(table)
            .export_csv(CsvExport::make().filename("san-pham.csv").can_export(may_exchange))
            .import_csv(
                CsvImport::<Product, User>::make()
                    .max_rows(3)
                    .max_kilobytes(1)
                    .can_import(may_exchange)
                    .column("name", "Tên sản phẩm", true)
                    .column("sku", "Mã", true)
                    .column("category_id", "Danh mục", true)
                    .column("price", "Giá", true)
                    .column("visible", "Hiện", false),
            )
    }
    fn form(form: Form<Product>) -> Form<Product> {
        ProductResource::form(form)
    }
    fn query(user: &User) -> Builder<Product> {
        ProductResource::query(user)
    }
    fn can_view_any(user: &User) -> bool {
        ProductResource::can_view_any(user)
    }
    fn can_view(user: &User, record: &Product) -> bool {
        ProductResource::can_view(user, record)
    }
    fn can_create(user: &User) -> bool {
        ProductResource::can_create(user)
    }
    fn can_update(user: &User, record: &Product) -> bool {
        ProductResource::can_update(user, record)
    }
    fn can_delete(user: &User, record: &Product) -> bool {
        ProductResource::can_delete(user, record)
    }
    async fn create(input: NewProduct) -> laravel::Result<Product> {
        create!(Product { ..input }).await
    }
    async fn update(mut record: Product, input: EditProduct) -> laravel::Result<Product> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: Product) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .access(common::can_use_panel)
            .resource::<Goods>()
            .resource::<CategoryResource>()
    });
    common::configure_with(provider).create()
}

async fn get(app: &Application, user: Option<&User>, path: &str) -> TestResponse {
    let request = app.get(path).header("accept", "application/json");
    match user {
        Some(user) => request.acting_as(user).await,
        None => request.await,
    }
}

async fn upload(app: &Application, user: &User, contents: impl Into<Vec<u8>>) -> TestResponse {
    app.post("/admin/_import/goods")
        .header("accept", "application/json")
        .acting_as(user)
        .attach("file", Attachment::from_data(contents.into(), "san-pham.csv"))
        .await
}

async fn skus() -> Vec<String> {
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

#[laravel::test(app = app)]
async fn an_export_is_the_filtered_rows_with_formulas_made_inert(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let breads = category("Bánh mì").await;
    product("=cmd|'/C calc'!A0", "F1", &cakes, None, true).await;
    product("+84903123214", "F2", &cakes, None, false).await;
    product("Bánh mì que", "QUE", &breads, Some(&staff), true).await;

    let path = format!(
        "/admin/_export/goods?filter[category_id]={}&sort=name&dir=asc",
        cakes.id
    );
    let response = get(&app, Some(&admin), &path).await;
    response
        .assert_status(200)
        .assert_header("content-type", "text/csv; charset=utf-8")
        .assert_download("san-pham.csv");
    assert_eq!(
        response.text(),
        "\u{feff}Sản phẩm,Danh mục,Mã,Giá,Hiện\r\n\
         '+84903123214,Bánh kem,F2,100000,Không\r\n\
         '=cmd|'/C calc'!A0,Bánh kem,F1,100000,Có\r\n"
    );

    // Staff export only their own products, as their list shows.
    let mine = get(&app, Some(&staff), "/admin/_export/goods").await;
    mine.assert_status(200);
    assert_eq!(
        mine.text(),
        "\u{feff}Sản phẩm,Danh mục,Mã,Giá,Hiện\r\nBánh mì que,Bánh mì,QUE,100000,Có\r\n"
    );
}

#[laravel::test(app = app)]
async fn an_export_checks_permission_first_and_selected_keys_must_be_visible(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let viewer = user("viewer").await;
    let cakes = category("Bánh kem").await;
    let own = product("Bánh dâu", "DAU", &cakes, Some(&staff), true).await;
    let other = product("Bánh cam", "CAM", &cakes, None, true).await;

    get(&app, None, "/admin/_export/goods").await.assert_status(401);
    // `403` before the query is read: the unknown sort is never looked at.
    get(&app, Some(&viewer), "/admin/_export/goods?sort=nope")
        .await
        .assert_status(403);
    get(&app, Some(&admin), "/admin/_export/categories")
        .await
        .assert_status(404);
    get(&app, Some(&admin), "/admin/_export/nope").await.assert_status(404);
    get(&app, Some(&admin), "/admin/_export/goods?sort=nope")
        .await
        .assert_status(422);

    let selected = get(&app, Some(&staff), &format!("/admin/_export/goods?ids[]={}", own.id)).await;
    selected.assert_status(200);
    assert!(selected.text().ends_with("\r\nBánh dâu,Bánh kem,DAU,100000,Có\r\n"));
    // A selected key outside the staff member's products is `404`, the whole export.
    get(
        &app,
        Some(&staff),
        &format!("/admin/_export/goods?ids[]={}&ids[]={}", own.id, other.id),
    )
    .await
    .assert_status(404);
    let too_many: String = (1..=101).map(|id| format!("ids[]={id}&")).collect();
    get(&app, Some(&admin), &format!("/admin/_export/goods?{too_many}"))
        .await
        .assert_status(422);
}

#[laravel::test(app = app)]
async fn exports_and_imports_are_limited_to_ten_a_minute(app: Application) {
    let admin = user("admin").await;
    for _ in 0..10 {
        get(&app, Some(&admin), "/admin/_export/goods").await.assert_status(200);
    }
    let refused = get(&app, Some(&admin), "/admin/_export/goods").await;
    refused.assert_status(429).assert_header_present("retry-after");
    upload(&app, &admin, "x").await.assert_status(429);
}

#[laravel::test(app = app)]
async fn the_list_page_offers_csv_to_whom_it_allows(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let page = get(&app, Some(&admin), "/admin/_schema?page=goods").await;
    page.assert_status(200);
    let body = page.json();
    assert_schema("Page", &body);
    assert_eq!(
        body["table"]["csv_export"],
        json!({ "filename": "san-pham.csv", "max_rows": 10_000 })
    );
    assert_eq!(body["table"]["csv_import"]["max_rows"], 3);
    assert_eq!(
        body["table"]["csv_import"]["columns"][0],
        json!({ "name": "name", "label": "Tên sản phẩm", "required": true })
    );

    let page = get(&app, Some(&viewer), "/admin/_schema?page=goods").await.json();
    assert_eq!(page["table"].get("csv_export"), None);
    assert_eq!(page["table"].get("csv_import"), None);
}

#[laravel::test(app = app)]
async fn an_import_keeps_every_row_or_none(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;

    let done = upload(
        &app,
        &admin,
        format!(
            "\u{feff}Tên sản phẩm,Mã,Danh mục,Giá,Hiện\r\nBánh dâu,DAU,{0},120000,1\r\n\"Bánh cam, sữa\",CAM,{0},90000,0\r\n,,,,\r\n",
            cakes.id
        ),
    )
    .await;
    done.assert_status(200);
    assert_schema("CsvImportResult", &done.json());
    assert_eq!(
        done.json(),
        json!({ "imported": 2, "notification": { "status": "success", "title": "Đã nhập 2 sản phẩm" } })
    );
    let strawberry = Product::query()
        .filter(Product::sku.eq("DAU"))
        .first()
        .await
        .unwrap()
        .unwrap();
    assert_eq!(
        (strawberry.price, strawberry.visible, strawberry.category_id),
        (120_000, true, cakes.id)
    );
    assert_eq!(skus().await, ["CAM", "DAU"]);

    // Line 3 repeats line 2's code and line 4 has no name: nothing of the file is kept, line 2 included.
    let failed = upload(
        &app,
        &admin,
        format!(
            "name,sku,category_id,price\nBánh chanh,CHANH,{0},1000\nBánh chanh to,CHANH,{0},2000\n,MOI,{0},1000\n",
            cakes.id
        ),
    )
    .await;
    failed.assert_status(422);
    assert_schema("CsvImportFailed", &failed.json());
    assert_eq!(
        failed.json(),
        json!({
            "message": "Chưa nhập dòng nào: 2 dòng có lỗi. Sửa tệp rồi tải lên lại.",
            "row_errors": [
                { "line": 3, "errors": { "sku": ["Mã sản phẩm đã có."] } },
                { "line": 4, "errors": { "name": ["Nhập tên sản phẩm."] } },
            ],
            "total_errors": 2,
        })
    );
    assert_eq!(skus().await, ["CAM", "DAU"]);
}

#[laravel::test(app = app)]
async fn an_import_checks_permission_before_the_file_then_the_whole_file(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let viewer = user("viewer").await;
    let cakes = category("Bánh kem").await;
    let hidden = category("Nội bộ").await;

    // `403` before the file is read, even with no file at all.
    app.post("/admin/_import/goods")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await
        .assert_status(403);
    get(&app, Some(&viewer), "/admin/_import/goods/template")
        .await
        .assert_status(403);
    get(&app, Some(&admin), "/admin/_import/categories/template")
        .await
        .assert_status(404);
    let template = get(&app, Some(&admin), "/admin/_import/goods/template").await;
    template
        .assert_status(200)
        .assert_header("content-type", "text/csv; charset=utf-8");
    assert_eq!(template.text(), "\u{feff}Tên sản phẩm,Mã,Danh mục,Giá,Hiện\r\n");

    let file_error = |response: TestResponse| response.assert_status(422).json()["errors"]["file"][0].clone();
    let missing = app
        .post("/admin/_import/goods")
        .header("accept", "application/json")
        .acting_as(&admin)
        .form([("note", "x")])
        .await;
    assert_eq!(file_error(missing), json!("Chọn một tệp CSV để nhập."));
    assert_eq!(
        file_error(upload(&app, &admin, vec![0xff, 0xfe, 0x00]).await),
        json!("Tệp phải là văn bản UTF-8. Trong Excel, chọn lưu dạng CSV UTF-8.")
    );
    assert_eq!(
        file_error(upload(&app, &admin, "name,colour\nBánh,đỏ\n").await),
        json!("Cột \"colour\" không có trong tệp mẫu.")
    );
    assert_eq!(
        file_error(upload(&app, &admin, "name,sku,category_id\nBánh,B1,1\n").await),
        json!("Thiếu cột \"Giá\".")
    );
    assert_eq!(
        file_error(
            upload(
                &app,
                &admin,
                "name,sku,category_id,price\na,1,1,1\nb,2,1,1\nc,3,1,1\nd,4,1,1\n"
            )
            .await
        ),
        json!("Tệp có hơn 3 dòng dữ liệu. Chia nhỏ tệp rồi nhập từng phần.")
    );
    let large = format!("name,sku,category_id,price\n{}\n", "x".repeat(1100));
    upload(&app, &admin, large).await.assert_status(413);

    // A staff member's new product has no owner, so it would leave their products: the row fails, and a
    // category they may not see fails on its column.
    let response = upload(
        &app,
        &staff,
        format!(
            "name,sku,category_id,price\nBánh dâu,DAU,{},1000\nBánh kín,KIN,{},1000\n",
            cakes.id, hidden.id
        ),
    )
    .await;
    response.assert_status(422);
    assert_eq!(
        response.json()["row_errors"],
        json!([
            { "line": 2, "errors": { "_row": ["Dòng này tạo ra bản ghi nằm ngoài phạm vi bạn được xem."] } },
            { "line": 3, "errors": { "category_id": ["Lựa chọn này không có trong danh sách."] } },
        ])
    );
    assert!(skus().await.is_empty());
}
