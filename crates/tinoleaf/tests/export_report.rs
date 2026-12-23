//! `CsvExport::on_exported`: the hook gets what the file holds before the file is sent, and an error of the
//! hook means no file.

mod common;

use std::sync::{LazyLock, Mutex};

use common::{CategoryResource, EditProduct, NewProduct, Product, ProductResource, User, category, product, user};
use laravel::db::Builder;
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

/// Every report of the running test, with the id of the user it was for.
static REPORTS: LazyLock<Mutex<Vec<(u64, ExportReport)>>> = LazyLock::new(Mutex::default);

/// Waits, as a call to another service does, then refuses staff.
async fn record(user: &User, report: ExportReport) -> laravel::Result<()> {
    tokio::task::yield_now().await;
    REPORTS.lock().unwrap().push((user.id, report));
    match user.role.as_str() {
        "staff" => Err(laravel::abort_with(503, "audit log is down")),
        _ => Ok(()),
    }
}

/// The tests share `REPORTS`: each holds this while it runs, and starts with none.
async fn turn() -> tokio::sync::MutexGuard<'static, ()> {
    static TURN: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let turn = TURN.lock().await;
    REPORTS.lock().unwrap().clear();
    turn
}

fn reports(user: &User) -> Vec<Value> {
    let reports = REPORTS.lock().unwrap();
    let of_user = reports.iter().filter(|(id, _)| *id == user.id);
    of_user
        .map(|(_, report)| serde_json::to_value(report).unwrap())
        .collect()
}

struct Goods;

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
        table
            .column(
                TextColumn::make(Product::name)
                    .label("Sản phẩm")
                    .searchable()
                    .sortable(),
            )
            .column(TextColumn::make(Product::sku).label("Mã").mask(1, 1))
            .column(MoneyColumn::make(Product::price).label("Giá").sortable())
            .filter(TernaryFilter::make(Product::visible).label("Hiện"))
            .advanced_filters()
            .tab(TableTab::all("Tất cả"))
            .tab(
                TableTab::<Product, User>::make("shown", "Đang hiện")
                    .query(|query, _| query.filter(Product::visible.eq(true)))
                    .default_sort(Product::name, SortDirection::Asc),
            )
            .export_csv(
                CsvExport::make()
                    .can_export(|user: &User| user.role != "viewer")
                    .can_export_unmasked(|user: &User| user.role == "admin")
                    .on_exported(record),
            )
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

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .access(common::can_use_panel)
            .resource::<Goods>()
            .resource::<CategoryResource>()
    });
    common::configure_with(provider).create()
}

async fn export(app: &Application, user: &User, query: &str) -> TestResponse {
    app.get(format!("/admin/_export/goods{query}"))
        .header("accept", "application/json")
        .acting_as(user)
        .await
}

#[laravel::test(app = app)]
async fn the_report_says_what_the_file_holds(app: Application) {
    let _turn = turn().await;
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let first = product("Bánh dâu", "DAU", &cakes, None, true).await;
    product("Bánh sữa", "SUA", &cakes, None, true).await;
    product("Bánh ẩn", "AN", &cakes, None, false).await;

    // Nothing asked: the default tab, its order, masked values.
    export(&app, &admin, "").await.assert_ok();
    // Everything asked. `%7B…%7D` is `{"match":"all","rules":[{"field":"price","op":"gte","value":1000}]}`.
    let rules = "%7B%22match%22%3A%22all%22%2C%22rules%22%3A%5B%7B%22field%22%3A%22price%22%2C%22op%22%3A%22gte%22%2C%22value%22%3A1000%7D%5D%7D";
    let query =
        format!("?q=%20B%C3%A1nh%20&filter[visible]=true&tab=shown&sort=price&dir=desc&unmasked=1&rules={rules}");
    let file = export(&app, &admin, &query).await;
    file.assert_ok();
    assert!(file.text().contains("SUA"), "the unmasked file: {}", file.text());
    // Selected rows, in the own order of the tab.
    export(&app, &admin, &format!("?tab=shown&ids[]={}", first.id))
        .await
        .assert_ok();

    let nothing = json!({
        "rows": 3, "unmasked": false, "ids": [], "tab": "all", "search": "", "filters": {}, "rules": null,
        "trashed": null, "sort": { "column": "id", "direction": "desc" },
    });
    let everything = json!({
        "rows": 2, "unmasked": true, "ids": [], "tab": "shown", "search": "Bánh", "filters": { "visible": "true" },
        "rules": { "match": "all", "rules": [{ "field": "price", "op": "gte", "value": 1000 }] },
        "trashed": null, "sort": { "column": "price", "direction": "desc" },
    });
    let selected = json!({
        "rows": 1, "unmasked": false, "ids": [first.id.to_string()], "tab": "shown", "search": "", "filters": {},
        "rules": null, "trashed": null, "sort": { "column": "name", "direction": "asc" },
    });
    assert_eq!(reports(&admin), [nothing, everything, selected]);
}

#[laravel::test(app = app)]
async fn no_file_is_returned_when_the_hook_fails(app: Application) {
    let _turn = turn().await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    product("Bánh dâu", "DAU", &cakes, None, true).await;

    let refused = export(&app, &staff, "").await;
    refused.assert_status(503);
    assert!(refused.header("content-disposition").is_none());
    assert!(!refused.text().contains("Bánh dâu"), "{}", refused.text());
    assert_eq!(reports(&staff).len(), 1);
}

#[laravel::test(app = app)]
async fn the_hook_runs_only_for_a_complete_file(app: Application) {
    let _turn = turn().await;
    let viewer = user("viewer").await;
    let staff = user("staff").await;
    export(&app, &viewer, "").await.assert_status(403);
    export(&app, &staff, "?unmasked=1").await.assert_status(403);
    export(&app, &staff, "?sort=nope").await.assert_status(422);
    assert!(reports(&viewer).is_empty());
    assert!(reports(&staff).is_empty());
}
