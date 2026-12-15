//! `POST _action/{resource}/{action}` for custom actions: the check order (`404` unknown action, `403`
//! `view_any`, `404` record outside `query(user)`, `403` `can_run` before any `422`), the reason and
//! dialog fields, one transaction per run (rolled back when a record leaves `query(user)` or a batch
//! fails part way), `_can.actions` on rows and `_options?action=` for dialog fields.

mod common;

use common::{
    Category, CategoryResource, EditProduct, NewProduct, Product, ProductResource, User, assert_schema, category,
    product, user,
};
use laravel::db::Builder;
use laravel::model::update;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

#[laravel::input]
#[validate(authenticated)]
pub struct MoveInput {
    #[validate(required)]
    pub category_id: u64,
}

fn may_write(user: &User) -> bool {
    matches!(user.role.as_str(), "admin" | "staff")
}

/// Shows a hidden product; only for one that is still hidden.
fn publish() -> Action<Product, User> {
    Action::make("publish", "Đăng bán")
        .confirm("Đăng bán sản phẩm?", "")
        .can_run(|user: &User, product: &Product| may_write(user) && !product.visible)
        .handle(|_ctx, mut product: Product| async move {
            update!(product { visible: true }).await?;
            Ok(ActionOutcome::success(format!("Đã đăng {}", product.name)))
        })
}

/// Moves a product to another category, after a reason of at least 10 characters.
fn move_category() -> Action<Product, User, TypedInput<MoveInput>> {
    Action::with_input::<MoveInput>("move", "Đổi danh mục")
        .confirm_reason("Đổi danh mục", "Ghi rõ lý do.", 10)
        .field(
            Select::make_untyped("category_id")
                .label("Danh mục mới")
                .relationship(Category::name)
                .required(),
        )
        .can_run(|user: &User, _product: &Product| may_write(user))
        .handle(|ctx, mut product: Product, input: MoveInput| async move {
            update!(product {
                category_id: input.category_id
            })
            .await?;
            Ok(ActionOutcome::success(format!(
                "Đã chuyển: {}",
                ctx.reason.unwrap_or_default()
            )))
        })
}

/// Clears the owner, which takes the product out of a staff member's `query(user)`.
fn give_away() -> Action<Product, User> {
    Action::make("give-away", "Bỏ quyền sở hữu")
        .can_run(|user: &User, _product: &Product| may_write(user))
        .handle(|_ctx, mut product: Product| async move {
            update!(product { owner_id: None }).await?;
            Ok(ActionOutcome::success("Đã bỏ quyền sở hữu"))
        })
}

/// Shows hidden products one by one; a `LOCKED` SKU fails part way.
fn show_all() -> BulkCustomAction<Product, User> {
    BulkCustomAction::make("show-all", "Hiện trên cửa hàng")
        .can_run(|user: &User, product: &Product| may_write(user) && !product.visible)
        .handle_batch(|_ctx, products: Vec<Product>| async move {
            let count = products.len();
            for mut product in products {
                if product.sku.starts_with("LOCKED") {
                    return Err(laravel::abort_with(409, "locked"));
                }
                update!(product { visible: true }).await?;
            }
            Ok(ActionOutcome::success(format!("Đã hiện {count} sản phẩm")))
        })
}

fn recount() -> HeaderAction<User> {
    HeaderAction::make("recount", "Đếm lại kho")
        .can_run(|user: &User| user.role == "admin")
        .handle(|_ctx| async move { Ok(ActionOutcome::info("Đã đếm lại kho")) })
}

struct DispatchResource;

impl Resource for DispatchResource {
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
            .action(publish())
            .action(move_category())
            .action(give_away())
            .bulk_action(show_all())
            .header_action(recount())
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

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .access(common::can_use_panel)
            .resource::<DispatchResource>()
            .resource::<CategoryResource>()
    });
    common::configure_with(provider).create()
}

async fn run(app: &Application, user: &User, action: &str, body: Value) -> laravel::testing::TestResponse {
    app.post(format!("/admin/_action/products/{action}"))
        .acting_as(user)
        .json(body)
        .await
}

async fn options(app: &Application, user: &User, query: &str) -> laravel::testing::TestResponse {
    app.get(format!("/admin/_options/products/category_id{query}"))
        .header("accept", "application/json")
        .acting_as(user)
        .await
}

async fn fresh(product: &Product) -> Product {
    Product::query().find(product.id).await.unwrap().expect("product")
}

#[laravel::test(app = app)]
async fn a_guest_is_401_and_an_unknown_action_404(app: Application) {
    let admin = user("admin").await;
    let customer = user("customer").await;
    let cakes = category("Bánh kem").await;
    let draft = product("Nháp", "D-1", &cakes, None, false).await;
    app.post("/admin/_action/products/publish")
        .json(json!({ "key": draft.id.to_string() }))
        .await
        .assert_status(401);
    run(&app, &customer, "publish", json!({ "key": draft.id.to_string() }))
        .await
        .assert_status(403);
    run(&app, &admin, "nope", json!({ "key": draft.id.to_string() }))
        .await
        .assert_status(404);
    assert!(!fresh(&draft).await.visible);
}

#[laravel::test(app = app)]
async fn the_record_must_be_named_and_inside_query_user(app: Application) {
    let staff = user("staff").await;
    let other = user("staff").await;
    let cakes = category("Bánh kem").await;
    let theirs = product("Của người khác", "T-1", &cakes, Some(&other), false).await;
    run(&app, &staff, "publish", json!({ "key": theirs.id.to_string() }))
        .await
        .assert_status(404);
    run(&app, &staff, "publish", json!({})).await.assert_status(404);
    run(&app, &staff, "publish", json!({ "key": "abc" }))
        .await
        .assert_status(404);
    assert!(!fresh(&theirs).await.visible);
}

#[laravel::test(app = app)]
async fn can_run_is_checked_before_the_reason_and_the_fields(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let cakes = category("Bánh kem").await;
    let live = product("Đang bán", "L-1", &cakes, None, true).await;
    // The viewer may list products but may not run `move`: a body that would fail validation is `403`.
    run(
        &app,
        &viewer,
        "move",
        json!({ "key": live.id.to_string(), "reason": "x", "data": {} }),
    )
    .await
    .assert_status(403);
    // `publish` refuses a product that is already shown.
    run(&app, &admin, "publish", json!({ "key": live.id.to_string() }))
        .await
        .assert_status(403);
}

#[laravel::test(app = app)]
async fn a_record_action_writes_and_answers_with_its_notification(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let draft = product("Bánh nháp", "D-1", &cakes, None, false).await;
    let response = run(&app, &admin, "publish", json!({ "key": draft.id.to_string() })).await;
    response.assert_ok();
    assert_schema("ActionResult", &response.json());
    assert_eq!(
        response.json(),
        json!({ "notification": { "status": "success", "title": "Đã đăng Bánh nháp" } })
    );
    assert!(fresh(&draft).await.visible);
}

#[laravel::test(app = app)]
async fn the_reason_and_the_dialog_fields_are_validated(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let breads = category("Bánh mì").await;
    let internal = category("Nội bộ").await;
    let mine = product("Của tôi", "M-1", &cakes, Some(&staff), false).await;
    let key = mine.id.to_string();

    let short = run(
        &app,
        &admin,
        "move",
        json!({ "key": key, "reason": "  ngắn  ", "data": {} }),
    )
    .await;
    short.assert_status(422);
    assert_schema("ValidationError", &short.json());
    assert_eq!(short.json()["errors"]["reason"][0], "Lý do cần ít nhất 10 ký tự.");

    let long = "a".repeat(1001);
    let too_long = run(&app, &admin, "move", json!({ "key": key, "reason": long, "data": {} })).await;
    too_long.assert_status(422);
    assert_eq!(too_long.json()["errors"]["reason"][0], "Lý do dài tối đa 1.000 ký tự.");

    let reason = "Khách đổi loại bánh";
    let missing = run(
        &app,
        &admin,
        "move",
        json!({ "key": key, "reason": reason, "data": {} }),
    )
    .await;
    missing.assert_status(422);
    assert!(missing.json()["errors"]["category_id"].is_array());

    // A staff member does not see the internal category, so may not pick it in the dialog either.
    let hidden = run(
        &app,
        &staff,
        "move",
        json!({ "key": key, "reason": reason, "data": { "category_id": internal.id.to_string() } }),
    )
    .await;
    hidden.assert_status(422);
    assert_eq!(
        hidden.json()["errors"]["category_id"][0],
        "Lựa chọn này không có trong danh sách."
    );
    assert_eq!(fresh(&mine).await.category_id, cakes.id);

    // A choice comes as text, like every select; the typed input still reads it as a number.
    let moved = run(
        &app,
        &staff,
        "move",
        json!({ "key": key, "reason": format!("  {reason} "), "data": { "category_id": breads.id.to_string() } }),
    )
    .await;
    moved.assert_ok();
    assert_eq!(moved.json()["notification"]["title"], format!("Đã chuyển: {reason}"));
    assert_eq!(fresh(&mine).await.category_id, breads.id);
}

#[laravel::test(app = app)]
async fn a_handler_that_takes_the_record_out_of_scope_is_rolled_back(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let mine = product("Của tôi", "M-1", &cakes, Some(&staff), false).await;
    run(&app, &staff, "give-away", json!({ "key": mine.id.to_string() }))
        .await
        .assert_status(403);
    assert_eq!(fresh(&mine).await.owner_id, Some(staff.id));
    // An admin sees every product, so the same change stays in scope.
    run(&app, &admin, "give-away", json!({ "key": mine.id.to_string() }))
        .await
        .assert_ok();
    assert_eq!(fresh(&mine).await.owner_id, None);
}

#[laravel::test(app = app)]
async fn a_bulk_action_checks_each_record_in_one_transaction(app: Application) {
    let staff = user("staff").await;
    let other = user("staff").await;
    let cakes = category("Bánh kem").await;
    let a = product("A", "A-1", &cakes, Some(&staff), false).await;
    let b = product("B", "B-1", &cakes, Some(&staff), false).await;
    let shown = product("C", "C-1", &cakes, Some(&staff), true).await;
    let theirs = product("D", "D-1", &cakes, Some(&other), false).await;
    let ids = |products: &[&Product]| -> Vec<String> { products.iter().map(|p| p.id.to_string()).collect() };

    run(&app, &staff, "show-all", json!({ "ids": [] }))
        .await
        .assert_status(422);
    let too_many: Vec<String> = (1..=101).map(|id| id.to_string()).collect();
    run(&app, &staff, "show-all", json!({ "ids": too_many }))
        .await
        .assert_status(422);
    // One key outside `query(user)` refuses the whole batch.
    run(&app, &staff, "show-all", json!({ "ids": ids(&[&a, &theirs]) }))
        .await
        .assert_status(404);
    assert!(!fresh(&a).await.visible);

    // Every record refused by `can_run`: a warning, nothing runs.
    let none = run(&app, &staff, "show-all", json!({ "ids": ids(&[&shown]) })).await;
    none.assert_ok();
    assert_eq!(
        none.json(),
        json!({ "notification": {
            "status": "warning", "title": "Không bản ghi nào đã chọn được chạy thao tác này."
        } })
    );

    let partial = run(&app, &staff, "show-all", json!({ "ids": ids(&[&a, &b, &shown]) })).await;
    partial.assert_ok();
    assert_schema("ActionResult", &partial.json());
    assert_eq!(
        partial.json(),
        json!({ "notification": {
            "status": "warning",
            "title": "Đã hiện 2 sản phẩm",
            "body": "1 bản ghi không được chạy thao tác này nên đã bỏ qua."
        } })
    );
    assert!(fresh(&a).await.visible && fresh(&b).await.visible);
}

#[laravel::test(app = app)]
async fn a_bulk_action_that_fails_part_way_changes_nothing(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let first = product("A", "A-1", &cakes, None, false).await;
    let locked = product("B", "LOCKED-1", &cakes, None, false).await;
    run(
        &app,
        &admin,
        "show-all",
        json!({ "ids": [first.id.to_string(), locked.id.to_string()] }),
    )
    .await
    .assert_status(409);
    assert!(!fresh(&first).await.visible);
}

#[laravel::test(app = app)]
async fn a_header_action_needs_its_can_run(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    run(&app, &staff, "recount", json!({})).await.assert_status(403);
    let response = run(&app, &admin, "recount", json!({})).await;
    response.assert_ok();
    assert_eq!(response.json()["notification"]["title"], "Đã đếm lại kho");
}

#[laravel::test(app = app)]
async fn rows_say_which_custom_actions_each_record_may_run(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let cakes = category("Bánh kem").await;
    product("A nháp", "D-1", &cakes, None, false).await;
    product("B đang bán", "L-1", &cakes, None, true).await;
    let rows = app
        .get("/admin/_rows/products?sort=name&direction=asc")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .json();
    assert_eq!(
        rows["data"][0]["_can"]["actions"],
        json!({ "give-away": true, "move": true, "publish": true })
    );
    assert_eq!(
        rows["data"][1]["_can"]["actions"],
        json!({ "give-away": true, "move": true, "publish": false })
    );
    let rows = app
        .get("/admin/_rows/products?sort=name&direction=asc")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await
        .json();
    assert_eq!(
        rows["data"][0]["_can"]["actions"],
        json!({ "give-away": false, "move": false, "publish": false })
    );
}

#[laravel::test(app = app)]
async fn dialog_fields_get_options_only_for_users_who_may_run_the_action(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    category("Nội bộ").await;
    let mine = product("Của tôi", "M-1", &cakes, Some(&staff), false).await;
    let key = mine.id;

    let response = options(&app, &staff, &format!("?action=move&record={key}")).await;
    response.assert_ok();
    assert_schema("Options", &response.json());
    assert_eq!(
        response.json()["data"],
        json!([{ "value": cakes.id.to_string(), "label": "Bánh kem" }])
    );
    assert_eq!(
        options(&app, &admin, &format!("?action=move&record={key}"))
            .await
            .json()["data"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    options(&app, &viewer, &format!("?action=move&record={key}"))
        .await
        .assert_status(403);
    options(&app, &admin, &format!("?action=nope&record={key}"))
        .await
        .assert_status(404);
    options(&app, &admin, "?action=move").await.assert_status(404);
    options(&app, &admin, &format!("?action=publish&record={key}"))
        .await
        .assert_status(404);
}
