//! Global search resource declarations, `Panel::global_search_placeholder`, and boot-time
//! `Panel::check()` validation for searchable string columns and sensitive fields.

mod common;

use common::{CategoryResource, NameInput, Product, ProductResource, User, can_use_panel, category, product};
use laravel::db::Builder;
use laravel::model::{Column, model};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use tinoleaf::PanelError;
use tinoleaf::prelude::*;

#[model(table = "users")]
pub struct SensitiveAccount {
    pub id: u64,
    pub name: String,
    pub email: String,
    pub password: String,
    pub remember_token: String,
    pub two_factor_secret: String,
    pub recovery_codes: String,
    pub api_token: String,
    pub cccd: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

struct SearchableProductResource;

impl Resource for SearchableProductResource {
    type Model = Product;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "searchable-products";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "sản phẩm"
    }
    fn plural_label() -> &'static str {
        "Sản phẩm"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        table.column(TextColumn::make(Product::name).label("Sản phẩm"))
    }
    fn form(form: Form<Product>) -> Form<Product> {
        form.field(TextInput::make(Product::name).label("Tên").required())
    }
    fn globally_searchable_columns() -> &'static [Column<Product, String>] {
        &[Product::name, Product::sku]
    }
    fn global_search_subtitle(record: &Product) -> Option<String> {
        Some(format!("SKU: {}", record.sku))
    }
    fn query(_user: &User) -> Builder<Product> {
        Product::query()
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
    async fn create(_input: NameInput) -> laravel::Result<Product> {
        Err(laravel::abort_with(501, "unused"))
    }
    async fn update(record: Product, _input: NameInput) -> laravel::Result<Product> {
        Ok(record)
    }
    async fn delete(_record: Product) -> laravel::Result<()> {
        Ok(())
    }
}

macro_rules! bad_search_resource {
    ($name:ident, $slug:literal, $cols:expr) => {
        struct $name;

        impl Resource for $name {
            type Model = SensitiveAccount;
            type User = User;
            type CreateInput = NameInput;
            type UpdateInput = NameInput;
            const SLUG: &'static str = $slug;
            const ICON: Icon = Icon::Users;

            fn label() -> &'static str {
                "tài khoản"
            }
            fn plural_label() -> &'static str {
                "Tài khoản"
            }
            fn table(table: Table<SensitiveAccount>) -> Table<SensitiveAccount> {
                table.column(TextColumn::make(SensitiveAccount::name).label("Tên"))
            }
            fn form(form: Form<SensitiveAccount>) -> Form<SensitiveAccount> {
                form.field(TextInput::make(SensitiveAccount::name).label("Tên").required())
            }
            fn globally_searchable_columns() -> &'static [Column<SensitiveAccount, String>] {
                $cols
            }
            fn query(_user: &User) -> Builder<SensitiveAccount> {
                SensitiveAccount::query()
            }
            fn can_view_any(_user: &User) -> bool {
                true
            }
            fn can_view(_user: &User, _record: &SensitiveAccount) -> bool {
                true
            }
            fn can_create(_user: &User) -> bool {
                true
            }
            fn can_update(_user: &User, _record: &SensitiveAccount) -> bool {
                true
            }
            fn can_delete(_user: &User, _record: &SensitiveAccount) -> bool {
                true
            }
            async fn create(_input: NameInput) -> laravel::Result<SensitiveAccount> {
                Err(laravel::abort_with(501, "unused"))
            }
            async fn update(record: SensitiveAccount, _input: NameInput) -> laravel::Result<SensitiveAccount> {
                Ok(record)
            }
            async fn delete(_record: SensitiveAccount) -> laravel::Result<()> {
                Ok(())
            }
        }
    };
}

bad_search_resource!(
    PasswordSearchResource,
    "bad-password",
    &[SensitiveAccount::name, SensitiveAccount::password]
);
bad_search_resource!(
    RememberTokenSearchResource,
    "bad-remember-token",
    &[SensitiveAccount::remember_token]
);
bad_search_resource!(
    TwoFactorSearchResource,
    "bad-2fa",
    &[SensitiveAccount::two_factor_secret]
);
bad_search_resource!(
    RecoveryCodesSearchResource,
    "bad-recovery",
    &[SensitiveAccount::recovery_codes]
);
bad_search_resource!(ApiTokenSearchResource, "bad-api-token", &[SensitiveAccount::api_token]);
bad_search_resource!(PersonalIdSearchResource, "bad-cccd", &[SensitiveAccount::cccd]);
bad_search_resource!(
    DuplicateColumnSearchResource,
    "bad-dup",
    &[SensitiveAccount::email, SensitiveAccount::email]
);

fn check_err<R: Resource<User = User>>() -> PanelError {
    Panel::make("admin")
        .path("/admin")
        .access(can_use_panel)
        .resource::<R>()
        .check()
        .expect_err("expected Panel::check to fail")
}

#[laravel::test(app = common::create)]
async fn resource_global_search_defaults_and_overrides(_app: Application) {
    assert!(ProductResource::globally_searchable_columns().is_empty());
    assert!(CategoryResource::globally_searchable_columns().is_empty());

    let cols: Vec<&str> = SearchableProductResource::globally_searchable_columns()
        .iter()
        .map(|column| column.name())
        .collect();
    assert_eq!(cols, vec!["name", "sku"]);

    let cat = category("Bánh mì").await;
    let sample = product("Bánh mì nguyên cám", "BM-001", &cat, None, true).await;
    assert_eq!(ProductResource::global_search_subtitle(&sample), None);
    assert_eq!(
        SearchableProductResource::global_search_subtitle(&sample).as_deref(),
        Some("SKU: BM-001")
    );
}

#[test]
fn panel_check_accepts_valid_global_search_columns_and_placeholder() {
    Panel::make("admin")
        .path("/admin")
        .access(can_use_panel)
        .global_search_placeholder("Tìm đơn hàng, sản phẩm, khách hàng…")
        .resource::<SearchableProductResource>()
        .check()
        .expect("valid global search config passes Panel::check");
}

#[test]
fn panel_check_rejects_empty_global_search_placeholder() {
    let err = Panel::make("admin")
        .path("/admin")
        .access(can_use_panel)
        .global_search_placeholder("   ")
        .resource::<SearchableProductResource>()
        .check()
        .expect_err("blank global_search_placeholder must fail");
    let message = err.to_string();
    assert!(message.contains("global_search_placeholder"), "unexpected `{message}`");
}

#[test]
fn panel_check_rejects_sensitive_and_duplicate_global_search_columns() {
    for (err, column) in [
        (check_err::<PasswordSearchResource>(), "password"),
        (check_err::<RememberTokenSearchResource>(), "remember_token"),
        (check_err::<TwoFactorSearchResource>(), "two_factor_secret"),
        (check_err::<RecoveryCodesSearchResource>(), "recovery_codes"),
        (check_err::<ApiTokenSearchResource>(), "api_token"),
        (check_err::<PersonalIdSearchResource>(), "cccd"),
    ] {
        let message = err.to_string();
        assert!(message.contains(column), "missing `{column}` in `{message}`");
        assert!(
            message.contains("globally_searchable_columns"),
            "missing fix guidance in `{message}`"
        );
    }

    let dup_err = check_err::<DuplicateColumnSearchResource>().to_string();
    assert!(dup_err.contains("duplicate column `email`"), "unexpected `{dup_err}`");
}
