//! `TableTab::default_sort` (`schema/v1` 1.22): the order of a tab until the user sorts by a column.

mod common;

use common::{Category, CategoryResource, EditProduct, NewProduct, Product, ProductResource, User, assert_schema};
use common::{category, product, user};
use laravel::db::Builder;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

/// `BROKEN` picks a table `Panel::check` refuses: 1 sorts a tab by a citizen ID, 2 reorders by hand.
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
        let sku = TextColumn::make(Product::sku).label("Mã");
        let table = table
            .column(TextColumn::make(Product::name).label("Sản phẩm").sortable())
            .column(if BROKEN == 1 { sku.mask_vn_id() } else { sku })
            .column(MoneyColumn::make(Product::price).label("Giá").sortable())
            .column(
                TextColumn::make(Product::category_id)
                    .relationship(Category::name)
                    .label("Danh mục")
                    .sortable(),
            )
            .default_sort(Product::name, SortDirection::Asc)
            .tab(TableTab::all("Tất cả"))
            .tab(
                TableTab::<Product, User>::make("cheap", "Rẻ trước")
                    .query(|query, _| query.filter(Product::visible.eq(true)))
                    .default_sort(Product::price, SortDirection::Asc),
            )
            .tab(
                TableTab::<Product, User>::make("by-category", "Theo danh mục")
                    .query(|query, _| query)
                    .default_sort(Product::category_id, SortDirection::Desc),
            )
            .tab(
                TableTab::<Product, User>::make("by-code", "Theo mã")
                    .query(|query, _| query)
                    .default_sort(Product::sku, SortDirection::Desc),
            );
        if BROKEN == 2 {
            table.reorderable(Product::price)
        } else {
            table
        }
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

/// The SKUs of the rows, in order.
async fn order(app: &Application, user: &User, query: &str) -> String {
    let rows = json(app, user, &format!("/admin/_rows/goods{query}")).await;
    let skus = rows["data"].as_array().unwrap().iter();
    skus.map(|row| row["sku"].as_str().unwrap())
        .collect::<Vec<_>>()
        .join(" ")
}

async fn seed() {
    let first = category("A").await;
    let last = category("Z").await;
    for (name, sku, category, price) in [("a", "B", &first, 30), ("b", "C", &last, 10), ("c", "A", &first, 20)] {
        let mut item = product(name, sku, category, None, true).await;
        laravel::model::update!(item { price: price }).await.unwrap();
    }
}

#[laravel::test(app = app)]
async fn a_tab_has_its_own_order_until_the_user_sorts(app: Application) {
    let admin = user("admin").await;
    seed().await;
    assert_eq!(order(&app, &admin, "").await, "B C A", "the table's: by name");
    assert_eq!(order(&app, &admin, "?tab=all").await, "B C A");
    assert_eq!(order(&app, &admin, "?tab=cheap").await, "C A B", "the tab's: by price");
    assert_eq!(
        order(&app, &admin, "?tab=by-code").await,
        "C B A",
        "by a column that has no header arrow"
    );
    assert_eq!(
        &order(&app, &admin, "?tab=by-category").await[..1],
        "C",
        "by the title of the category"
    );
    // The column the user clicked wins over the tab's.
    assert_eq!(order(&app, &admin, "?tab=cheap&sort=name&dir=desc").await, "A C B");
    assert_eq!(order(&app, &admin, "?tab=cheap&sort=price&dir=desc").await, "B A C");
}

#[laravel::test(app = app)]
async fn the_page_says_the_order_of_each_tab(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    seed().await;
    let page = json(&app, &admin, "/admin/_schema?page=goods").await;
    assert_schema("Page", &page);
    let tabs = &page["table"]["tabs"];
    assert!(tabs[0].get("default_sort").is_none(), "{tabs}");
    assert_eq!(
        tabs[1]["default_sort"],
        json!({ "column": "price", "direction": "asc" })
    );
    let related = &tabs[2]["default_sort"];
    assert_eq!(related["direction"], "desc");
    let columns = page["table"]["columns"].as_array().unwrap();
    assert!(
        columns.iter().any(|column| column["name"] == related["column"]),
        "{related}"
    );

    // Viewers may not list categories: neither the page nor the rows order by them.
    let page = json(&app, &viewer, "/admin/_schema?page=goods").await;
    assert!(page["table"]["tabs"][2].get("default_sort").is_none(), "{page}");
    assert_eq!(order(&app, &viewer, "?tab=by-category").await, "B C A");
}

#[test]
fn refused_orders() {
    panel::<0>().check().expect("a tab may sort by any column of the model");
    let error = panel::<1>().check().expect_err("a masked citizen ID").to_string();
    assert!(error.contains("by-code") && error.contains("mask_vn_id"), "{error}");
    let error = panel::<2>().check().expect_err("a table ordered by hand").to_string();
    assert!(error.contains("cheap") && error.contains("reorderable"), "{error}");
}
