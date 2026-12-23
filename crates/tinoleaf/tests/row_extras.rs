//! Second lines and icon tiles computed for each record (`schema/v1` 1.23): `note`, `description_related`, `tile`.

mod common;

use common::{Category, CategoryResource, EditProduct, NewProduct, Product, ProductResource, User, assert_schema};
use common::{category, product, user};
use laravel::db::Builder;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

/// `Panel::check` refuses `BROKEN` 1: a tile on the second column.
struct Goods<const BROKEN: u8>;

impl<const BROKEN: u8> Resource for Goods<BROKEN> {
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
        let tile = |product: &Product, _| Some((Icon::Cube, if product.visible { Hue::Blue } else { Hue::Slate }));
        let sku = TextColumn::make(Product::sku).label("Mã");
        table
            .column(
                TextColumn::make(Product::name)
                    .label("Sản phẩm")
                    .description_related(Product::category_id, Category::name)
                    .tile(tile),
            )
            .column(if BROKEN == 1 { sku.tile(tile) } else { sku })
            .column(
                MoneyColumn::make(Product::price)
                    .label("Giá")
                    .note(|product: &Product, today| {
                        let days = (today - product.created_at.in_tz("UTC").ok()?.date()).get_days();
                        match product.price {
                            0 => Some(CellNote::new("chưa có giá").color(Color::Danger)),
                            1 => Some(CellNote::new(" ")),
                            2 => Some(CellNote::new(format!("{} ngày", days.abs() <= 1))),
                            _ => None,
                        }
                    }),
            )
            .export_csv(CsvExport::make().can_export(|_: &User| true))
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

fn panel<const BROKEN: u8>() -> Panel<User> {
    Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<Goods<BROKEN>>()
        .resource::<CategoryResource>()
}

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(panel::<0>);
    common::configure_with(provider).create()
}

async fn json(app: &Application, user: &User, path: &str) -> Value {
    let response = app.get(path).acting_as(user).await;
    response.assert_ok();
    response.json()
}

async fn seed() {
    let cakes = category("Bánh kem").await;
    for (sku, price, visible) in [("A", 0, true), ("B", 1, false), ("C", 2, true), ("D", 9, true)] {
        let mut item = product("Bánh", sku, &cakes, None, visible).await;
        laravel::model::update!(item { price: price }).await.unwrap();
    }
}

#[laravel::test(app = app)]
async fn rows_carry_notes_tiles_and_the_title_of_another_link(app: Application) {
    let admin = user("admin").await;
    seed().await;
    let page = json(&app, &admin, "/admin/_schema?page=goods").await;
    assert_schema("Page", &page);
    let columns = &page["table"]["columns"];
    assert_eq!(
        (&columns[0]["tile"], &columns[0]["description"]),
        (&json!(true), &json!("category.name"))
    );
    assert_eq!(columns[2]["note"], true);
    assert!(columns[1].get("tile").is_none() && columns[1].get("note").is_none());

    let rows = json(&app, &admin, "/admin/_rows/goods").await;
    assert_schema("Rows", &rows);
    // Newest first: D, C, B, A.
    let rows = rows["data"].as_array().unwrap();
    let notes: Vec<_> = rows
        .iter()
        .map(|row| row.get("_notes").cloned().unwrap_or_default())
        .collect();
    assert_eq!(
        notes,
        [
            Value::Null,
            json!({ "price": { "text": "true ngày" } }),
            Value::Null,
            json!({ "price": { "text": "chưa có giá", "color": "danger" } }),
        ],
        "today is a date of the panel; a blank note is none"
    );
    let hues: Vec<_> = rows.iter().map(|row| &row["_tile"]["hue"]).collect();
    assert_eq!(hues, ["blue", "blue", "slate", "blue"]);
    assert!(rows.iter().all(|row| row["category.name"] == "Bánh kem"));
}

#[laravel::test(app = app)]
async fn a_title_the_user_may_not_see_stays_out_and_csv_has_no_notes(app: Application) {
    // Viewers may not list categories.
    let viewer = user("viewer").await;
    seed().await;
    let rows = json(&app, &viewer, "/admin/_rows/goods").await;
    assert!(
        rows["data"]
            .as_array()
            .unwrap()
            .iter()
            .all(|row| row["category.name"].is_null()),
        "{rows}"
    );
    let csv = app.get("/admin/_export/goods").acting_as(&viewer).await.text();
    assert!(!csv.contains("chưa có giá") && !csv.contains("Bánh kem"), "{csv}");
}

#[test]
fn a_tile_belongs_on_the_first_column() {
    panel::<0>().check().expect("a tile on the first column");
    let error = panel::<1>()
        .check()
        .expect_err("a tile on the second column")
        .to_string();
    assert!(error.contains(".tile(..)") && error.contains("`sku`"), "{error}");
    let alone = Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<Goods<0>>();
    let error = alone
        .check()
        .expect_err("a second line from a model without a resource")
        .to_string();
    assert!(error.contains("Category"), "{error}");
}
