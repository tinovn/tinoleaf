//! `Resource::TRANSACTIONAL`: with `false`, no database transaction is open while a write function or an
//! action handler runs, on every write path; the checks and their order stay the same. With the default, each
//! of them runs in one.

mod common;

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, LazyLock};

use common::{
    Category, CategoryResource, EditProduct, NameInput, NewProduct, Product, ProductResource, User, category, product,
    user,
};
use laravel::db::Builder;
use laravel::model::{Column, create, model, update};
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

/// What ran, on which record, and whether a transaction was open.
type Entry = (&'static str, String, bool);

/// Tests share the process, so each one reads only the entries of its own records.
static LOG: LazyLock<Mutex<Vec<Entry>>> = LazyLock::new(Mutex::default);

/// `after_commit` runs its work at once outside a transaction, and holds it until the commit inside one.
async fn in_transaction() -> bool {
    let ran = Arc::new(AtomicBool::new(false));
    let flag = Arc::clone(&ran);
    laravel::db::after_commit(move || async move {
        flag.store(true, Ordering::Relaxed);
        Ok(())
    })
    .await
    .unwrap();
    !ran.load(Ordering::Relaxed)
}

async fn note(what: &'static str, on: &str) {
    let open = in_transaction().await;
    LOG.lock().unwrap().push((what, on.to_owned(), open));
}

/// Whether a transaction was open in each logged call on a record whose name starts with `prefix`.
fn logged(prefix: &str) -> Vec<(&'static str, bool)> {
    LOG.lock()
        .unwrap()
        .iter()
        .filter(|(_, on, _)| on.starts_with(prefix))
        .map(|(what, _, open)| (*what, *open))
        .collect()
}

/// Products deleted for good, with the conflict check on or off.
struct Goods<const TX: bool, const CHECK: bool>;

impl<const TX: bool, const CHECK: bool> Resource for Goods<TX, CHECK> {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "goods";
    const ICON: Icon = Icon::Cube;
    const TRANSACTIONAL: bool = TX;
    const CONFLICT_CHECK: bool = CHECK;

    fn label() -> &'static str {
        "sản phẩm"
    }
    fn plural_label() -> &'static str {
        "Sản phẩm"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        table
            .column(TextColumn::make(Product::name).label("Sản phẩm"))
            .column(MoneyColumn::make(Product::price).label("Giá").editable())
            .action(DeleteAction)
            .action(
                Action::make("renew", "Gia hạn")
                    .can_run(|user: &User, _: &Product| user.role != "viewer")
                    .handle(|_, record: Product| async move {
                        note("action", &record.name).await;
                        Ok(ActionOutcome::success("Đã gia hạn"))
                    }),
            )
            .bulk_action(BulkDeleteAction)
            .bulk_action(
                BulkCustomAction::make("renew-all", "Gia hạn")
                    .can_run(|_: &User, _: &Product| true)
                    .handle_batch(|_, records: Vec<Product>| async move {
                        note("bulk action", &records[0].name).await;
                        Ok(ActionOutcome::success("Đã gia hạn"))
                    }),
            )
            .header_action(
                HeaderAction::make("sync", "Đồng bộ")
                    .confirm_reason("Đồng bộ?", "", 1)
                    .can_run(|_: &User| true)
                    .handle(|ctx: ActionContext<User>| async move {
                        note("header action", &ctx.reason.unwrap_or_default()).await;
                        Ok(ActionOutcome::success("Đã đồng bộ"))
                    }),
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
        note("create", &input.name).await;
        create!(Product { ..input }).await
    }
    async fn update(mut record: Product, input: EditProduct) -> laravel::Result<Product> {
        note("update", &record.name).await;
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: Product) -> laravel::Result<()> {
        note("delete", &record.name).await;
        ProductResource::delete(record).await
    }
}

/// Categories with their products.
struct Shelves<const TX: bool, const CHECK: bool>;

impl<const TX: bool, const CHECK: bool> Resource for Shelves<TX, CHECK> {
    type Model = Category;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "shelves";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "danh mục"
    }
    fn plural_label() -> &'static str {
        "Danh mục"
    }
    fn table(table: Table<Category>) -> Table<Category> {
        table.column(TextColumn::make(Category::name))
    }
    fn form(form: Form<Category>) -> Form<Category> {
        form.field(TextInput::make(Category::name))
    }
    fn query(user: &User) -> Builder<Category> {
        CategoryResource::query(user)
    }
    fn can_view_any(user: &User) -> bool {
        CategoryResource::can_view_any(user)
    }
    fn can_view(user: &User, record: &Category) -> bool {
        CategoryResource::can_view(user, record)
    }
    fn can_create(_: &User) -> bool {
        false
    }
    fn can_update(user: &User, record: &Category) -> bool {
        CategoryResource::can_update(user, record)
    }
    fn can_delete(_: &User, _: &Category) -> bool {
        false
    }
    async fn create(_: NameInput) -> laravel::Result<Category> {
        Err(laravel::abort_with(501, "not used"))
    }
    async fn update(record: Category, _: NameInput) -> laravel::Result<Category> {
        Ok(record)
    }
    async fn delete(_: Category) -> laravel::Result<()> {
        Err(laravel::abort_with(501, "not used"))
    }
    fn relations() -> Vec<RelationManager<Category, User>> {
        vec![
            RelationManager::has_many::<Goods<TX, CHECK>>("products", Product::category_id)
                .title("Sản phẩm")
                .form(|form| {
                    form.field(TextInput::make(Product::name).label("Tên").required())
                        .field(TextInput::make(Product::sku).label("Mã").required())
                        .field(MoneyInput::make(Product::price).label("Giá"))
                })
                .into(),
        ]
    }
}

#[model]
pub struct Cake {
    pub id: u64,
    pub name: String,
    pub owner_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

/// Cakes with a trash. A cake whose name ends with `kẹt` cannot be deleted for good.
struct Cakes<const TX: bool>;

impl<const TX: bool> Resource for Cakes<TX> {
    type Model = Cake;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "cakes";
    const ICON: Icon = Icon::Cube;
    const TRANSACTIONAL: bool = TX;

    fn label() -> &'static str {
        "bánh"
    }
    fn plural_label() -> &'static str {
        "Bánh"
    }
    fn soft_delete_column() -> Option<Column<Cake, Option<Timestamp>>> {
        Some(Cake::deleted_at)
    }
    fn table(table: Table<Cake>) -> Table<Cake> {
        table
            .column(TextColumn::make(Cake::name).label("Bánh"))
            .action(RestoreAction)
            .action(ForceDeleteAction)
            .bulk_action(BulkForceDeleteAction)
    }
    fn form(form: Form<Cake>) -> Form<Cake> {
        form.field(TextInput::make(Cake::name).label("Tên").required())
    }
    fn query(_: &User) -> Builder<Cake> {
        Cake::query()
    }
    fn can_view_any(_: &User) -> bool {
        true
    }
    fn can_view(_: &User, _: &Cake) -> bool {
        true
    }
    fn can_create(_: &User) -> bool {
        true
    }
    fn can_update(_: &User, _: &Cake) -> bool {
        true
    }
    fn can_delete(_: &User, _: &Cake) -> bool {
        true
    }
    fn can_restore(_: &User, _: &Cake) -> bool {
        true
    }
    fn can_force_delete(_: &User, _: &Cake) -> bool {
        true
    }
    async fn create(input: NameInput) -> laravel::Result<Cake> {
        create!(Cake { name: input.name }).await
    }
    async fn update(record: Cake, _: NameInput) -> laravel::Result<Cake> {
        Ok(record)
    }
    async fn delete(record: Cake) -> laravel::Result<()> {
        note("force delete", &record.name).await;
        if record.name.ends_with("kẹt") {
            return Err(laravel::abort_with(409, "stuck"));
        }
        record.delete().await
    }
}

fn app<const TX: bool, const CHECK: bool>() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .access(common::can_use_panel)
            .resource::<Goods<TX, CHECK>>()
            .resource::<Shelves<TX, CHECK>>()
            .resource::<Cakes<TX>>()
    });
    common::configure_with(provider).create()
}

async fn send(app: &Application, user: &User, method: &str, path: &str, body: Value) -> TestResponse {
    let request = match method {
        "POST" => app.post(path),
        "PATCH" => app.patch(path),
        _ => app.delete(path),
    }
    .header("accept", "application/json")
    .acting_as(user);
    match method {
        "DELETE" => request.await,
        _ => request.json(body).await,
    }
}

async fn trashed_cake(name: &str) -> Cake {
    create!(Cake {
        name: name,
        deleted_at: Some(Timestamp::now())
    })
    .await
    .unwrap()
}

/// Every write path once, on records whose names start with `prefix`.
async fn write_everywhere(app: &Application, prefix: &str) -> Vec<(&'static str, bool)> {
    let admin = user("admin").await;
    let shelf = category("Kệ").await;
    let named = |name: &str| format!("{prefix} {name}");
    let new = |name: &str| json!({ "name": named(name), "sku": named(name), "category_id": shelf.id.to_string(), "price": 1 });

    send(app, &admin, "POST", "/admin/_records/goods", new("tạo"))
        .await
        .assert_status(201);
    let item = product(&named("sửa"), &named("sửa"), &shelf, None, true).await;
    let record = format!("/admin/_records/goods/{}", item.id);
    send(app, &admin, "PATCH", &record, json!({ "price": 2 }))
        .await
        .assert_status(200);
    let cell = json!({ "column": "price", "value": 3 });
    send(app, &admin, "PATCH", &format!("{record}/_cell"), cell)
        .await
        .assert_status(200);
    send(
        app,
        &admin,
        "POST",
        "/admin/_action/goods/renew",
        json!({ "key": item.id.to_string() }),
    )
    .await
    .assert_status(200);
    let ids = json!({ "ids": [item.id.to_string()] });
    send(app, &admin, "POST", "/admin/_action/goods/renew-all", ids.clone())
        .await
        .assert_status(200);
    let reason = json!({ "reason": prefix });
    send(app, &admin, "POST", "/admin/_action/goods/sync", reason)
        .await
        .assert_status(200);
    send(app, &admin, "POST", "/admin/_action/goods/bulk_delete", ids)
        .await
        .assert_status(200);

    let children = format!("/admin/_relations/shelves/{}/products/_records", shelf.id);
    let child = send(app, &admin, "POST", &children, new("con")).await;
    child.assert_status(201);
    let key = child.json()["key"].as_str().unwrap().to_owned();
    send(
        app,
        &admin,
        "PATCH",
        &format!("{children}/{key}"),
        json!({ "price": 4 }),
    )
    .await
    .assert_status(200);

    let cake = trashed_cake(&named("bánh")).await;
    let key = json!({ "key": cake.id.to_string() });
    send(app, &admin, "POST", "/admin/_action/cakes/force_delete", key)
        .await
        .assert_status(200);
    logged(prefix)
}

const EVERY_WRITE: [&str; 10] = [
    "create",
    "update",
    "update",
    "action",
    "bulk action",
    "header action",
    "delete",
    "create",
    "update",
    "force delete",
];

#[laravel::test(app = app::<false, false>)]
async fn no_transaction_is_open_while_the_app_writes(app: Application) {
    let ran = write_everywhere(&app, "ngoài-thường").await;
    assert_eq!(ran, EVERY_WRITE.map(|what| (what, false)));
}

#[laravel::test(app = app::<false, true>)]
async fn no_transaction_is_open_with_the_conflict_check_either(app: Application) {
    let ran = write_everywhere(&app, "ngoài-khoá").await;
    assert_eq!(ran, EVERY_WRITE.map(|what| (what, false)));
}

#[laravel::test(app = app::<true, false>)]
async fn every_write_runs_in_a_transaction_by_default(app: Application) {
    const { assert!(<ProductResource as Resource>::TRANSACTIONAL) };
    let ran = write_everywhere(&app, "trong-thường").await;
    assert_eq!(ran, EVERY_WRITE.map(|what| (what, true)));
}

#[laravel::test(app = app::<true, true>)]
async fn every_write_runs_in_a_transaction_with_the_conflict_check(app: Application) {
    let ran = write_everywhere(&app, "trong-khoá").await;
    assert_eq!(ran, EVERY_WRITE.map(|what| (what, true)));
}

#[laravel::test(app = app::<false, true>)]
async fn the_checks_keep_their_order(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let viewer = user("viewer").await;
    let shelf = category("Kệ").await;
    let item = product("thứ tự", "TT", &shelf, None, true).await;
    let record = format!("/admin/_records/goods/{}", item.id);
    let stale = json!({ "_expected_version": format!("v1:{}", "0".repeat(32)), "price": -1 });

    // Permission before the version and the input, the user's scope before permission, the version before the input.
    send(&app, &viewer, "PATCH", &record, stale.clone())
        .await
        .assert_status(403);
    send(&app, &staff, "PATCH", &record, stale.clone())
        .await
        .assert_status(404);
    send(&app, &admin, "PATCH", &record, stale).await.assert_status(409);
    send(&app, &admin, "PATCH", &record, json!({ "price": -1 }))
        .await
        .assert_status(422);
    let run = json!({ "key": item.id.to_string() });
    send(&app, &viewer, "POST", "/admin/_action/goods/renew", run)
        .await
        .assert_status(403);
    assert!(logged("thứ tự").is_empty(), "a refused write calls no write function");
}

#[laravel::test(app = app::<false, false>)]
async fn a_write_that_leaves_the_scope_answers_403_and_stays(app: Application) {
    let staff = user("staff").await;
    let shelf = category("Kệ").await;
    // `NewProduct` sets no owner, so the product a staff member creates is out of their own `query(user)`.
    let body = json!({ "name": "lạc", "sku": "LAC", "category_id": shelf.id.to_string(), "price": 1 });
    send(&app, &staff, "POST", "/admin/_records/goods", body)
        .await
        .assert_status(403);
    let kept = Product::query().filter(Product::sku.eq("LAC")).count().await.unwrap();
    assert_eq!(kept, 1, "nothing undoes a write made outside a transaction");
}

async fn cakes_left(prefix: &str) -> usize {
    let cakes = Cake::query().get().await.unwrap();
    cakes.iter().filter(|cake| cake.name.starts_with(prefix)).count()
}

async fn force_delete_with_a_failure(app: &Application, prefix: &str) {
    let admin = user("admin").await;
    let first = trashed_cake(&format!("{prefix} một")).await;
    let stuck = trashed_cake(&format!("{prefix} kẹt")).await;
    let ids = json!({ "ids": [first.id.to_string(), stuck.id.to_string()] });
    send(app, &admin, "POST", "/admin/_action/cakes/bulk_force_delete", ids)
        .await
        .assert_status(409);
}

#[laravel::test(app = app::<false, false>)]
async fn a_batch_that_fails_keeps_what_it_did(app: Application) {
    force_delete_with_a_failure(&app, "lô-ngoài").await;
    assert_eq!(cakes_left("lô-ngoài").await, 1);
}

#[laravel::test(app = app::<true, false>)]
async fn a_batch_that_fails_in_a_transaction_undoes_everything(app: Application) {
    force_delete_with_a_failure(&app, "lô-trong").await;
    assert_eq!(cakes_left("lô-trong").await, 2);
}

/// `Goods` with a CSV import, which needs the transaction.
struct Imported<const TX: bool>;

impl<const TX: bool> Resource for Imported<TX> {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "goods";
    const ICON: Icon = Icon::Cube;
    const TRANSACTIONAL: bool = TX;

    fn label() -> &'static str {
        "sản phẩm"
    }
    fn plural_label() -> &'static str {
        "Sản phẩm"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        ProductResource::table(table).import_csv(
            CsvImport::<Product, User>::make()
                .can_import(|_: &User| true)
                .column("name", "Tên", true)
                .column("sku", "Mã", true),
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
        ProductResource::create(input).await
    }
    async fn update(record: Product, input: EditProduct) -> laravel::Result<Product> {
        ProductResource::update(record, input).await
    }
    async fn delete(record: Product) -> laravel::Result<()> {
        ProductResource::delete(record).await
    }
}

fn importing<const TX: bool>() -> Result<(), tinoleaf::PanelError> {
    Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<Imported<TX>>()
        .resource::<CategoryResource>()
        .check()
}

#[test]
fn a_csv_import_needs_the_transaction() {
    importing::<true>().expect("an import on a transactional resource");
    let error = importing::<false>()
        .expect_err("an import without a transaction")
        .to_string();
    assert!(error.contains("TRANSACTIONAL"), "{error}");
}
