//! Months kept as text (`2026-11`): `TextColumn::month` and `MonthFilter` (`schema/v1` 1.23).

mod common;

use common::{
    CategoryResource, EditProduct, NewProduct, Product, ProductResource, User, assert_schema, category, product, user,
};
use laravel::db::Builder;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

struct Payslips<const BROKEN: bool>;

impl<const BROKEN: bool> Resource for Payslips<BROKEN> {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "payslips";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "phiếu lương"
    }
    fn plural_label() -> &'static str {
        "Phiếu lương"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        let month = TextColumn::make(Product::sku).label("Tháng").month().sortable();
        table
            .column(if BROKEN { month.mask(1, 1) } else { month })
            .filter(MonthFilter::make(Product::sku).label("Tháng"))
    }
    fn form(form: Form<Product>) -> Form<Product> {
        ProductResource::form(form)
    }
    fn query(_: &User) -> Builder<Product> {
        Product::query()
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

fn panel<const BROKEN: bool>() -> Panel<User> {
    Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<Payslips<BROKEN>>()
        .resource::<CategoryResource>()
}

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(panel::<false>);
    common::configure_with(provider).create()
}

async fn rows(app: &Application, query: &str) -> Value {
    let admin = user("admin").await;
    let response = app.get(format!("/admin/_rows/payslips{query}")).acting_as(&admin).await;
    response.assert_ok();
    response.json()
}

async fn seed() {
    let kind = category("Lương").await;
    for month in ["2026-11", "2025-12", "2026-02"] {
        product(month, month, &kind, None, true).await;
    }
}

#[laravel::test(app = app)]
async fn months_travel_raw_and_name_their_record_in_words(app: Application) {
    seed().await;
    let page = app
        .get("/admin/_schema?page=payslips")
        .acting_as(&user("admin").await)
        .await
        .json();
    assert_schema("Page", &page);
    assert_eq!(page["table"]["columns"][0]["month"], true);
    assert_eq!(
        page["table"]["filters"],
        json!([{ "type": "month", "name": "sku", "label": "Tháng" }])
    );

    let page = rows(&app, "?sort=sku&dir=desc").await;
    let shown: Vec<_> = page["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| (row["sku"].as_str().unwrap(), row["_title"].as_str().unwrap()))
        .collect();
    let expected = [
        ("2026-11", "Tháng 11/2026"),
        ("2026-02", "Tháng 2/2026"),
        ("2025-12", "Tháng 12/2025"),
    ];
    assert_eq!(shown, expected);
}

#[laravel::test(app = app)]
async fn the_filter_keeps_one_month_and_refuses_anything_else(app: Application) {
    seed().await;
    let page = rows(&app, "?filter[sku]=2026-02").await;
    assert_eq!(
        (&page["total"], &page["data"][0]["sku"]),
        (&json!(1), &json!("2026-02"))
    );
    assert_eq!(rows(&app, "?filter[sku]=").await["total"], 3);
    for bad in ["2026-13", "2026", "2026-2", "abc"] {
        let response = app
            .get(format!("/admin/_rows/payslips?filter[sku]={bad}"))
            .header("accept", "application/json")
            .acting_as(&user("admin").await)
            .await;
        response.assert_status(422);
    }
}

#[test]
fn a_masked_month_does_not_boot() {
    let error = panel::<true>().check().unwrap_err().to_string();
    assert!(error.contains(".month()"), "{error}");
}
