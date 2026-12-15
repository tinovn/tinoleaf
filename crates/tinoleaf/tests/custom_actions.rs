//! Custom action builders, boot-time `Panel::check()` rules, and `_schema` page emission
//! (`table.actions`, `table.bulk_actions`, `table.header_actions`, and edit `Page.actions`).

mod common;

use common::{
    Category, CategoryResource, EditProduct, NewProduct, Product, ProductResource, User, assert_schema, category,
    product, user,
};
use laravel::db::Builder;
use laravel::testing::prelude::*;
use serde_json::json;
use tinoleaf::PanelError;
use tinoleaf::prelude::*;
use tinoleaf::schema;

#[laravel::input]
#[validate(authenticated)]
pub struct ArchiveInput {
    #[validate(required, min_length(10), max_length(500))]
    pub reason: String,
    #[serde(default)]
    pub notify: bool,
}

pub struct OtherUser {
    pub is_admin: bool,
}

fn confirm_action() -> Action<Product, User> {
    Action::make("publish", "Đăng bán")
        .icon(Icon::Check)
        .color(Color::Success)
        .confirm("Đăng bán sản phẩm?", "Sản phẩm sẽ hiện trên cửa hàng.")
        .confirm_label("Đăng ngay")
        .cancel_label("Đóng")
        .can_run(|user: &User, product: &Product| user.role == "admin" && !product.visible)
        .handle(|_ctx, product: Product| async move { Ok(ActionOutcome::success(format!("Đã đăng {}", product.name))) })
}

fn archive_action() -> Action<Product, User, TypedInput<ArchiveInput>> {
    Action::with_input::<ArchiveInput>("archive", "Lưu trữ")
        .icon(Icon::Warning)
        .color(Color::Danger)
        .confirm_reason("Lưu trữ sản phẩm", "Ghi rõ lý do lưu trữ.", 10)
        .field(
            Textarea::make_untyped("reason")
                .label("Lý do")
                .required()
                .max_length(500)
                .rows(3),
        )
        .field(Toggle::make_untyped("notify").label("Thông báo nhóm").default(true))
        .field(
            Select::make_untyped("category_id")
                .label("Danh mục mới")
                .relationship(Category::name)
                .searchable(),
        )
        .can_run(|user: &User, _product: &Product| user.role == "admin")
        .handle(|_ctx, product: Product, input: ArchiveInput| async move {
            let _ = (input.reason, input.notify);
            Ok(ActionOutcome::warning(format!("Đã lưu trữ {}", product.name)).redirect("products"))
        })
}

fn sync_header_action() -> HeaderAction<User> {
    HeaderAction::make("recalculate-stock", "Đồng bộ tồn kho")
        .icon(Icon::Bolt)
        .color(Color::Info)
        .confirm_type_name("Đồng bộ tồn kho", "Thao tác tính lại toàn bộ kho.")
        .can_run(|user: &User| user.role == "admin")
        .handle(|_ctx| async move { Ok(ActionOutcome::info("Đã đồng bộ tồn kho")) })
}

fn mark_visible_bulk_action() -> BulkCustomAction<Product, User> {
    BulkCustomAction::make("mark-visible", "Hiện trên cửa hàng")
        .icon(Icon::Check)
        .color(Color::Success)
        .confirm("Hiện các sản phẩm đã chọn?", "")
        .can_run(|user: &User, product: &Product| user.role == "admin" && !product.visible)
        .handle_batch(|_ctx, products: Vec<Product>| async move {
            Ok(ActionOutcome::success(format!("Đã bật {} sản phẩm", products.len())))
        })
}

struct ActionProductResource;

impl Resource for ActionProductResource {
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
        ProductResource::table(table)
            .action(confirm_action())
            .action(archive_action())
            .bulk_action(mark_visible_bulk_action())
            .header_action(sync_header_action())
    }
    fn form(form: Form<Product>) -> Form<Product> {
        ProductResource::form(form)
    }
    fn header_actions() -> Vec<ResourceAction<Product, User>> {
        vec![confirm_action().into(), archive_action().into()]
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

macro_rules! bad_resource {
    ($name:ident, $table:expr, $header_actions:expr) => {
        struct $name;

        impl Resource for $name {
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
                $table(table.column(TextColumn::make(Product::name)))
            }
            fn form(form: Form<Product>) -> Form<Product> {
                ProductResource::form(form)
            }
            fn header_actions() -> Vec<ResourceAction<Product, User>> {
                $header_actions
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
    };
}

fn check_panel<R: Resource<User = User>>() -> Result<(), PanelError> {
    Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<R>()
        .resource::<CategoryResource>()
        .check()
}

#[test]
fn valid_custom_actions_pass_panel_check_and_emit_schema() {
    check_panel::<ActionProductResource>().expect("valid custom actions boot");
    let table_schema = ActionProductResource::table(Table::new()).schema();
    assert_schema("Table", &serde_json::to_value(&table_schema).unwrap());
    assert!(
        table_schema
            .actions
            .iter()
            .any(|a| matches!(a, schema::RowAction::Custom(c) if c.name == "publish"))
    );
    assert!(
        table_schema
            .actions
            .iter()
            .any(|a| matches!(a, schema::RowAction::Custom(c) if c.name == "archive"))
    );
    assert!(
        table_schema
            .bulk_actions
            .iter()
            .any(|a| matches!(a, schema::BulkAction::Custom(c) if c.name == "mark-visible"))
    );
    assert_eq!(table_schema.header_actions.len(), 1);
    assert_eq!(table_schema.header_actions[0].name, "recalculate-stock");
}

#[test]
fn panel_check_rejects_missing_can_run_and_missing_handler() {
    bad_resource!(
        MissingCanRun,
        |t: Table<Product>| t.action(
            Action::<Product, User>::make("publish", "Đăng bán")
                .handle(|_ctx, _p: Product| async move { Ok(ActionOutcome::success("ok")) })
        ),
        Vec::new()
    );
    let err = check_panel::<MissingCanRun>().unwrap_err().to_string();
    assert!(err.contains("missing `can_run(..)`"), "{err}");

    bad_resource!(
        MissingHeaderCanRun,
        |t: Table<Product>| t.header_action(
            HeaderAction::<User>::make("sync", "Đồng bộ")
                .handle(|_ctx| async move { Ok(ActionOutcome::success("ok")) })
        ),
        Vec::new()
    );
    let err = check_panel::<MissingHeaderCanRun>().unwrap_err().to_string();
    assert!(err.contains("missing `can_run(..)`"), "{err}");

    bad_resource!(
        MissingBulkCanRun,
        |t: Table<Product>| t.bulk_action(
            BulkCustomAction::<Product, User>::make("bulk-sync", "Đồng bộ")
                .handle_batch(|_ctx, _rows: Vec<Product>| async move { Ok(ActionOutcome::success("ok")) })
        ),
        Vec::new()
    );
    let err = check_panel::<MissingBulkCanRun>().unwrap_err().to_string();
    assert!(err.contains("missing `can_run(..)`"), "{err}");

    bad_resource!(
        MissingHandler,
        |t: Table<Product>| t.action(
            Action::<Product, User>::make("publish", "Đăng bán").can_run(|u: &User, _: &Product| u.role == "admin")
        ),
        Vec::new()
    );
    let err = check_panel::<MissingHandler>().unwrap_err().to_string();
    assert!(err.contains("missing handler"), "{err}");
}

#[test]
fn panel_check_rejects_reserved_names_bad_slugs_duplicates_and_bad_relations() {
    bad_resource!(
        ReservedBulkDelete,
        |t: Table<Product>| t.bulk_action(
            BulkCustomAction::<Product, User>::make("bulk_delete", "Xoá")
                .can_run(|u: &User, _: &Product| u.role == "admin")
                .handle_batch(|_ctx, _rows: Vec<Product>| async move { Ok(ActionOutcome::success("ok")) })
        ),
        Vec::new()
    );
    assert!(
        check_panel::<ReservedBulkDelete>()
            .unwrap_err()
            .to_string()
            .contains("reserved action name")
    );

    bad_resource!(
        ReservedEdit,
        |t: Table<Product>| t.action(
            Action::<Product, User>::make("edit", "Sửa")
                .can_run(|u: &User, _: &Product| u.role == "admin")
                .handle(|_ctx, _p: Product| async move { Ok(ActionOutcome::success("ok")) })
        ),
        Vec::new()
    );
    assert!(
        check_panel::<ReservedEdit>()
            .unwrap_err()
            .to_string()
            .contains("reserved action name")
    );

    bad_resource!(
        BadSlug,
        |t: Table<Product>| t.action(
            Action::<Product, User>::make("Bad_Slug", "Lỗi")
                .can_run(|u: &User, _: &Product| u.role == "admin")
                .handle(|_ctx, _p: Product| async move { Ok(ActionOutcome::success("ok")) })
        ),
        Vec::new()
    );
    assert!(
        check_panel::<BadSlug>()
            .unwrap_err()
            .to_string()
            .contains("must use lowercase")
    );

    bad_resource!(
        DuplicateRow,
        |t: Table<Product>| t.action(confirm_action()).action(confirm_action()),
        Vec::new()
    );
    assert!(
        check_panel::<DuplicateRow>()
            .unwrap_err()
            .to_string()
            .contains("two row actions use the name `publish`")
    );

    bad_resource!(
        CrossSlotCollision,
        |t: Table<Product>| t.action(confirm_action()).bulk_action(
            BulkCustomAction::<Product, User>::make("publish", "Đăng hàng loạt")
                .can_run(|u: &User, _: &Product| u.role == "admin")
                .handle_batch(|_ctx, _rows: Vec<Product>| async move { Ok(ActionOutcome::success("ok")) })
        ),
        Vec::new()
    );
    assert!(
        check_panel::<CrossSlotCollision>()
            .unwrap_err()
            .to_string()
            .contains("collides")
    );

    bad_resource!(
        BadMinReason,
        |t: Table<Product>| t.action(
            Action::<Product, User>::make("cancel", "Huỷ")
                .confirm_reason("Huỷ?", "", 0)
                .can_run(|u: &User, _: &Product| u.role == "admin")
                .handle(|_ctx, _p: Product| async move { Ok(ActionOutcome::success("ok")) })
        ),
        Vec::new()
    );
    assert!(
        check_panel::<BadMinReason>()
            .unwrap_err()
            .to_string()
            .contains("min_reason(0)")
    );

    bad_resource!(
        WrongUserType,
        |t: Table<Product>| t.action(
            Action::<Product, OtherUser>::make("publish", "Đăng")
                .can_run(|u: &OtherUser, _: &Product| u.is_admin)
                .handle(|_ctx, _p: Product| async move { Ok(ActionOutcome::success("ok")) })
        ),
        Vec::new()
    );
    assert!(
        check_panel::<WrongUserType>()
            .unwrap_err()
            .to_string()
            .contains("does not match resource user")
    );

    // Select relation pointing to a model with no resource in the panel fails Panel::check.
    bad_resource!(
        MissingRelatedResource,
        |t: Table<Product>| t.action(
            Action::<Product, User>::make("reassign", "Đổi chủ")
                .field(Select::make_untyped("owner_id").relationship(User::email))
                .can_run(|u: &User, _: &Product| u.role == "admin")
                .handle(|_ctx, _p: Product| async move { Ok(ActionOutcome::success("ok")) })
        ),
        Vec::new()
    );
    assert!(
        check_panel::<MissingRelatedResource>()
            .unwrap_err()
            .to_string()
            .contains("no resource for `User`")
    );
}

fn app_with_custom_actions() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .brand("Tiệm bánh Lá")
            .access(common::can_use_panel)
            .resource::<ActionProductResource>()
            .resource::<CategoryResource>()
    });
    common::configure_with(provider).create()
}

#[laravel::test(app = app_with_custom_actions)]
async fn schema_page_emits_filtered_header_actions_and_edit_page_actions(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let cakes = category("Bánh kem").await;
    let draft = product("Bánh nháp", "DRAFT-1", &cakes, None, false).await;
    let live = product("Bánh đang bán", "LIVE-1", &cakes, None, true).await;

    // List page: admin sees header_actions, viewer does not.
    let admin_list = app
        .get("/admin/_schema?page=products")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    admin_list.assert_ok();
    let admin_body = admin_list.json();
    assert_schema("Page", &admin_body);
    assert_eq!(admin_body["table"]["header_actions"][0]["name"], "recalculate-stock");

    let viewer_list = app
        .get("/admin/_schema?page=products")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await;
    viewer_list.assert_ok();
    let viewer_body = viewer_list.json();
    assert_schema("Page", &viewer_body);
    assert!(viewer_body["table"].get("header_actions").is_none());

    // Edit page on draft product: admin sees both `publish` (visible == false) and `archive`.
    let edit_draft = app
        .get(format!("/admin/_schema?page=products/{}/edit", draft.id))
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    edit_draft.assert_ok();
    let draft_body = edit_draft.json();
    assert_schema("Page", &draft_body);
    let draft_names: Vec<&str> = draft_body["actions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| a["name"].as_str().unwrap())
        .collect();
    assert_eq!(draft_names, vec!["publish", "archive"]);

    // Edit page on live product: `publish` is filtered out because `can_run` returns false for visible products.
    let edit_live = app
        .get(format!("/admin/_schema?page=products/{}/edit", live.id))
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    edit_live.assert_ok();
    let live_body = edit_live.json();
    assert_schema("Page", &live_body);
    assert_eq!(live_body["actions"].as_array().unwrap().len(), 1);
    assert_eq!(live_body["actions"][0]["name"], "archive");

    // Viewer can open a visible product's edit page, but gets no custom page actions.
    let viewer_edit = app
        .get(format!("/admin/_schema?page=products/{}/edit", live.id))
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await;
    viewer_edit.assert_ok();
    let viewer_edit_body = viewer_edit.json();
    assert_schema("Page", &viewer_edit_body);
    assert!(viewer_edit_body.get("actions").is_none());
    assert_eq!(json!(viewer_edit_body["page"]["kind"]), json!("edit"));
}
