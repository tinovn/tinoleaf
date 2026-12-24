//! `Table::search_using` (`schema/v1` 1.22): the app's own condition narrows everything the search box of a
//! table narrows, inside `query(user)`.

mod common;

use std::sync::atomic::{AtomicUsize, Ordering};

use common::{Category, CategoryResource, EditProduct, NewProduct, Product, ProductResource, User, assert_schema};
use common::{category, product, user};
use laravel::db::{Builder, raw};
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

/// Calls of the hook for the text of `an_empty_search_does_not_call_the_hook`, which no other test sends.
static CALLS: AtomicUsize = AtomicUsize::new(0);
const COUNTED: &str = "counted";

/// Matches the whole name or the whole SKU. The built-in search would match a part of either, and its raw `or`
/// would reach outside `query(user)` if the condition were not kept in one group.
fn whole_word(query: Builder<Product>, text: &str) -> Builder<Product> {
    assert!(!text.trim().is_empty(), "never called without a text");
    if text == COUNTED {
        CALLS.fetch_add(1, Ordering::SeqCst);
    }
    query.filter(raw!("products.name = {text} or products.sku = {text}"))
}

/// `whole_word`, but the words below fail: one with a text for the user, the others with details that no one may read.
fn fragile(query: Builder<Product>, text: &str) -> laravel::Result<Builder<Product>> {
    match text {
        "wait" => return Err(UserMessage::new(WAIT).into()),
        "wrapped" => return Err(laravel::Error::from(UserMessage::new(WAIT)).context("SECRET index 7")),
        "blank" => return Err(UserMessage::new(" ").into()),
        "disk" => return Err(std::io::Error::other("SECRET /var/index").into()),
        "late" => return Err(laravel::abort_with(503, "SECRET host")),
        "denied" => return Err(laravel::abort_with(403, "SECRET rule")),
        _ => {}
    }
    Ok(whole_word(query, text))
}
const WAIT: &str = "Đang chuẩn bị bộ tìm. Thử lại sau ít phút.";

/// `CASE` 3 searches with `fragile`. `Panel::check` refuses `CASE` 1, which also has a searchable column, and 2, whose placeholder is blank.
struct Goods<const CASE: u8>;

impl<const CASE: u8> Resource for Goods<CASE> {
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
        let name = TextColumn::make(Product::name).label("Sản phẩm");
        searching::<CASE>(table)
            .column(if CASE == 1 { name.searchable() } else { name })
            .column(TextColumn::make(Product::sku).label("Mã"))
            .column(MoneyColumn::make(Product::price).label("Giá").sum())
            .bulk_action(BulkDeleteAction)
            .tab(TableTab::all("Tất cả").badge())
            .tab(
                TableTab::<Product, User>::make("shown", "Đang hiện")
                    .query(|query, _| query.filter(Product::visible.eq(true)))
                    .badge(),
            )
            .export_csv(CsvExport::make().can_export(|_: &User| true))
            .search_placeholder(if CASE == 2 { " " } else { "Tìm tên hoặc mã" })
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
        ProductResource::create(input).await
    }
    async fn update(record: Product, input: EditProduct) -> laravel::Result<Product> {
        ProductResource::update(record, input).await
    }
    async fn delete(record: Product) -> laravel::Result<()> {
        ProductResource::delete(record).await
    }
}

fn searching<const CASE: u8>(table: Table<Product>) -> Table<Product> {
    if CASE == 3 {
        table.try_search_using(fragile)
    } else {
        table.search_using(whole_word)
    }
}

fn panel<const CASE: u8>() -> Panel<User> {
    Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<Goods<CASE>>()
        .resource::<CategoryResource>()
        .custom_page(
            CustomPage::make("stock", "Kho")
                .can_access(common::can_use_panel)
                .table(
                    PageTable::<Goods<CASE>>::make("rows", "Hàng")
                        .table(|table| searching::<CASE>(table.column(TextColumn::make(Product::sku)))),
                ),
        )
}

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(panel::<0>);
    common::configure_with(provider).create()
}

fn fragile_app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(panel::<3>);
    // As in production: debug mode adds the details of an error to its answer.
    common::configure_with(provider)
        .with_envs([("APP_DEBUG", "false")])
        .create()
}

async fn json(app: &Application, user: &User, path: &str) -> Value {
    let response = app.get(path).acting_as(user).await;
    response.assert_ok();
    response.json()
}

fn skus(rows: &Value) -> Vec<&str> {
    let rows = rows["data"].as_array().unwrap().iter();
    let mut skus: Vec<&str> = rows.map(|row| row["sku"].as_str().unwrap()).collect();
    skus.sort_unstable();
    skus
}

/// `A1` and `A2` are named "cake", `A2` is hidden and `A2`'s owner is `owner`; "cake box" only contains the word.
async fn seed(owner: &User) -> Category {
    let sweets = category("Bánh").await;
    product("cake", "A1", &sweets, None, true).await;
    product("cake", "A2", &sweets, Some(owner), false).await;
    product("cake box", "A3", &sweets, Some(owner), true).await;
    sweets
}

#[laravel::test(app = app)]
async fn rows_total_summaries_and_tabs_use_the_hook(app: Application) {
    let admin = user("admin").await;
    seed(&admin).await;

    let all = json(&app, &admin, "/admin/_rows/goods").await;
    assert_eq!(all["total"], 3);
    let found = json(&app, &admin, "/admin/_rows/goods?q=%20cake%20").await;
    assert_eq!(skus(&found), ["A1", "A2"], "the hook's whole word, trimmed: {found}");
    assert_eq!(found["total"], 2);
    assert_eq!(found["summaries"]["price"]["sum"], 200_000);
    let by_sku = json(&app, &admin, "/admin/_rows/goods?q=A3").await;
    assert_eq!(skus(&by_sku), ["A3"]);
    let none = json(&app, &admin, "/admin/_rows/goods?q=cak").await;
    assert_eq!(none["total"], 0, "no fallback to the built-in search");

    // An open tab with a count is narrowed too; the counts on the tabs never depend on the search box.
    let shown = json(&app, &admin, "/admin/_rows/goods?tab=shown&q=cake").await;
    assert_eq!((skus(&shown), &shown["total"]), (vec!["A1"], &json!(1)));
    let counts = json(&app, &admin, "/admin/_tab-counts/goods").await;
    assert_eq!(counts["counts"], json!({ "all": 3, "shown": 2 }));
}

#[laravel::test(app = app)]
async fn exports_and_the_selected_results_use_the_hook(app: Application) {
    let admin = user("admin").await;
    seed(&admin).await;

    let export = app.get("/admin/_export/goods?q=cake").acting_as(&admin).await;
    export.assert_ok();
    let csv = export.text();
    assert!(csv.contains("A1") && csv.contains("A2") && !csv.contains("A3"), "{csv}");

    // Selecting every result selects the keys of the rows found; exporting them keeps the search.
    let found = json(&app, &admin, "/admin/_rows/goods?q=cake").await;
    let every = json(&app, &admin, "/admin/_rows/goods").await;
    let keys = |rows: &Value| -> Vec<String> {
        let rows = rows["data"].as_array().unwrap().iter();
        rows.map(|row| row["_key"].as_str().unwrap().to_owned()).collect()
    };
    let ids: String = keys(&every).iter().map(|key| format!("&ids[]={key}")).collect();
    let export = app
        .get(format!("/admin/_export/goods?q=cake{ids}"))
        .acting_as(&admin)
        .await;
    export.assert_ok();
    let csv = export.text();
    assert!(csv.contains("A1") && csv.contains("A2") && !csv.contains("A3"), "{csv}");

    let deleted = app
        .post("/admin/_action/goods/bulk_delete")
        .json(json!({ "ids": keys(&found) }))
        .acting_as(&admin)
        .await;
    deleted.assert_ok();
    let left = json(&app, &admin, "/admin/_rows/goods").await;
    assert_eq!(skus(&left), ["A3"], "only the results were deleted");
}

#[laravel::test(app = app)]
async fn the_hook_stays_inside_the_scope_of_the_user(app: Application) {
    let staff = user("staff").await;
    seed(&staff).await;

    // Staff see their own products only: `A1` matches the word but belongs to nobody.
    let found = json(&app, &staff, "/admin/_rows/goods?q=cake").await;
    assert_eq!((skus(&found), &found["total"]), (vec!["A2"], &json!(1)));
    assert_eq!(json(&app, &staff, "/admin/_rows/goods?q=A1").await["total"], 0);
    let export = app.get("/admin/_export/goods?q=cake").acting_as(&staff).await;
    let csv = export.text();
    assert!(csv.contains("A2") && !csv.contains("A1"), "{csv}");
    let block = json(&app, &staff, "/admin/_pages/stock/_tables/rows?q=cake").await;
    assert_eq!(skus(&block), ["A2"], "a table on a custom page: {block}");
}

#[laravel::test(app = app)]
async fn an_empty_search_does_not_call_the_hook(app: Application) {
    let admin = user("admin").await;
    seed(&admin).await;
    for query in ["", "?q=", "?q=%20%20"] {
        let rows = json(&app, &admin, &format!("/admin/_rows/goods{query}")).await;
        assert_eq!(rows["total"], 3, "`{query}`");
    }
    assert_eq!(CALLS.load(Ordering::SeqCst), 0);
    json(&app, &admin, &format!("/admin/_rows/goods?q={COUNTED}")).await;
    assert_eq!(CALLS.load(Ordering::SeqCst), 1);

    let long = "a".repeat(101);
    let refused = app
        .get(format!("/admin/_rows/goods?q={long}"))
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    refused.assert_status(422);
}

#[laravel::test(app = app)]
async fn the_page_shows_a_search_box_without_a_searchable_column(app: Application) {
    let admin = user("admin").await;
    let page = json(&app, &admin, "/admin/_schema?page=goods").await;
    assert_schema("Page", &page);
    assert_eq!(page["table"]["searchable"], true);
    assert_eq!(page["table"]["search_placeholder"], "Tìm tên hoặc mã");
    let columns = page["table"]["columns"].as_array().unwrap();
    assert!(columns.iter().all(|column| column.get("searchable").is_none()));
    let page = json(&app, &admin, "/admin/_schema?page=categories").await;
    assert!(page["table"].get("searchable").is_none(), "{page}");
}

#[laravel::test(app = fragile_app)]
async fn a_failed_search_is_an_error_and_not_an_empty_result(app: Application) {
    let admin = user("admin").await;
    seed(&admin).await;
    let every = json(&app, &admin, "/admin/_rows/goods").await;
    let key = every["data"][0]["_key"].as_str().unwrap().to_owned();
    assert_eq!(json(&app, &admin, "/admin/_rows/goods?q=cake").await["total"], 2);

    let paths = [
        "/admin/_rows/goods?q=".to_owned(),
        "/admin/_pages/stock/_tables/rows?q=".to_owned(),
        "/admin/_export/goods?q=".to_owned(),
        // The rows ticked before the search failed.
        format!("/admin/_export/goods?ids[]={key}&q="),
    ];
    for path in &paths {
        for (text, status, said) in [
            ("wait", 503, Some(WAIT)),
            ("wrapped", 503, Some(WAIT)),
            ("blank", 500, None),
            ("disk", 500, None),
            ("late", 500, None),
            ("denied", 500, None),
        ] {
            // Exports are limited per minute: one failure of each kind is enough.
            if path.contains("_export") && !["wait", "disk"].contains(&text) {
                continue;
            }
            let answer = app
                .get(format!("{path}{text}"))
                .header("accept", "application/json")
                .acting_as(&admin)
                .await;
            answer.assert_status(status);
            let marked = answer.header("x-tinoleaf-user-message").map(|value| value.to_owned());
            assert_eq!(marked.is_some(), said.is_some(), "{path}{text}");
            let body = answer.json();
            assert_schema("Error", &body);
            if let Some(said) = said {
                assert_eq!(body["message"], said, "{path}{text}");
            }
            assert!(!answer.text().contains("SECRET"), "{path}{text}: {body}");
        }
    }

    // A failed search leaves nothing to select, and a bulk action without a selection is refused.
    app.post("/admin/_action/goods/bulk_delete")
        .json(json!({ "ids": [] }))
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .assert_status(422);
    assert_eq!(json(&app, &admin, "/admin/_rows/goods").await["total"], 3);
}

#[test]
fn a_table_searches_one_way() {
    panel::<0>().check().expect("a hook without searchable columns");
    let error = panel::<2>().check().expect_err("a blank placeholder").to_string();
    assert!(error.contains("search_placeholder"), "{error}");
    let error = panel::<1>()
        .check()
        .expect_err("a hook and a searchable column")
        .to_string();
    assert!(
        error.contains("search_using") && error.contains(".searchable()") && error.contains("`name`"),
        "{error}"
    );
}
