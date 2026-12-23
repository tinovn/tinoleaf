//! A panel that cannot work stops the app at boot, with a message saying how to fix it.

mod common;

use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};

use common::{EditProduct, NewProduct, Product, ProductResource, TestRenderer, User, panel};
use laravel::db::Builder;
use laravel::foundation::ApplicationBuilder;
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

/// An app this test boots gets a SQLite database in a folder of its own: on the shared test database its boot
/// would wait for the write lock of the other tests' open transactions, and time out. Returns the folder to
/// remove afterwards (the framework names the file itself, per test process).
fn own_database(builder: ApplicationBuilder) -> (ApplicationBuilder, PathBuf) {
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let dir = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(format!(
        "boot-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    std::fs::create_dir_all(&dir).expect("a folder for the test database");
    let url = format!("sqlite://{}/boot.sqlite?mode=rwc", dir.display());
    let builder = builder.with_envs([("DB_CONNECTION", "sqlite".to_owned()), ("DATABASE_URL", url)]);
    (builder, dir)
}

async fn boot(builder: ApplicationBuilder) -> laravel::Result<()> {
    let (builder, dir) = own_database(builder);
    let booted = builder.create().boot().await.map(drop);
    let _ = std::fs::remove_dir_all(&dir);
    booted
}

async fn boot_error(provider: TinoleafServiceProvider<TestRenderer>) -> String {
    boot(common::configure_with(provider))
        .await
        .expect_err("booting must fail")
        .to_string()
}

fn without_access() -> Panel<User> {
    Panel::make("admin")
        .resource::<common::ProductResource>()
        .resource::<common::CategoryResource>()
}

fn second_panel() -> Panel<User> {
    panel().path("/staff")
}

fn bad_asset_prefix() -> Panel<User> {
    panel().asset_prefix("rust/")
}

#[laravel::test]
async fn a_panel_without_access_does_not_boot() {
    let error = boot_error(TinoleafServiceProvider::new().panel(without_access)).await;
    assert!(error.contains("no `access(..)`"), "{error}");
}

#[test]
fn two_panels_on_one_path_do_not_start() {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(panel).panel(panel);
    let error = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        common::configure_with(provider).create()
    }))
    .expect_err("the router refuses the second panel's routes");
    let message = error.downcast_ref::<String>().cloned().unwrap_or_default();
    assert!(
        message.contains("`POST /admin/_login` is registered twice"),
        "{message}"
    );
}

#[laravel::test]
async fn two_panels_with_one_id_do_not_boot() {
    let error = boot_error(TinoleafServiceProvider::new().panel(panel).panel(second_panel)).await;
    assert!(error.contains("two panels use the id `admin`"), "{error}");
}

fn nested_panel() -> Panel<User> {
    Panel::make("stock").path("/admin/stock").access(common::can_use_panel)
}

fn vendor_panel() -> Panel<User> {
    Panel::make("assets").path("/vendor").access(common::can_use_panel)
}

fn side_panel() -> Panel<User> {
    Panel::make("administration").access(common::can_use_panel)
}

fn grey_panel() -> Panel<User> {
    panel().brand_color("grey")
}

#[laravel::test]
async fn a_brand_colour_that_is_not_hex_does_not_boot() {
    let error = boot_error(TinoleafServiceProvider::new().panel(grey_panel)).await;
    assert!(
        error.contains("brand_color `grey` must be `#` and six hex digits"),
        "{error}"
    );
}

fn polling_without_inbox() -> Panel<User> {
    panel().notifications_poll_seconds(60)
}

fn polling_too_often() -> Panel<User> {
    panel().database_notifications().notifications_poll_seconds(5)
}

#[laravel::test]
async fn notification_polling_needs_the_inbox_and_30_to_300_seconds() {
    let error = boot_error(TinoleafServiceProvider::new().panel(polling_without_inbox)).await;
    assert!(error.contains("without database_notifications()"), "{error}");
    let error = boot_error(TinoleafServiceProvider::new().panel(polling_too_often)).await;
    assert!(
        error.contains("notifications_poll_seconds(5) must be 30 to 300"),
        "{error}"
    );
}

#[laravel::test]
async fn nested_panels_do_not_boot() {
    let error = boot_error(TinoleafServiceProvider::new().panel(panel).panel(nested_panel)).await;
    assert!(error.contains("`/admin` and `/admin/stock` are nested"), "{error}");
}

#[laravel::test]
async fn a_panel_under_vendor_does_not_boot() {
    let error = boot_error(TinoleafServiceProvider::new().panel(vendor_panel)).await;
    assert!(error.contains("is under `/vendor`"), "{error}");
}

#[laravel::test]
async fn panels_of_one_user_type_side_by_side_boot() {
    boot(common::configure_with(
        TinoleafServiceProvider::new().panel(panel).panel(side_panel),
    ))
    .await
    .expect("`/administration` is not inside `/admin`");
}

#[laravel::test]
async fn the_test_app_boots() {
    boot(common::configure()).await.expect("the test app boots");
}

#[laravel::test]
async fn a_cache_store_that_keeps_nothing_does_not_boot() {
    let error = boot(common::configure().with_envs([("CACHE_STORE", "discard")]))
        .await
        .expect_err("booting must fail")
        .to_string();
    assert!(error.contains("keeps nothing"), "{error}");
}

/// A second resource for `Product`, which a panel refuses: titles and choices are found by model.
struct HiddenProducts;

impl Resource for HiddenProducts {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "hidden-products";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "sản phẩm ẩn"
    }
    fn plural_label() -> &'static str {
        "Sản phẩm ẩn"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        ProductResource::table(table)
    }
    fn form(form: Form<Product>) -> Form<Product> {
        ProductResource::form(form)
    }
    fn query(user: &User) -> Builder<Product> {
        ProductResource::query(user)
    }
    fn can_view_any(_user: &User) -> bool {
        false
    }
    fn can_view(_user: &User, _record: &Product) -> bool {
        false
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(_user: &User, _record: &Product) -> bool {
        false
    }
    fn can_delete(_user: &User, _record: &Product) -> bool {
        false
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

/// A resource at the slug the profile page takes.
struct ProfileProducts;

impl Resource for ProfileProducts {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "profile";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "sản phẩm ẩn"
    }
    fn plural_label() -> &'static str {
        "Sản phẩm ẩn"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        ProductResource::table(table)
    }
    fn form(form: Form<Product>) -> Form<Product> {
        ProductResource::form(form)
    }
    fn query(user: &User) -> Builder<Product> {
        ProductResource::query(user)
    }
    fn can_view_any(_user: &User) -> bool {
        false
    }
    fn can_view(_user: &User, _record: &Product) -> bool {
        false
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(_user: &User, _record: &Product) -> bool {
        false
    }
    fn can_delete(_user: &User, _record: &Product) -> bool {
        false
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

#[test]
fn the_profile_options_are_checked() {
    let fails = |panel: Panel<User>, want: &str| {
        let error = panel.check().expect_err(want).to_string();
        assert!(error.contains(want), "{error}");
    };
    fails(
        panel().profile(Profile::new()).resource::<ProfileProducts>(),
        "the slug `profile` is the profile page's",
    );
    fails(
        panel().environment_label("a".repeat(41)),
        "environment_label must be 1 to 40 characters",
    );
    fails(
        panel().profile(Profile::new().password_min_length(6)),
        "password_min_length(6) must be 8 to 128",
    );
    fails(
        panel().profile(Profile::new().two_factor("Tiệm: Lá")),
        "two_factor(issuer) needs 1 to 60 characters without `:`",
    );
    // Without a profile the slug passes: the check goes on to the second resource for `Product`.
    fails(
        panel().resource::<ProfileProducts>(),
        "two resources use the model `Product`",
    );
}

#[test]
fn two_resources_for_one_model_do_not_boot() {
    let error = panel()
        .resource::<HiddenProducts>()
        .check()
        .expect_err("a model has one resource in a panel");
    let message = error.to_string();
    assert!(
        message.contains("two resources use the model `Product`; a model has one resource in a panel."),
        "{error}"
    );
}

#[test]
fn widget_ids_and_table_widget_resources_are_checked() {
    let bad_id = panel().widget(StatsWidget::<User>::make("Tổng quan"));
    assert!(
        bad_id
            .check()
            .unwrap_err()
            .to_string()
            .contains("widget id `Tổng quan`")
    );
    let twice = panel().widget(StatsWidget::<User>::make("tong-quan"));
    assert!(
        twice
            .check()
            .unwrap_err()
            .to_string()
            .contains("two widgets use the id `tong-quan`")
    );
    let missing = Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<common::CategoryResource>()
        .widget(TableWidget::<ProductResource>::latest("san-pham", 5));
    assert!(
        missing
            .check()
            .unwrap_err()
            .to_string()
            .contains("reads the resource `products`")
    );
    // Owners are users, and the panel has no resource for them.
    let unrelated = panel().widget(
        TableWidget::<ProductResource>::latest("san-pham", 5)
            .column(TextColumn::make(Product::owner_id).relationship(User::email)),
    );
    let error = unrelated.check().unwrap_err().to_string();
    assert!(error.contains("`widget san-pham` uses a relationship to"), "{error}");
    let too_many = panel().widget(TableWidget::<ProductResource>::latest("nhieu", 500));
    let error = too_many.check().unwrap_err().to_string();
    assert!(
        error.contains("widget `nhieu` shows 500 rows; use 1 to 100."),
        "{error}"
    );
}

#[test]
fn demo_logins_are_checked() {
    panel()
        .demo_login("Quản trị", "a@example.com", "x")
        .check()
        .expect("one demo login is valid");
    let six = (0..6).fold(panel(), |p, i| {
        p.demo_login(format!("Tài khoản {i}"), format!("u{i}@example.com"), "x")
    });
    let error = six.check().expect_err("six demo logins").to_string();
    assert!(error.contains("at most 5"), "{error}");
    for (label, email, password) in [
        ("", "a@example.com", "x"),
        ("Quản trị", "", "x"),
        ("Quản trị", "a@example.com", ""),
    ] {
        let error = panel()
            .demo_login(label, email, password)
            .check()
            .expect_err("incomplete demo login")
            .to_string();
        assert!(error.contains("demo login"), "{error}");
    }
}

#[test]
fn asset_prefix_is_checked() {
    for valid in ["", "/rust", "/app/rust", "/v1.0/admin_ui"] {
        panel()
            .asset_prefix(valid)
            .check()
            .unwrap_or_else(|e| panic!("expected `{valid}` to be valid, got {e}"));
    }
    for invalid in [
        "/",
        "rust",
        "/rust/",
        "//evil.com",
        "/rust//sub",
        r"/\evil.com",
        "/rust?a=1",
        "/rust#frag",
        "/rust\"x",
        "/rust admin",
        "/rust\n",
        "https://example.com",
    ] {
        let error = panel()
            .asset_prefix(invalid)
            .check()
            .expect_err(&format!("expected `{invalid}` to be rejected"))
            .to_string();
        assert!(error.contains("asset_prefix"), "for `{invalid}`: {error}");
    }
}

#[laravel::test]
async fn an_invalid_asset_prefix_does_not_boot() {
    let error = boot_error(TinoleafServiceProvider::new().panel(bad_asset_prefix)).await;
    assert!(error.contains("asset_prefix `rust/`"), "{error}");
}

/// Products with a file field or image column that cannot work, one way for each `CASE`.
struct OddFiles<const CASE: u8>;

impl<const CASE: u8> Resource for OddFiles<CASE> {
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
        let table = table.column(TextColumn::make(Product::name));
        if CASE == 1 {
            table.column(ImageColumn::make(Product::sku))
        } else {
            table
        }
    }
    fn form(form: Form<Product>) -> Form<Product> {
        let form = form.field(TextInput::make(Product::name));
        match CASE {
            0 => form.field(FileUpload::make(Product::sku).accepted_types(["image/svg+xml"])),
            2 => form.field(FileUpload::make(Product::sku).image().directory("../secrets")),
            3 => form.field(FileUpload::make(Product::sku)),
            4 => form.field(
                FileUpload::make(Product::sku)
                    .image()
                    .accepted_types(["application/pdf"]),
            ),
            _ => form,
        }
    }
    fn query(user: &User) -> Builder<Product> {
        ProductResource::query(user)
    }
    fn can_view_any(_user: &User) -> bool {
        true
    }
    fn can_view(_user: &User, _record: &Product) -> bool {
        true
    }
    fn can_create(_user: &User) -> bool {
        true
    }
    fn can_update(_user: &User, _record: &Product) -> bool {
        true
    }
    fn can_delete(_user: &User, _record: &Product) -> bool {
        true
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

fn odd_files<const CASE: u8>() -> String {
    Panel::<User>::make("admin")
        .access(common::can_use_panel)
        .resource::<OddFiles<CASE>>()
        .check()
        .expect_err("the files cannot work")
        .to_string()
}

#[test]
fn file_fields_that_could_run_script_or_leave_their_folder_do_not_boot() {
    assert!(
        odd_files::<0>().contains("`image/svg+xml` can run script"),
        "{}",
        odd_files::<0>()
    );
    assert!(
        odd_files::<1>().contains("has no `FileUpload` field `sku`"),
        "{}",
        odd_files::<1>()
    );
    assert!(
        odd_files::<2>().contains("directory(\"../secrets\")"),
        "{}",
        odd_files::<2>()
    );
    assert!(odd_files::<3>().contains("accepts no type"), "{}", odd_files::<3>());
    assert!(
        odd_files::<4>().contains("is image() but accepts `application/pdf`"),
        "{}",
        odd_files::<4>()
    );
}

fn reset_panel() -> Panel<User> {
    panel().password_reset(PasswordReset::make())
}

#[test]
fn password_reset_settings_outside_their_bounds_do_not_boot() {
    let error = |panel: Panel<User>| panel.check().expect_err("must not boot").to_string();
    assert!(
        error(panel().password_reset(PasswordReset::make().ttl_minutes(10)))
            .contains("ttl_minutes(10) must be 15 to 120"),
    );
    assert!(error(panel().password_reset(PasswordReset::make().ttl_minutes(121))).contains("must be 15 to 120"));
    assert!(
        error(panel().password_reset(PasswordReset::make().min_password_length(6)))
            .contains("min_password_length(6) must be 8 to 128")
    );
    let weaker = error(
        panel()
            .profile(Profile::new().password_min_length(14))
            .password_reset(PasswordReset::make().min_password_length(10)),
    );
    assert!(
        weaker.contains("below the profile's password_min_length(14)"),
        "{weaker}"
    );
    let host = error(panel().password_reset(PasswordReset::make().base_url("shop.example.com")));
    assert!(host.contains("must be an absolute http(s) URL"), "{host}");
    panel()
        .profile(Profile::new().password_min_length(14))
        .password_reset(PasswordReset::make())
        .check()
        .expect("the reset form asks what the profile asks");
}

#[test]
fn the_password_reset_pages_keep_their_slugs() {
    let error = panel()
        .custom_page(CustomPage::make("forgot-password", "Quên"))
        .password_reset(PasswordReset::make())
        .check()
        .expect_err("must not boot")
        .to_string();
    assert!(
        error.contains("the slug `forgot-password` is the password reset page's"),
        "{error}"
    );
}

#[laravel::test]
async fn password_reset_needs_a_long_app_key() {
    let error = boot(
        common::configure_with(TinoleafServiceProvider::new().panel(reset_panel))
            .with_envs([("APP_KEY", "base64:short")]),
    )
    .await
    .expect_err("booting must fail")
    .to_string();
    assert!(error.contains("shorter than 32 characters"), "{error}");
    boot(common::configure_with(
        TinoleafServiceProvider::new().panel(reset_panel),
    ))
    .await
    .expect("the test app key is long enough");
    // A fresh install has no key yet: the boot goes on so that `key:generate` can run.
    boot(common::configure_with(TinoleafServiceProvider::new().panel(reset_panel)).with_envs([("APP_KEY", "")]))
        .await
        .expect("a missing key does not stop the boot");
}

struct SignsNobodyIn;

impl SignInProvider<User> for SignsNobodyIn {
    async fn password(
        &self,
        _email: &str,
        _password: &laravel::hash::Password,
        _request: &SignInRequest,
    ) -> laravel::Result<SignIn<User>> {
        Ok(SignIn::Refused(None))
    }
}

#[laravel::test]
async fn a_sign_in_provider_does_not_boot_beside_tinoleafs_own_codes() {
    let with_codes = || {
        Panel::<User>::make("warehouse")
            .access(|_| true)
            .profile(Profile::new().two_factor("Tiệm bánh Lá"))
    };
    let error = boot_error(
        TinoleafServiceProvider::new()
            .panel(|| panel().sign_in(SignsNobodyIn))
            .panel(with_codes),
    )
    .await;
    assert!(
        error.contains("panel `admin`") && error.contains("two_factor(..)") && error.contains("`warehouse`"),
        "{error}"
    );
    boot(common::configure_with(
        TinoleafServiceProvider::new()
            .panel(|| panel().sign_in(SignsNobodyIn))
            .panel(|| {
                Panel::<User>::make("warehouse")
                    .access(|_| true)
                    .profile(Profile::new())
            }),
    ))
    .await
    .expect("a profile without two_factor boots beside a provider");
}

#[laravel::test]
async fn a_login_ip_limit_of_zero_does_not_boot() {
    let error = boot_error(TinoleafServiceProvider::new().panel(|| panel().login_ip_limit(0))).await;
    assert!(error.contains("login_ip_limit(0)"), "{error}");
}
