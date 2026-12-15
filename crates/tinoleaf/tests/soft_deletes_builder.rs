//! Soft-delete action builders, resource trait declarations, boot-time `Panel::check()` rules,
//! and `_schema` page emission (`table.soft_deletes`, `restore`, `force_delete`, `bulk_restore`, `bulk_force_delete`).

mod common;

use common::{
    CategoryResource, NameInput, Product, ProductResource, User, assert_schema, can_use_panel, category, user,
};
use laravel::db::Builder;
use laravel::model::{Column, model};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::{Value, json};
use tinoleaf::PanelError;
use tinoleaf::prelude::*;
use tinoleaf::schema;

#[model(table = "products")]
pub struct SoftProduct {
    pub id: u64,
    pub name: String,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

struct SoftProductResource;

impl Resource for SoftProductResource {
    type Model = SoftProduct;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "soft-products";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "sản phẩm"
    }
    fn plural_label() -> &'static str {
        "Sản phẩm"
    }
    fn soft_delete_column() -> Option<Column<SoftProduct, Option<Timestamp>>> {
        Some(SoftProduct::deleted_at)
    }
    fn table(table: Table<SoftProduct>) -> Table<SoftProduct> {
        table
            .column(TextColumn::make(SoftProduct::name).label("Sản phẩm"))
            .action(EditAction)
            .action(DeleteAction)
            .action(RestoreAction)
            .action(ForceDeleteAction)
            .bulk_action(BulkDeleteAction)
            .bulk_action(BulkRestoreAction)
            .bulk_action(BulkForceDeleteAction)
    }
    fn form(form: Form<SoftProduct>) -> Form<SoftProduct> {
        form.field(TextInput::make(SoftProduct::name).label("Tên").required())
    }
    fn query(_user: &User) -> Builder<SoftProduct> {
        SoftProduct::query()
    }
    fn can_view_any(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_view(user: &User, _record: &SoftProduct) -> bool {
        user.role == "admin"
    }
    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_update(user: &User, _record: &SoftProduct) -> bool {
        user.role == "admin"
    }
    fn can_delete(user: &User, _record: &SoftProduct) -> bool {
        user.role == "admin"
    }
    fn can_restore(user: &User, _record: &SoftProduct) -> bool {
        user.role == "admin"
    }
    fn can_force_delete(user: &User, _record: &SoftProduct) -> bool {
        user.role == "admin"
    }
    async fn create(_input: NameInput) -> laravel::Result<SoftProduct> {
        Err(laravel::abort_with(501, "unused"))
    }
    async fn update(record: SoftProduct, _input: NameInput) -> laravel::Result<SoftProduct> {
        Ok(record)
    }
    async fn delete(_record: SoftProduct) -> laravel::Result<()> {
        Ok(())
    }
}

macro_rules! bad_resource {
    ($name:ident, $slug:literal, |$table:ident| $body:expr) => {
        struct $name;

        impl Resource for $name {
            type Model = Product;
            type User = User;
            type CreateInput = NameInput;
            type UpdateInput = NameInput;
            const SLUG: &'static str = $slug;
            const ICON: Icon = Icon::Cube;

            fn label() -> &'static str {
                "sản phẩm"
            }
            fn plural_label() -> &'static str {
                "Sản phẩm"
            }
            fn table($table: Table<Product>) -> Table<Product> {
                $body
            }
            fn form(form: Form<Product>) -> Form<Product> {
                form.field(TextInput::make(Product::name).label("Tên").required())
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
    };
}

bad_resource!(RestoreWithoutSoftDelete, "bad-restore", |table| table
    .column(TextColumn::make(Product::name).label("Tên"))
    .action(RestoreAction));

bad_resource!(ForceDeleteWithoutSoftDelete, "bad-force", |table| table
    .column(TextColumn::make(Product::name).label("Tên"))
    .action(ForceDeleteAction));

bad_resource!(BulkRestoreWithoutSoftDelete, "bad-bulk-restore", |table| table
    .column(TextColumn::make(Product::name).label("Tên"))
    .bulk_action(BulkRestoreAction));

bad_resource!(BulkForceDeleteWithoutSoftDelete, "bad-bulk-force", |table| table
    .column(TextColumn::make(Product::name).label("Tên"))
    .bulk_action(BulkForceDeleteAction));

fn check_err<R: Resource<User = User>>() -> PanelError {
    Panel::make("admin")
        .path("/admin")
        .access(can_use_panel)
        .resource::<R>()
        .check()
        .expect_err("expected Panel::check to fail")
}

#[test]
fn soft_delete_action_builders_emit_schema_variants() {
    let table = Table::<SoftProduct>::new()
        .column(TextColumn::make(SoftProduct::name).label("Sản phẩm"))
        .action(EditAction)
        .action(DeleteAction)
        .action(RestoreAction)
        .action(ForceDeleteAction)
        .bulk_action(BulkDeleteAction)
        .bulk_action(BulkRestoreAction)
        .bulk_action(BulkForceDeleteAction)
        .schema();

    assert_eq!(
        table.actions,
        vec![
            schema::RowAction::Edit,
            schema::RowAction::Delete,
            schema::RowAction::Restore,
            schema::RowAction::ForceDelete,
        ]
    );
    assert_eq!(
        table.bulk_actions,
        vec![
            schema::BulkAction::BulkDelete,
            schema::BulkAction::BulkRestore,
            schema::BulkAction::BulkForceDelete,
        ]
    );

    assert_eq!(schema::RowAction::from(RestoreAction), schema::RowAction::Restore);
    assert_eq!(
        schema::RowAction::from(ForceDeleteAction),
        schema::RowAction::ForceDelete
    );
    assert_eq!(
        schema::BulkAction::from(BulkRestoreAction),
        schema::BulkAction::BulkRestore
    );
    assert_eq!(
        schema::BulkAction::from(BulkForceDeleteAction),
        schema::BulkAction::BulkForceDelete
    );
}

#[laravel::test(app = common::create)]
async fn resource_soft_delete_defaults_are_disabled_and_deny_by_default(_app: Application) {
    assert!(ProductResource::soft_delete_column().is_none());
    assert_eq!(
        SoftProductResource::soft_delete_column().map(|c| c.name()),
        Some("deleted_at")
    );

    let admin = user("admin").await;
    let cakes = category("Bánh").await;
    assert!(!CategoryResource::can_restore(&admin, &cakes));
    assert!(!CategoryResource::can_force_delete(&admin, &cakes));
}

#[test]
fn panel_check_rejects_soft_delete_actions_without_soft_delete_column() {
    for (err, expected) in [
        (check_err::<RestoreWithoutSoftDelete>(), "RestoreAction"),
        (check_err::<ForceDeleteWithoutSoftDelete>(), "ForceDeleteAction"),
        (check_err::<BulkRestoreWithoutSoftDelete>(), "BulkRestoreAction"),
        (check_err::<BulkForceDeleteWithoutSoftDelete>(), "BulkForceDeleteAction"),
    ] {
        let message = err.to_string();
        assert!(message.contains(expected), "missing {expected} in `{message}`");
        assert!(
            message.contains("soft_delete_column"),
            "missing soft_delete_column guidance in `{message}`"
        );
    }

    Panel::make("admin")
        .path("/admin")
        .access(can_use_panel)
        .resource::<SoftProductResource>()
        .check()
        .expect("soft-delete resource with deleted_at column passes Panel::check");
}

fn app_with_soft_deletes() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .path("/admin")
            .brand("Tiệm bánh")
            .access(can_use_panel)
            .resource::<CategoryResource>()
            .resource::<SoftProductResource>()
    });
    common::configure_with(provider).create()
}

#[laravel::test(app = app_with_soft_deletes)]
async fn schema_page_emits_soft_deletes_flag_and_actions(app: Application) {
    let admin = user("admin").await;

    let soft: Value = app
        .get("/admin/_schema?page=soft-products")
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Page", &soft);
    assert_eq!(soft["table"]["soft_deletes"], json!(true));
    assert_eq!(
        soft["table"]["actions"],
        json!([
            { "type": "edit" },
            { "type": "delete" },
            { "type": "restore" },
            { "type": "force_delete" },
        ])
    );
    assert_eq!(
        soft["table"]["bulk_actions"],
        json!([
            { "type": "bulk_delete" },
            { "type": "bulk_restore" },
            { "type": "bulk_force_delete" },
        ])
    );

    let plain: Value = app
        .get("/admin/_schema?page=categories")
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Page", &plain);
    assert!(
        plain["table"].get("soft_deletes").is_none(),
        "resource without soft_delete_column omits table.soft_deletes"
    );
}
