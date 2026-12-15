//! `_records`, `_schema` and `_options` read and validate fields nested deeply inside `Tab -> Section -> Fieldset`.

mod common;

use common::{
    Category, CategoryResource, EditProduct, NewProduct, Product, ProductResource, TestRenderer, User, assert_schema,
    category, product, user,
};
use laravel::db::Builder;
use laravel::testing::prelude::*;
use serde_json::json;
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

struct TabbedProductResource;

impl Resource for TabbedProductResource {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "products";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        ProductResource::label()
    }
    fn plural_label() -> &'static str {
        ProductResource::plural_label()
    }
    fn table(table: Table<Product>) -> Table<Product> {
        ProductResource::table(table)
    }
    fn form(form: Form<Product>) -> Form<Product> {
        form.tabs([
            Tab::make("thong-tin", "Thông tin & Giá").icon(Icon::Cube).section(
                Section::make("Chi tiết sản phẩm")
                    .columns(3)
                    .field(
                        TextInput::make(Product::name)
                            .label("Tên sản phẩm")
                            .column_span(2)
                            .required(),
                    )
                    .field(
                        TextInput::make(Product::sku)
                            .label("Mã")
                            .mono()
                            .column_span(1)
                            .required(),
                    )
                    .fieldset(
                        Fieldset::make("Phân loại & Giá")
                            .columns(2)
                            .field(
                                Select::make(Product::category_id)
                                    .relationship(Category::name)
                                    .label("Danh mục")
                                    .required(),
                            )
                            .field(MoneyInput::make(Product::price).label("Giá").required()),
                    ),
            ),
            Tab::make("hien-thi", "Hiển thị").icon(Icon::Sliders).section(
                Section::make("Cửa hàng").columns(2).fieldset(
                    Fieldset::make("Trạng thái")
                        .columns(1)
                        .field(Toggle::make(Product::visible).label("Hiện")),
                ),
            ),
        ])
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
        ProductResource::create(input).await
    }
    async fn update(record: Product, input: EditProduct) -> laravel::Result<Product> {
        ProductResource::update(record, input).await
    }
    async fn delete(record: Product) -> laravel::Result<()> {
        ProductResource::delete(record).await
    }
}

fn tabbed_panel() -> Panel<User> {
    Panel::make("admin")
        .brand("Tiệm bánh Lá")
        .access(common::can_use_panel)
        .resource::<TabbedProductResource>()
        .resource::<CategoryResource>()
}

fn tabbed_app() -> Application {
    common::configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(tabbed_panel)).create()
}

#[laravel::test(app = tabbed_app)]
async fn records_and_options_see_fields_inside_tabs_and_fieldsets(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let internal = category("Nội bộ").await;

    // Schema emits tabs + items and passes JSON Schema v1.3.
    let page = app
        .get("/admin/_schema?page=products/create")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    page.assert_ok();
    assert_schema("Page", &page.json());
    assert_eq!(page.json()["form"]["sections"], json!([]));
    assert_eq!(page.json()["form"]["tabs"].as_array().unwrap().len(), 2);

    // _options resolves a relationship Select placed inside Tab -> Section -> Fieldset.
    let opts = app
        .get("/admin/_options/products/category_id")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    opts.assert_ok();
    assert_schema("Options", &opts.json());
    assert_eq!(opts.json()["data"].as_array().unwrap().len(), 2);

    // POST enforces relationship scope check on Select inside Tab -> Section -> Fieldset.
    let denied = app
        .post("/admin/_records/products")
        .acting_as(&staff)
        .json(json!({
            "name": "Bánh ngoài quyền",
            "sku": "TAB-DENIED",
            "category_id": internal.id.to_string(),
            "price": 120_000,
            "visible": true
        }))
        .await;
    denied.assert_status(422);
    assert_schema("ValidationError", &denied.json());
    assert!(denied.json()["errors"]["category_id"].is_array());

    // POST + GET + PATCH read and write every field across both tabs and fieldsets.
    let created = app
        .post("/admin/_records/products")
        .acting_as(&admin)
        .json(json!({
            "name": "Bánh tab",
            "sku": "TAB-01",
            "category_id": cakes.id.to_string(),
            "price": 250_000,
            "visible": false
        }))
        .await;
    created.assert_status(201);
    let key = created.json()["key"].as_str().unwrap().to_owned();
    let rec_path = format!("/admin/_records/products/{key}");

    let fetched = app
        .get(&rec_path)
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    fetched.assert_ok();
    assert_schema("Record", &fetched.json());
    assert_eq!(
        fetched.json()["data"],
        json!({
            "name": "Bánh tab",
            "sku": "TAB-01",
            "category_id": cakes.id.to_string(),
            "price": 250_000,
            "visible": false,
        })
    );
    assert_eq!(fetched.json()["labels"]["category_id"], "Bánh kem");

    app.patch(&rec_path)
        .acting_as(&admin)
        .json(json!({ "price": 275_000, "visible": true }))
        .await
        .assert_ok();
    let updated = app
        .get(&rec_path)
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    updated.assert_ok();
    assert_eq!(updated.json()["data"]["price"], 275_000);
    assert_eq!(updated.json()["data"]["visible"], true);

    // Existing seeded record also reads all nested fields cleanly.
    let cake = product("Bánh kem dâu", "TAB-02", &cakes, None, true).await;
    let cake_rec = app
        .get(format!("/admin/_records/products/{}", cake.id))
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    cake_rec.assert_ok();
    assert_eq!(cake_rec.json()["data"]["visible"], true);
}
