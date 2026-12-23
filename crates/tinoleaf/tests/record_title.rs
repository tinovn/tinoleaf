//! The name of a record (`Resource::record_title`, `schema/v1` 1.23) and links in page headers (`HeaderAction::url`).

mod common;

use common::{Category, CategoryResource, EditProduct, NewProduct, Product, ProductResource, User, assert_schema};
use common::{category, product, user};
use laravel::db::Builder;
use laravel::testing::prelude::*;
use laravel::time::civil;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

/// The first column of the table: a related title, a date, a number, or, with a declared title, the date again.
const LINK: u8 = 0;
const DATE: u8 = 1;
const NUMBER: u8 = 2;
const DECLARED: u8 = 3;
const CODE: u8 = 4;

struct Goods<const CASE: u8>;

impl<const CASE: u8> Resource for Goods<CASE> {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "goods";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "phiếu lương"
    }
    fn plural_label() -> &'static str {
        "Phiếu lương"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        let table = match CASE {
            LINK => table.column(TextColumn::make(Product::category_id).relationship(Category::name)),
            CODE => table
                .column(TextColumn::make(Product::sku).searchable())
                .column(TextColumn::make(Product::name)),
            NUMBER => table.column(MoneyColumn::make(Product::price)),
            _ => table.column(DateColumn::make(Product::created_at)),
        };
        table
            .action(ViewAction)
            .header_action(
                HeaderAction::<User>::make("calendar", "Lịch")
                    .can_run(|user: &User| user.role == "admin")
                    .url("/admin/categories?q=moi"),
            )
            .header_action(
                HeaderAction::<User>::make("guide", "Hướng dẫn")
                    .can_run(|_: &User| true)
                    .url("https://example.com/huong-dan?bai=1"),
            )
    }
    fn form(form: Form<Product>) -> Form<Product> {
        ProductResource::form(form)
    }
    fn infolist(infolist: Infolist<Product>) -> Infolist<Product> {
        infolist.entry(TextEntry::make(Product::sku).label("Mã"))
    }
    fn record_title() -> RecordTitle<Product> {
        match CASE {
            DECLARED => RecordTitle::new()
                .related(Product::category_id, Category::name)
                .column(Product::created_at),
            _ => RecordTitle::new(),
        }
    }
    fn globally_searchable_columns() -> &'static [laravel::model::Column<Product, String>] {
        const { &[Product::name] }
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

fn panel<const CASE: u8>() -> Panel<User> {
    Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<Goods<CASE>>()
        .resource::<CategoryResource>()
}

fn app<const CASE: u8>() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(panel::<CASE>);
    common::configure_with(provider).create()
}

async fn json(app: &Application, user: &User, path: &str) -> Value {
    let response = app.get(path).acting_as(user).await;
    response.assert_ok();
    response.json()
}

/// One product created on 21 December 2026 in Vietnam, though still the 20th in UTC.
async fn seed() -> Product {
    let mut item = product("Bánh kem", "BK-1", &category("Trương Vĩnh Thoại").await, None, true).await;
    let created = civil::date(2026, 12, 21)
        .at(1, 0, 0, 0)
        .in_tz("Asia/Ho_Chi_Minh")
        .unwrap();
    laravel::model::update!(item {
        created_at: created.timestamp()
    })
    .await
    .unwrap();
    item
}

/// The name on the view page, on the edit page, on the row, and in global search: always the same.
async fn name_everywhere(app: &Application, user: &User, item: &Product) -> String {
    let page = json(app, user, &format!("/admin/_schema?page=goods/{}", item.id)).await;
    assert_schema("Page", &page);
    let title = page["page"]["title"].as_str().unwrap().to_owned();
    let rows = json(app, user, "/admin/_rows/goods").await;
    assert_schema("Rows", &rows);
    assert_eq!(rows["data"][0]["_title"], *title);
    let hits = json(app, user, "/admin/_search?q=banh").await;
    assert_eq!(hits["hits"][0]["title"], *title);
    if user.role == "admin" {
        let edit = json(app, user, &format!("/admin/_schema?page=goods/{}/edit", item.id)).await;
        assert_eq!(edit["page"]["title"], *title);
    }
    title
}

#[laravel::test(app = app::<LINK>)]
async fn a_first_column_that_is_a_link_names_the_record(app: Application) {
    let item = seed().await;
    assert_eq!(
        name_everywhere(&app, &user("admin").await, &item).await,
        "Trương Vĩnh Thoại"
    );
    // Viewers may not list categories: the name does not tell them, and is no bare key either.
    let hidden = name_everywhere(&app, &user("viewer").await, &item).await;
    assert_eq!(hidden, format!("phiếu lương {}", item.id));
}

#[laravel::test(app = app::<DATE>)]
async fn a_first_column_that_is_a_date_is_written_in_the_panels_language_and_time_zone(app: Application) {
    let item = seed().await;
    assert_eq!(name_everywhere(&app, &user("admin").await, &item).await, "21/12/2026");
}

#[laravel::test(app = app::<CODE>)]
async fn a_first_column_that_is_empty_or_a_uuid_leaves_the_name_to_the_next_one(app: Application) {
    let kind = category("Bánh").await;
    product("Bánh kem", "cca022ea-6f0b-4a55-9d43-0d2f7c1be901", &kind, None, true).await;
    let admin = user("admin").await;
    let rows = json(&app, &admin, "/admin/_rows/goods").await;
    assert_eq!(rows["data"][0]["_title"], "Bánh kem");
    product("Bánh mì", "BM-1", &kind, None, true).await;
    let rows = json(&app, &admin, "/admin/_rows/goods?q=BM").await;
    assert_eq!(rows["data"][0].get("_title"), None, "the first cell already says it");
}

#[laravel::test(app = app::<NUMBER>)]
async fn a_number_is_no_name(app: Application) {
    let item = seed().await;
    let name = name_everywhere(&app, &user("admin").await, &item).await;
    assert_eq!(name, format!("phiếu lương {}", item.id));
}

#[laravel::test(app = app::<DECLARED>)]
async fn a_declared_title_joins_its_parts_and_leaves_out_what_the_user_may_not_see(app: Application) {
    let item = seed().await;
    let admin = name_everywhere(&app, &user("admin").await, &item).await;
    assert_eq!(admin, "Trương Vĩnh Thoại, 21/12/2026");
    assert_eq!(name_everywhere(&app, &user("viewer").await, &item).await, "21/12/2026");
}

#[laravel::test(app = app::<DATE>)]
async fn a_header_action_may_be_a_link(app: Application) {
    let admin = user("admin").await;
    let page = json(&app, &admin, "/admin/_schema?page=goods").await;
    assert_schema("Page", &page);
    let actions = page["table"]["header_actions"].as_array().unwrap();
    assert_eq!(actions[0]["url"], "/admin/categories?q=moi");
    assert_eq!((&actions[0]["link"], actions[0].get("new_tab")), (&json!(true), None));
    assert_eq!(actions[1]["url"], "https://example.com/huong-dan?bai=1");
    assert_eq!(actions[1]["new_tab"], true, "another site opens in a new tab");
    // A link never runs, and shows only to whom `can_run` allows.
    app.post("/admin/_action/goods/calendar")
        .acting_as(&admin)
        .json(json!({}))
        .await
        .assert_status(404);
    let page = json(&app, &user("viewer").await, "/admin/_schema?page=goods").await;
    let names: Vec<_> = page["table"]["header_actions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| &a["name"])
        .collect();
    assert_eq!(names, ["guide"]);
}

#[test]
fn unsafe_header_links_do_not_boot() {
    for url in [
        "//evil.example",
        "javascript:alert(1)",
        "http://example.com",
        "https://",
        "https://a@b.example",
        "/a\nb",
        "/a b",
        "a",
    ] {
        let page = CustomPage::make("stock", "Kho")
            .can_access(common::can_use_panel)
            .header_action(HeaderAction::<User>::make("go", "Đi").can_run(|_: &User| true).url(url));
        let error = panel::<DATE>().custom_page(page).check().expect_err(url).to_string();
        assert!(error.contains(".url(..)"), "{url:?}: {error}");
    }
}
