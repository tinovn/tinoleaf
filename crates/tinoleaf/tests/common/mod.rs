//! A small app for the HTTP tests: users with a role and a lock flag, products and categories, one panel.
//! Roles: `admin` uses the panel and every resource; `viewer` lists products and views the visible ones,
//! writes nothing and cannot list categories; `staff` sees only its own products (`query(user)`), creates
//! and edits them, deletes only hidden ones, and lists categories; `customer` may not use the panel.

#![allow(dead_code, reason = "each test file uses a part of the app")]

use laravel::auth::{Authenticatable, RememberToken};
use laravel::db::Builder;
use laravel::foundation::ApplicationBuilder;
use laravel::hash::PasswordHash;
use laravel::model::{self, Faker, IntoCreate, create, factory, model, update};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use serde_json::Value;
use tinoleaf::prelude::*;
use tinoleaf::{Renderer, TinoleafServiceProvider};

laravel::db::migrations!(fn migrations = "tests/fixtures/migrations");

#[model]
#[derive(Authenticatable)]
pub struct User {
    pub id: u64,
    pub name: String,
    pub email: String,
    #[serde(skip)]
    pub password: PasswordHash,
    pub role: String,
    pub is_locked: bool,
    #[serde(skip)]
    pub remember_token: Option<RememberToken>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[factory(User)]
pub struct UserFactory;

impl UserFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<User> {
        create!(User {
            name: fake.name(),
            email: fake.unique().email(),
            password: "password",
            role: "admin",
            is_locked: false,
        })
    }
}

pub async fn user(role: &str) -> User {
    create!(User::factory() { role: role }).await.expect("user")
}

#[model]
pub struct Category {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct Product {
    pub id: u64,
    pub name: String,
    pub sku: String,
    pub category_id: u64,
    pub price: i64,
    pub visible: bool,
    pub owner_id: Option<u64>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

pub async fn category(name: &str) -> Category {
    create!(Category { name: name }).await.expect("category")
}

/// A product of `category`, owned by `owner` when given.
pub async fn product(name: &str, sku: &str, category: &Category, owner: Option<&User>, visible: bool) -> Product {
    create!(Product {
        name: name,
        sku: sku,
        category_id: category.id,
        price: 100_000,
        visible: visible,
        owner_id: owner.map(|owner| owner.id),
    })
    .await
    .expect("product")
}

#[laravel::input(fills = Product)]
#[validate(authenticated)]
pub struct NewProduct {
    #[validate(required.message("Nhập tên sản phẩm."), max_length(120).message("Tên sản phẩm tối đa 120 ký tự."))]
    pub name: String,
    #[validate(required.message("Nhập mã sản phẩm."), unique(Product::sku).message("Mã sản phẩm đã có."))]
    pub sku: String,
    #[validate(required, exists(Category::id))]
    pub category_id: u64,
    #[validate(min_value(0))]
    pub price: i64,
    #[serde(default)]
    pub visible: bool,
}

#[laravel::input(fills = Product)]
#[validate(authenticated)]
pub struct EditProduct {
    #[validate(required.message("Nhập tên sản phẩm."), max_length(120).message("Tên sản phẩm tối đa 120 ký tự."))]
    pub name: Sometimes<String>,
    #[validate(required, unique(Product::sku, ignore = route("key")).message("Mã sản phẩm đã có."))]
    pub sku: Sometimes<String>,
    #[validate(required, exists(Category::id))]
    pub category_id: Sometimes<u64>,
    #[validate(min_value(0))]
    pub price: Sometimes<i64>,
    pub visible: Sometimes<bool>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct NameInput {
    #[validate(required)]
    pub name: String,
}

fn is_admin(user: &User) -> bool {
    user.role == "admin"
}

fn is_staff(user: &User) -> bool {
    user.role == "staff"
}

pub fn can_use_panel(user: &User) -> bool {
    matches!(user.role.as_str(), "admin" | "viewer" | "staff")
}

fn not_locked(user: &User) -> bool {
    !user.is_locked
}

async fn not_written<T>() -> laravel::Result<T> {
    Err(laravel::abort_with(501, "writes come in phase 4"))
}

pub struct ProductResource;

impl Resource for ProductResource {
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
            .column(
                TextColumn::make(Product::name)
                    .label("Sản phẩm")
                    .searchable()
                    .sortable(),
            )
            .column(
                TextColumn::make(Product::category_id)
                    .relationship(Category::name)
                    .label("Danh mục"),
            )
            .column(TextColumn::make(Product::sku).label("Mã").searchable().mono())
            .column(MoneyColumn::make(Product::price).label("Giá").sortable())
            .column(ToggleColumn::make(Product::visible).label("Hiện"))
            .filter(
                SelectFilter::make(Product::category_id)
                    .relationship(Category::name)
                    .label("Danh mục"),
            )
            .filter(TernaryFilter::make(Product::visible).label("Hiện"))
            .action(EditAction)
            .action(DeleteAction)
            .bulk_action(BulkDeleteAction)
    }
    fn form(form: Form<Product>) -> Form<Product> {
        form.field(TextInput::make(Product::name).label("Tên sản phẩm").required())
            .field(TextInput::make(Product::sku).label("Mã").required())
            .field(
                Select::make(Product::category_id)
                    .relationship(Category::name)
                    .label("Danh mục"),
            )
            .field(MoneyInput::make(Product::price).label("Giá"))
            .field(Toggle::make(Product::visible).label("Hiện"))
    }
    fn infolist(infolist: Infolist<Product>) -> Infolist<Product> {
        infolist
            .entry(TextEntry::make(Product::name).label("Tên sản phẩm"))
            .entry(
                TextEntry::make(Product::category_id)
                    .relationship(Category::name)
                    .label("Danh mục"),
            )
            .entry(MoneyEntry::make(Product::price).label("Giá"))
            .entry(BooleanEntry::make(Product::visible).label("Hiện"))
    }
    fn query(user: &User) -> Builder<Product> {
        match is_staff(user) {
            true => Product::query().filter(Product::owner_id.eq(user.id)),
            false => Product::query(),
        }
    }
    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }
    fn can_view(user: &User, record: &Product) -> bool {
        is_admin(user) || is_staff(user) || (user.role == "viewer" && record.visible)
    }
    fn can_create(user: &User) -> bool {
        is_admin(user) || is_staff(user)
    }
    fn can_update(user: &User, _record: &Product) -> bool {
        is_admin(user) || is_staff(user)
    }
    fn can_delete(user: &User, record: &Product) -> bool {
        is_admin(user) || (is_staff(user) && !record.visible)
    }
    async fn create(input: NewProduct) -> laravel::Result<Product> {
        create!(Product { ..input }).await
    }
    async fn update(mut record: Product, input: EditProduct) -> laravel::Result<Product> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: Product) -> laravel::Result<()> {
        // A product whose SKU starts with `LOCKED` cannot be deleted: bulk delete must roll back.
        if record.sku.starts_with("LOCKED") {
            return Err(laravel::abort_with(409, "locked"));
        }
        record.delete().await?;
        Ok(())
    }
    async fn navigation_badge(user: &User) -> laravel::Result<Option<u64>> {
        Ok(is_admin(user).then_some(7))
    }
}

pub struct CategoryResource;

impl Resource for CategoryResource {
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
        // Sorted by a column the table does not show.
        table
            .column(TextColumn::make(Category::name))
            .default_sort(Category::created_at, SortDirection::Asc)
    }
    fn form(form: Form<Category>) -> Form<Category> {
        form.field(TextInput::make(Category::name))
    }
    fn query(user: &User) -> Builder<Category> {
        // Staff do not see the internal category, so no product of theirs may point at it.
        match is_staff(user) {
            true => Category::query().filter(Category::name.ne("Nội bộ")),
            false => Category::query(),
        }
    }
    fn can_view_any(user: &User) -> bool {
        is_admin(user) || is_staff(user)
    }
    fn can_view(user: &User, _record: &Category) -> bool {
        is_admin(user)
    }
    fn can_create(user: &User) -> bool {
        is_admin(user)
    }
    fn can_update(user: &User, _record: &Category) -> bool {
        is_admin(user)
    }
    fn can_delete(user: &User, _record: &Category) -> bool {
        is_admin(user)
    }
    async fn create(_input: NameInput) -> laravel::Result<Category> {
        not_written().await
    }
    async fn update(_record: Category, _input: NameInput) -> laravel::Result<Category> {
        not_written().await
    }
    async fn delete(_record: Category) -> laravel::Result<()> {
        not_written().await
    }
}

/// Products the user may see, with a fixed trend.
async fn product_count(context: WidgetContext<User>) -> laravel::Result<StatValue> {
    let count = ProductResource::query(&context.user).count().await?;
    Ok(StatValue::new(count).trend(12.14))
}

async fn price_total(context: WidgetContext<User>) -> laravel::Result<StatValue> {
    let prices = ProductResource::query(&context.user).pluck(Product::price).await?;
    Ok(prices.iter().sum::<i64>().into())
}

/// Fails with an SQL error, which must not reach the browser.
async fn broken(_: WidgetContext<User>) -> laravel::Result<StatValue> {
    let count = laravel::db::table("bang_khong_co").count().await?;
    Ok(count.into())
}

pub fn panel() -> Panel<User> {
    Panel::make("admin")
        .brand("Tiệm bánh Lá")
        .access(can_use_panel)
        .login_guard(not_locked)
        .navigation_group("Hàng hoá")
        .resource::<ProductResource>()
        .resource::<CategoryResource>()
        .widget(
            StatsWidget::make("tong-quan")
                .stat(Stat::number("Sản phẩm", product_count).icon(Icon::Cube))
                .stat(Stat::money("Tổng giá", price_total).description("mọi sản phẩm")),
        )
        .widget(
            StatsWidget::make("chi-quan-tri")
                .title("Chỉ quản trị")
                .can_view(is_admin)
                .stat(Stat::percent("Tỉ lệ", |_| async {
                    Ok(StatValue::new(2.5).badge("Cần xem", Color::Warning))
                })),
        )
        .widget(StatsWidget::make("hong").stat(Stat::number("Hỏng", broken)))
        .widget(
            StatsWidget::make("chia-cho-khong")
                .can_view(is_admin)
                .stat(Stat::percent("Tỉ lệ huỷ", |_| async {
                    Ok(StatValue::new(f64::NAN))
                })),
        )
        .widget(
            StatsWidget::make("tang-vo-cuc")
                .can_view(is_admin)
                .stat(Stat::number("Đơn", |_| async {
                    Ok(StatValue::new(3).trend(f64::INFINITY))
                })),
        )
        .widget(
            TableWidget::<ProductResource>::latest("san-pham-moi", 2)
                .title("Sản phẩm mới")
                .span(WidgetSpan::Main)
                .column(TextColumn::make(Product::name).description(Product::sku))
                .column(TextColumn::make(Product::category_id).relationship(Category::name)),
        )
        .widget(TableWidget::<CategoryResource>::latest("danh-muc-moi", 5).column(TextColumn::make(Category::name)))
}

/// A stand-in for `tinoleaf-react`, whose bundle the core crate cannot depend on.
pub struct TestRenderer;

impl Renderer for TestRenderer {
    const ID: &'static str = "test";
    const SCHEMA_VERSION: u32 = 1;

    fn assets() -> laravel::embed::Embedded {
        laravel::embed!("tests/fixtures/dist")
    }
}

pub fn configure() -> ApplicationBuilder {
    configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(panel))
}

/// Returns `(DB_CONNECTION, DATABASE_URL)` for the test suite: SQLite by default, or overridden by
/// `TINOLEAF_TEST_DATABASE_URL` (and optionally `TINOLEAF_TEST_DB_CONNECTION`, e.g. `pgsql` / `mysql`).
fn test_database_envs() -> (String, String) {
    match std::env::var("TINOLEAF_TEST_DATABASE_URL")
        .ok()
        .filter(|v| !v.is_empty())
    {
        Some(url) => {
            let connection = std::env::var("TINOLEAF_TEST_DB_CONNECTION")
                .ok()
                .filter(|v| !v.is_empty())
                .unwrap_or_else(|| {
                    if url.starts_with("mysql:") || url.starts_with("mariadb:") {
                        "mysql".to_owned()
                    } else if url.starts_with("postgres:") || url.starts_with("postgresql:") {
                        "pgsql".to_owned()
                    } else {
                        "sqlite".to_owned()
                    }
                });
            (connection, url)
        }
        None => (
            "sqlite".to_owned(),
            "sqlite://tests/storage/testing.sqlite?mode=rwc".to_owned(),
        ),
    }
}

pub fn configure_with(provider: TinoleafServiceProvider<TestRenderer>) -> ApplicationBuilder {
    let (db_connection, database_url) = test_database_envs();
    Application::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_migrations(migrations())
        .with_providers(|providers| {
            providers.add(provider);
        })
        .with_auth(|auth, _| {
            auth.session::<model::Users<User>>();
        })
        .with_routing(|routing, _| {
            routing.web(|route| {
                route.get("/outside", async || "outside the panel");
            });
        })
        .with_envs([
            ("APP_ENV", "testing".to_owned()),
            ("DB_CONNECTION", db_connection),
            ("DATABASE_URL", database_url),
            ("BCRYPT_ROUNDS", "4".to_owned()),
            ("CACHE_STORE", "memory".to_owned()),
            ("SESSION_DRIVER", "memory".to_owned()),
            ("QUEUE_CONNECTION", "sync".to_owned()),
            ("MAIL_MAILER", "log".to_owned()),
            ("OTEL_SDK_DISABLED", "true".to_owned()),
        ])
        .refresh_database()
}

pub fn create() -> Application {
    configure().create()
}

/// Checks a JSON value against one definition of `schema/v1/tinoleaf.schema.json`.
pub fn assert_schema(definition: &str, value: &Value) {
    let path = format!("{}/../../schema/v1/tinoleaf.schema.json", env!("CARGO_MANIFEST_DIR"));
    let mut schema: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    schema["$ref"] = Value::from(format!("#/$defs/{definition}"));
    let validator = jsonschema::draft202012::new(&schema).unwrap();
    let errors: Vec<String> = validator
        .iter_errors(value)
        .map(|error| format!("{} at {}", error, error.instance_path()))
        .collect();
    assert!(
        errors.is_empty(),
        "{definition} does not match schema v1: {errors:#?}\n{value:#}"
    );
}

/// A schema v1 fixture.
pub fn fixture(name: &str) -> Value {
    let path = format!("{}/../../schema/v1/fixtures/{name}.json", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

pub fn assert_security_headers(response: &laravel::testing::TestResponse) {
    response
        .assert_header("x-frame-options", "DENY")
        .assert_header("x-content-type-options", "nosniff")
        .assert_header("referrer-policy", "same-origin")
        .assert_header("cache-control", "no-store")
        .assert_header_contains("content-security-policy", "script-src 'self'")
        .assert_header_contains("content-security-policy", "frame-ancestors 'none'");
}
