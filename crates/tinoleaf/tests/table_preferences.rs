//! Boot checks and HTTP integration tests for per-user table customization preferences
//! (`schema/v1` 1.15, `GET|PUT|DELETE {path}/_table-preferences/{table_key}`).

mod common;

use common::{
    Category, CategoryResource, EditProduct, NameInput, NewProduct, Product, ProductResource, TestRenderer, User,
    assert_schema, user,
};
use laravel::db::{self, Builder, col, values};
use laravel::model::{create, update};
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

struct CustomizableProductResource;

impl Resource for CustomizableProductResource {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;

    const SLUG: &'static str = "products";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "sản phẩm"
    }

    fn plural_label() -> &'static str {
        "Sản phẩm"
    }

    fn table(table: Table<Product>) -> Table<Product> {
        table
            .customizable()
            .column(TextColumn::make(Product::name).label("Tên").searchable().sortable())
            .column(TextColumn::make(Product::sku).label("SKU").mono())
            .column(MoneyColumn::make(Product::price).label("Giá").sortable())
            .column(ToggleColumn::make(Product::visible).label("Hiện"))
            .default_hidden(["sku"])
    }

    fn form(form: Form<Product>) -> Form<Product> {
        ProductResource::form(form)
    }

    fn query(user: &User) -> Builder<Product> {
        ProductResource::query(user)
    }

    fn can_view_any(user: &User) -> bool {
        user.role == "admin" || user.role == "staff"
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

struct CompactCategoryResource;

impl Resource for CompactCategoryResource {
    type Model = Category;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;

    const SLUG: &'static str = "categories";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "danh mục"
    }

    fn plural_label() -> &'static str {
        "Danh mục"
    }

    fn table(table: Table<Category>) -> Table<Category> {
        table
            .column(TextColumn::make(Category::name).label("Tên"))
            .column(DateColumn::make(Category::created_at).label("Ngày tạo"))
    }

    fn form(form: Form<Category>) -> Form<Category> {
        CategoryResource::form(form)
    }

    fn query(user: &User) -> Builder<Category> {
        CategoryResource::query(user)
    }

    fn can_view_any(user: &User) -> bool {
        user.role == "admin"
    }

    fn can_view(user: &User, record: &Category) -> bool {
        CategoryResource::can_view(user, record)
    }

    fn can_create(user: &User) -> bool {
        CategoryResource::can_create(user)
    }

    fn can_update(user: &User, record: &Category) -> bool {
        CategoryResource::can_update(user, record)
    }

    fn can_delete(user: &User, record: &Category) -> bool {
        CategoryResource::can_delete(user, record)
    }

    async fn create(input: NameInput) -> laravel::Result<Category> {
        CategoryResource::create(input).await
    }

    async fn update(record: Category, input: NameInput) -> laravel::Result<Category> {
        CategoryResource::update(record, input).await
    }

    async fn delete(record: Category) -> laravel::Result<()> {
        CategoryResource::delete(record).await
    }
}

fn ops_page() -> CustomPage<User> {
    CustomPage::make("ops-board", "Vận hành")
        .can_access(|u: &User| u.role == "admin")
        .table(
            PageTable::<CustomizableProductResource>::make("featured", "Sản phẩm nổi bật").table(|t| {
                t.customizable_compact()
                    .column(TextColumn::make(Product::name).label("Tên"))
                    .column(TextColumn::make(Product::sku).label("SKU"))
                    .column(MoneyColumn::make(Product::price).label("Giá"))
                    .default_hidden(["sku"])
            }),
        )
}

fn admin_panel() -> Panel<User> {
    Panel::make("admin")
        .access(|u: &User| u.role != "customer")
        .table_preferences()
        .resource::<CustomizableProductResource>()
        .resource::<CompactCategoryResource>()
        .custom_page(ops_page())
}

fn unpersisted_panel() -> Panel<User> {
    Panel::make("warehouse")
        .access(|u: &User| u.role != "customer")
        .resource::<CustomizableProductResource>()
        .resource::<CompactCategoryResource>()
}

fn second_persisted_panel() -> Panel<User> {
    Panel::make("branch")
        .access(|u: &User| u.role != "customer")
        .table_preferences()
        .resource::<CustomizableProductResource>()
        .resource::<CompactCategoryResource>()
}

fn create_app() -> Application {
    common::configure_with(
        TinoleafServiceProvider::<TestRenderer>::new()
            .panel(admin_panel)
            .panel(unpersisted_panel)
            .panel(second_persisted_panel),
    )
    .create()
}

async fn get(app: &Application, u: &User, path: &str) -> TestResponse {
    app.get(path).header("accept", "application/json").acting_as(u).await
}

async fn put(app: &Application, u: &User, path: &str, body: Value) -> TestResponse {
    app.put(path)
        .header("accept", "application/json")
        .json(body)
        .acting_as(u)
        .await
}

async fn del(app: &Application, u: &User, path: &str) -> TestResponse {
    app.delete(path).header("accept", "application/json").acting_as(u).await
}

// ---------------------------------------------------------------------------
// Boot-time checks (Panel::check)
// ---------------------------------------------------------------------------

macro_rules! bad_table_resource {
    ($name:ident, $slug:literal, $table_fn:expr) => {
        struct $name;
        impl Resource for $name {
            type Model = Category;
            type User = User;
            type CreateInput = NameInput;
            type UpdateInput = NameInput;
            const SLUG: &'static str = $slug;
            const ICON: Icon = Icon::Tag;
            fn label() -> &'static str {
                "danh mục"
            }
            fn plural_label() -> &'static str {
                "Danh mục"
            }
            fn table(table: Table<Category>) -> Table<Category> {
                ($table_fn)(table)
            }
            fn form(form: Form<Category>) -> Form<Category> {
                CategoryResource::form(form)
            }
            fn query(user: &User) -> Builder<Category> {
                CategoryResource::query(user)
            }
            fn can_view_any(_: &User) -> bool {
                true
            }
            fn can_view(_: &User, _: &Category) -> bool {
                true
            }
            fn can_create(_: &User) -> bool {
                false
            }
            fn can_update(_: &User, _: &Category) -> bool {
                false
            }
            fn can_delete(_: &User, _: &Category) -> bool {
                false
            }
            async fn create(input: NameInput) -> laravel::Result<Category> {
                create!(Category { name: input.name }).await
            }
            async fn update(mut record: Category, input: NameInput) -> laravel::Result<Category> {
                update!(record { name: input.name }).await?;
                Ok(record)
            }
            async fn delete(record: Category) -> laravel::Result<()> {
                record.delete().await?;
                Ok(())
            }
        }
    };
}

bad_table_resource!(UnknownHiddenResource, "cats", |t: Table<Category>| {
    t.customizable()
        .column(TextColumn::make(Category::name).label("Tên"))
        .default_hidden(["ghost_col"])
});

bad_table_resource!(HiddenWithoutCustomizableResource, "cats", |t: Table<Category>| {
    t.column(TextColumn::make(Category::name).label("Tên"))
        .default_hidden(["name"])
});

bad_table_resource!(DuplicateHiddenResource, "cats", |t: Table<Category>| {
    t.customizable()
        .column(TextColumn::make(Category::name).label("Tên"))
        .column(DateColumn::make(Category::created_at).label("Ngày tạo"))
        .default_hidden(["created_at", "created_at"])
});

bad_table_resource!(LockedAndHiddenResource, "cats", |t: Table<Category>| {
    t.customizable()
        .column(TextColumn::make(Category::name).label("Tên"))
        .column(DateColumn::make(Category::created_at).label("Ngày tạo"))
        .default_hidden(["name"])
});

bad_table_resource!(UnknownLockedResource, "cats", |t: Table<Category>| {
    t.customizable()
        .column(TextColumn::make(Category::name).label("Tên"))
        .locked_columns(["missing"])
});

#[test]
fn boot_check_rejects_invalid_customizable_and_default_hidden_declarations() {
    let err = Panel::make("admin")
        .access(|_: &User| true)
        .resource::<UnknownHiddenResource>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        err.contains("`default_hidden` names unknown column `ghost_col`; declare the column on this table first."),
        "unexpected error: {err}"
    );

    let err = Panel::make("admin")
        .access(|_: &User| true)
        .resource::<HiddenWithoutCustomizableResource>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        err.contains("`default_hidden` requires `customizable()` on the same table."),
        "unexpected error: {err}"
    );

    let err = Panel::make("admin")
        .access(|_: &User| true)
        .resource::<DuplicateHiddenResource>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        err.contains("`default_hidden` lists column `created_at` more than once; remove duplicate names."),
        "unexpected error: {err}"
    );

    let err = Panel::make("admin")
        .access(|_: &User| true)
        .resource::<LockedAndHiddenResource>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        err.contains("column `name` cannot be both locked and in `default_hidden`."),
        "unexpected error: {err}"
    );

    let err = Panel::make("admin")
        .access(|_: &User| true)
        .resource::<UnknownLockedResource>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        err.contains("`locked_columns` names unknown column `missing`; declare the column on this table first."),
        "unexpected error: {err}"
    );

    // Custom page PageTable also checks `default_hidden`.
    let bad_custom_page = CustomPage::make("bad-ops", "Lỗi").can_access(|_: &User| true).table(
        PageTable::<CustomizableProductResource>::make("t1", "Bảng").table(|t| {
            t.customizable()
                .column(TextColumn::make(Product::name).label("Tên"))
                .default_hidden(["nope"])
        }),
    );
    let err = Panel::make("admin")
        .access(|_: &User| true)
        .resource::<CustomizableProductResource>()
        .resource::<CompactCategoryResource>()
        .custom_page(bad_custom_page)
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        err.contains("`default_hidden` names unknown column `nope`; declare the column on this table first."),
        "unexpected error: {err}"
    );
}

// ---------------------------------------------------------------------------
// HTTP + security + isolation + drift + rate limit
// ---------------------------------------------------------------------------

#[laravel::test(app = create_app)]
async fn access_control_401_403_404_and_schema_emission(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await; // panel access yes, CustomizableProductResource::can_view_any = false
    let customer = user("customer").await; // panel access no

    // Guest -> 401
    app.get("/admin/_table-preferences/products")
        .header("accept", "application/json")
        .await
        .assert_status(401);

    // No panel access -> 403
    get(&app, &customer, "/admin/_table-preferences/products")
        .await
        .assert_status(403);

    // Panel without table_preferences() -> 404, and schema omits `persisted`
    get(&app, &admin, "/warehouse/_table-preferences/products")
        .await
        .assert_status(404);
    let wh_schema = get(&app, &admin, "/warehouse/_schema?page=products").await;
    wh_schema.assert_ok();
    assert_schema("Page", &wh_schema.json());
    assert!(wh_schema.json()["table"]["customizable"].get("persisted").is_none());
    assert_eq!(
        wh_schema.json()["table"]["customizable"]["locked_columns"],
        json!(["name"])
    );
    assert_eq!(
        wh_schema.json()["table"]["customizable"]["default_hidden_columns"],
        json!(["sku"])
    );

    // Panel WITH table_preferences() emits `persisted: true`
    let admin_schema = get(&app, &admin, "/admin/_schema?page=products").await;
    admin_schema.assert_ok();
    assert_schema("Page", &admin_schema.json());
    assert_eq!(admin_schema.json()["table"]["customizable"]["persisted"], json!(true));

    // Unknown resource or non-customizable resource -> 404
    get(&app, &admin, "/admin/_table-preferences/does-not-exist")
        .await
        .assert_status(404);
    get(&app, &admin, "/admin/_table-preferences/categories")
        .await
        .assert_status(404);

    // User without can_view_any -> 403 (even on PUT with bad JSON: 403 beats 422!)
    get(&app, &viewer, "/admin/_table-preferences/products")
        .await
        .assert_status(403);
    put(
        &app,
        &viewer,
        "/admin/_table-preferences/products",
        json!({"bad": true}),
    )
    .await
    .assert_status(403);
    del(&app, &viewer, "/admin/_table-preferences/products")
        .await
        .assert_status(403);
}

#[laravel::test(app = create_app)]
async fn user_and_panel_isolation_crud_and_deploy_drift(app: Application) {
    let staff_a = user("staff").await;
    let staff_b = user("staff").await;

    // Initial GET returns table defaults
    let initial = get(&app, &staff_a, "/admin/_table-preferences/products").await;
    initial.assert_ok();
    assert_schema("TablePreferencePayload", &initial.json());
    assert_eq!(
        initial.json(),
        json!({
            "column_order": ["name", "sku", "price", "visible"],
            "hidden_columns": ["sku"],
            "density": "default"
        })
    );

    // User A saves custom order, hides `price`, switches to `compact`
    let saved = put(
        &app,
        &staff_a,
        "/admin/_table-preferences/products",
        json!({
            "column_order": ["name", "price", "visible", "sku"],
            "hidden_columns": ["price"],
            "density": "compact"
        }),
    )
    .await;
    saved.assert_ok();
    assert_schema("TablePreferencePayload", &saved.json());
    assert_eq!(saved.json()["density"], json!("compact"));
    assert_eq!(saved.json()["hidden_columns"], json!(["price"]));

    // User A reads back saved preference
    let reloaded = get(&app, &staff_a, "/admin/_table-preferences/products").await;
    reloaded.assert_ok();
    assert_eq!(reloaded.json(), saved.json());

    // User B on the same panel still sees defaults (strict user isolation)
    let other_user = get(&app, &staff_b, "/admin/_table-preferences/products").await;
    other_user.assert_ok();
    assert_eq!(other_user.json(), initial.json());

    // User A on another panel (`branch`) still sees defaults (strict panel isolation)
    let other_panel = get(&app, &staff_a, "/branch/_table-preferences/products").await;
    other_panel.assert_ok();
    assert_eq!(other_panel.json(), initial.json());

    // Simulate deploy drift: DB row contains removed column `legacy_col` and misses newly added `visible`
    db::table(tinoleaf::table_preferences::TABLE)
        .filter(col("panel_id").eq("admin"))
        .filter(col("user_id").eq(staff_a.id.to_string()))
        .filter(col("table_key").eq("products"))
        .update(values! {
            column_order: r#"["legacy_col","price","name"]"#,
            hidden_columns: r#"["legacy_col","name","price"]"#,
        })
        .await
        .unwrap();

    let drifted = get(&app, &staff_a, "/admin/_table-preferences/products").await;
    drifted.assert_ok();
    assert_schema("TablePreferencePayload", &drifted.json());
    // `legacy_col` stripped, locked `name` stripped from hidden, missing `sku` and `visible` appended in order
    assert_eq!(
        drifted.json(),
        json!({
            "column_order": ["price", "name", "sku", "visible"],
            "hidden_columns": ["price"],
            "density": "compact"
        })
    );

    // DELETE resets to default and is idempotent
    del(&app, &staff_a, "/admin/_table-preferences/products")
        .await
        .assert_status(204);
    del(&app, &staff_a, "/admin/_table-preferences/products")
        .await
        .assert_status(204);
    let after_reset = get(&app, &staff_a, "/admin/_table-preferences/products").await;
    after_reset.assert_ok();
    assert_eq!(after_reset.json(), initial.json());
}

#[laravel::test(app = create_app)]
async fn validation_rejects_locked_unknown_duplicate_extra_and_oversized_payloads(app: Application) {
    let admin = user("admin").await;

    // Locked column in hidden_columns -> 422
    put(
        &app,
        &admin,
        "/admin/_table-preferences/products",
        json!({
            "column_order": ["name", "sku", "price", "visible"],
            "hidden_columns": ["name"],
            "density": "default"
        }),
    )
    .await
    .assert_status(422);

    // Unknown / sensitive column -> 422
    put(
        &app,
        &admin,
        "/admin/_table-preferences/products",
        json!({
            "column_order": ["name", "password"],
            "hidden_columns": [],
            "density": "default"
        }),
    )
    .await
    .assert_status(422);

    // Duplicate column -> 422
    put(
        &app,
        &admin,
        "/admin/_table-preferences/products",
        json!({
            "column_order": ["name", "name"],
            "hidden_columns": [],
            "density": "default"
        }),
    )
    .await
    .assert_status(422);

    // Invalid density -> 422
    put(
        &app,
        &admin,
        "/admin/_table-preferences/products",
        json!({
            "column_order": ["name"],
            "hidden_columns": [],
            "density": "dense"
        }),
    )
    .await
    .assert_status(422);

    // Extra field (e.g. attempting to pass user_id) -> 422
    put(
        &app,
        &admin,
        "/admin/_table-preferences/products",
        json!({
            "column_order": ["name"],
            "hidden_columns": [],
            "density": "default",
            "user_id": "999"
        }),
    )
    .await
    .assert_status(422);

    // Body > 16 KB -> 422
    let huge = "a".repeat(17 * 1024);
    put(
        &app,
        &admin,
        "/admin/_table-preferences/products",
        json!({
            "column_order": [huge],
            "hidden_columns": [],
            "density": "default"
        }),
    )
    .await
    .assert_status(422);
}

#[laravel::test(app = create_app)]
async fn custom_page_table_preferences_respect_can_access_and_default_density(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await; // cannot access ops-board

    // Staff denied by custom page can_access -> 403
    get(&app, &staff, "/admin/_table-preferences/page--ops-board--featured")
        .await
        .assert_status(403);

    // Admin sees compact default density from customizable_compact()
    let got = get(&app, &admin, "/admin/_table-preferences/page--ops-board--featured").await;
    got.assert_ok();
    assert_eq!(
        got.json(),
        json!({
            "column_order": ["name", "sku", "price"],
            "hidden_columns": ["sku"],
            "density": "compact"
        })
    );

    // Admin updates and reloads
    put(
        &app,
        &admin,
        "/admin/_table-preferences/page--ops-board--featured",
        json!({
            "column_order": ["name", "price", "sku"],
            "hidden_columns": [],
            "density": "default"
        }),
    )
    .await
    .assert_ok();

    let updated = get(&app, &admin, "/admin/_table-preferences/page--ops-board--featured").await;
    updated.assert_ok();
    assert_eq!(updated.json()["density"], json!("default"));
    assert_eq!(updated.json()["hidden_columns"], json!([]));
}

#[laravel::test(app = create_app)]
async fn put_is_rate_limited_to_30_requests_per_minute_per_user(app: Application) {
    let admin = user("admin").await;
    let payload = json!({
        "column_order": ["name", "sku", "price", "visible"],
        "hidden_columns": ["sku"],
        "density": "default"
    });
    for _ in 0..30 {
        put(&app, &admin, "/admin/_table-preferences/products", payload.clone())
            .await
            .assert_ok();
    }
    let limited = put(&app, &admin, "/admin/_table-preferences/products", payload).await;
    limited.assert_status(429);
    assert!(limited.header("retry-after").is_some());
}
