//! Boot checks and HTTP integration tests for standalone custom pages (`kind = "custom"`, schema v1.14).

mod common;

use std::sync::{Arc, Mutex};

use laravel::db::Builder;
use laravel::model::model;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

use common::{
    Category, CategoryResource, Product, ProductResource, TestRenderer, User, assert_schema, category, configure_with,
    product, user,
};

#[model]
pub struct OrphanItem {
    pub id: u64,
    pub title: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input]
#[validate(authenticated)]
pub struct OrphanInput {
    #[validate(required)]
    pub title: String,
}

pub struct OrphanResource;

impl Resource for OrphanResource {
    type Model = OrphanItem;
    type User = User;
    type CreateInput = OrphanInput;
    type UpdateInput = OrphanInput;
    const SLUG: &'static str = "orphans";
    const ICON: Icon = Icon::Doc;

    fn label() -> &'static str {
        "mục rời"
    }
    fn plural_label() -> &'static str {
        "Mục rời"
    }
    fn table(table: Table<OrphanItem>) -> Table<OrphanItem> {
        table.column(TextColumn::make(OrphanItem::title).label("Tiêu đề"))
    }
    fn form(form: Form<OrphanItem>) -> Form<OrphanItem> {
        form.section(Section::make("Thông tin").field(TextInput::make(OrphanItem::title).label("Tiêu đề")))
    }
    fn query(_user: &User) -> Builder<OrphanItem> {
        OrphanItem::query()
    }
    fn can_view_any(_user: &User) -> bool {
        false
    }
    fn can_view(_user: &User, _record: &OrphanItem) -> bool {
        false
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(_user: &User, _record: &OrphanItem) -> bool {
        false
    }
    fn can_delete(_user: &User, _record: &OrphanItem) -> bool {
        false
    }
    async fn create(_input: OrphanInput) -> laravel::Result<OrphanItem> {
        Err(laravel::abort_with(501, "unused"))
    }
    async fn update(_record: OrphanItem, _input: OrphanInput) -> laravel::Result<OrphanItem> {
        Err(laravel::abort_with(501, "unused"))
    }
    async fn delete(_record: OrphanItem) -> laravel::Result<()> {
        Err(laravel::abort_with(501, "unused"))
    }
}

#[derive(Clone, serde::Serialize)]
#[laravel::input]
#[validate(authenticated)]
pub struct HandoverInput {
    #[validate(required)]
    pub shift: String,
    #[validate(required, max_length(500))]
    pub note: String,
    pub category_id: Option<u64>,
    pub locked_branch: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct PingInput {
    #[validate(required, min_length(3))]
    pub station: String,
}

fn allow_panel(u: &User) -> bool {
    matches!(u.role.as_str(), "admin" | "staff" | "viewer")
}

fn allow_ops(u: &User) -> bool {
    matches!(u.role.as_str(), "admin" | "staff")
}

fn is_admin(u: &User) -> bool {
    u.role == "admin"
}

fn valid_form_builder() -> Form<Untyped> {
    Form::new().section(
        Section::make("Ghi chú ca")
            .columns(2)
            .field(
                Select::make_untyped("shift")
                    .label("Ca trực")
                    .options([("morning", "Ca sáng"), ("evening", "Ca tối")])
                    .required(),
            )
            .field(
                Textarea::make_untyped("note")
                    .label("Nội dung bàn giao")
                    .rows(3)
                    .max_length(500)
                    .required(),
            ),
    )
}

#[test]
fn panel_check_enforces_custom_page_deny_by_default_slug_and_block_invariants() {
    // 1. Missing `can_access` fails boot.
    let missing_access = Panel::<User>::make("admin")
        .access(allow_panel)
        .resource::<ProductResource>()
        .resource::<CategoryResource>()
        .custom_page(CustomPage::make("shift-ops", "Vận hành ca"))
        .check()
        .expect_err("custom page without can_access must fail Panel::check()");
    assert!(missing_access.to_string().contains("can_access"), "{missing_access}");

    // 2. PageForm with `save` but missing `can_save` fails boot.
    let missing_can_save = Panel::<User>::make("admin")
        .access(allow_panel)
        .resource::<ProductResource>()
        .resource::<CategoryResource>()
        .custom_page(
            CustomPage::make("shift-ops", "Vận hành ca").can_access(allow_ops).form(
                PageForm::<HandoverInput, User>::make("handover", "Sổ bàn giao")
                    .form(|_| valid_form_builder())
                    .save(|_ctx, _in: HandoverInput| async move { Ok(ActionOutcome::success("Đã lưu")) }),
            ),
        )
        .check()
        .expect_err("PageForm with save but missing can_save must fail Panel::check()");
    assert!(missing_can_save.to_string().contains("can_save"), "{missing_can_save}");

    // 3. Slug colliding with a Resource, Cluster, or reserved keyword fails boot.
    for reserved in ["dashboard", "profile", "login", "logout", "_internal"] {
        let err = Panel::<User>::make("admin")
            .access(allow_panel)
            .custom_page(CustomPage::make(reserved, "Trang").can_access(allow_ops))
            .check()
            .expect_err("reserved slug must fail");
        assert!(err.to_string().contains("reserved"), "{reserved}: {err}");
    }

    let resource_collision = Panel::<User>::make("admin")
        .access(allow_panel)
        .resource::<ProductResource>()
        .resource::<CategoryResource>()
        .custom_page(CustomPage::make("products", "Trùng").can_access(allow_ops))
        .check()
        .expect_err("collision with resource slug must fail");
    assert!(
        resource_collision.to_string().contains("collides with resource"),
        "{resource_collision}"
    );

    let cluster_collision = Panel::<User>::make("admin")
        .access(allow_panel)
        .cluster("cai-dat", "Cài đặt", Icon::Gear)
        .resource::<CategoryResource>()
        .navigation_group("Khác")
        .custom_page(CustomPage::make("cai-dat", "Trùng cluster").can_access(allow_ops))
        .check()
        .expect_err("collision with cluster slug must fail");
    assert!(
        cluster_collision.to_string().contains("collides with cluster"),
        "{cluster_collision}"
    );

    // 4. PageTable targeting an unregistered resource fails boot.
    let unregistered_table = Panel::<User>::make("admin")
        .access(allow_panel)
        .resource::<ProductResource>()
        .resource::<CategoryResource>()
        .custom_page(
            CustomPage::make("shift-ops", "Vận hành ca")
                .can_access(allow_ops)
                .table(
                    PageTable::<OrphanResource>::make("orphan-list", "Danh sách")
                        .table(|t| t.column(TextColumn::make(OrphanItem::title))),
                ),
        )
        .check()
        .expect_err("PageTable targeting unregistered resource must fail");
    assert!(
        unregistered_table.to_string().contains("not registered in this panel"),
        "{unregistered_table}"
    );

    // 5. HeaderAction missing `can_run` fails boot.
    let action_no_can_run = Panel::<User>::make("admin")
        .access(allow_panel)
        .custom_page(
            CustomPage::make("shift-ops", "Vận hành ca")
                .can_access(allow_ops)
                .header_action(
                    HeaderAction::<User>::make("ping", "Nhắc")
                        .handle(|_ctx| async move { Ok(ActionOutcome::success("OK")) }),
                ),
        )
        .check()
        .expect_err("header action missing can_run must fail");
    assert!(action_no_can_run.to_string().contains("can_run"), "{action_no_can_run}");
    // 6. Sensitive credential column on PageTable or PageForm fails boot.
    let sensitive_form_field = Panel::<User>::make("admin")
        .access(allow_panel)
        .custom_page(
            CustomPage::make("shift-ops", "Vận hành ca").can_access(allow_ops).form(
                PageForm::<NoInput, User>::make("secrets", "Bí mật")
                    .form(|f| f.section(Section::make("Khoá").field(TextInput::make_untyped("api_token")))),
            ),
        )
        .check()
        .expect_err("sensitive credential field on PageForm must fail boot");
    assert!(
        sensitive_form_field.to_string().contains("sensitive"),
        "{sensitive_form_field}"
    );
}

fn shift_ops_app() -> Application {
    let saved_state: Arc<Mutex<HandoverInput>> = Arc::new(Mutex::new(HandoverInput {
        shift: "morning".to_owned(),
        note: "Ca sáng sẵn sàng".to_owned(),
        category_id: None,
        locked_branch: Some("CN-Q1".to_owned()),
    }));

    let state_for_fill = Arc::clone(&saved_state);
    let state_for_save = Arc::clone(&saved_state);

    let build_panel = move || {
        let state_fill = Arc::clone(&state_for_fill);
        let state_save = Arc::clone(&state_for_save);
        Panel::make("admin")
            .access(allow_panel)
            .navigation_group("Vận hành")
            .resource::<ProductResource>()
            .resource::<CategoryResource>()
            .custom_page(
                CustomPage::make("shift-ops", "Vận hành ca")
                    .icon(Icon::Activity)
                    .description("Theo dõi hàng hoá trong ca và bàn giao nhanh.")
                    .can_access(allow_ops)
                    .navigation_badge(|_user| async move {
                        let visible_count = Product::query().filter(Product::visible.eq(true)).count().await?;
                        Ok((visible_count > 0).then_some(visible_count))
                    })
                    .header_action(
                        HeaderAction::with_input::<PingInput>("ping-kitchen", "Nhắc bếp nhận đơn")
                            .icon(Icon::Bell)
                            .color(Color::Info)
                            .confirm_reason("Nhắc bếp", "Ghi lý do nhắc bếp", 5)
                            .field(TextInput::make_untyped("station").label("Quầy").required())
                            .can_run(is_admin)
                            .handle(|ctx, input: PingInput| async move {
                                Ok(ActionOutcome::success(format!(
                                    "Đã nhắc {} ({})",
                                    input.station,
                                    ctx.reason.unwrap_or_default()
                                )))
                            }),
                    )
                    .widgets(
                        "shift-kpis",
                        [
                            StatsWidget::make("shift-summary")
                                .span(WidgetSpan::Full)
                                .stat(Stat::number("Mặt hàng đang bán", |_| async move {
                                    let c = Product::query().filter(Product::visible.eq(true)).count().await?;
                                    Ok(StatValue::new(c as f64))
                                })),
                            StatsWidget::make("admin-only-kpi")
                                .can_view(is_admin)
                                .stat(Stat::number("Nội bộ", |_| async move { Ok(StatValue::new(9)) })),
                        ],
                    )
                    .table(
                        PageTable::<ProductResource>::make("visible-products", "Sản phẩm đang mở bán")
                            .description("Chỉ hiện sản phẩm đang hiển thị thuộc phạm vi của bạn.")
                            .narrow(|q, _user| q.filter(Product::visible.eq(true)))
                            .table(|t| {
                                t.column(
                                    TextColumn::make(Product::name)
                                        .label("Sản phẩm")
                                        .searchable()
                                        .sortable(),
                                )
                                .column(TextColumn::make(Product::sku).label("SKU").mono())
                                .column(
                                    TextColumn::make(Product::category_id)
                                        .label("Danh mục")
                                        .belongs_to(Category::name),
                                )
                                .column(MoneyColumn::make(Product::price).label("Giá").vnd())
                                .per_page(10)
                            }),
                    )
                    .table(
                        PageTable::<CategoryResource>::make("categories-glance", "Danh mục nhanh")
                            .table(|t| t.column(TextColumn::make(Category::name).label("Tên danh mục"))),
                    )
                    .form(
                        PageForm::<HandoverInput, User>::make("handover-note", "Sổ bàn giao ca")
                            .submit_label("Lưu bàn giao")
                            .can_save(is_admin)
                            .form(|f| {
                                f.section(
                                    Section::make("Ghi chú ca hiện tại")
                                        .columns(2)
                                        .field(
                                            Select::make_untyped("shift")
                                                .label("Ca trực")
                                                .options([("morning", "Ca sáng"), ("evening", "Ca tối")])
                                                .required(),
                                        )
                                        .field(
                                            Textarea::make_untyped("note")
                                                .label("Nội dung bàn giao")
                                                .rows(3)
                                                .max_length(500)
                                                .required(),
                                        )
                                        .field(
                                            Select::make_untyped("category_id")
                                                .label("Danh mục ưu tiên")
                                                .relationship(Category::name),
                                        )
                                        .field(
                                            TextInput::make_untyped("locked_branch")
                                                .label("Chi nhánh cố định")
                                                .disabled(),
                                        ),
                                )
                            })
                            .fill(move |_ctx| {
                                let state = state_fill.lock().unwrap().clone();
                                async move {
                                    // Include extra sensitive undeclared keys (`password`, `api_token`,
                                    // `two_factor_secret`) to prove they never leak into JSON responses.
                                    Ok(json!({
                                        "shift": state.shift,
                                        "note": state.note,
                                        "category_id": state.category_id,
                                        "locked_branch": state.locked_branch,
                                        "password": "LEAKED-PASSWORD-HASH",
                                        "api_token": "LEAKED-API-TOKEN",
                                        "two_factor_secret": "LEAKED-TOTP-SECRET"
                                    }))
                                }
                            })
                            .save(move |_ctx, input: HandoverInput| {
                                *state_save.lock().unwrap() = input;
                                async move { Ok(ActionOutcome::success("Đã lưu sổ bàn giao ca")) }
                            }),
                    ),
            )
    };

    configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(build_panel)).create()
}

fn cat_board_app() -> Application {
    let build_panel = || {
        Panel::make("admin")
            .access(allow_panel)
            .resource::<ProductResource>()
            .cluster("van-hanh", "Vận hành", Icon::Activity)
            .cluster_section("Theo dõi")
            .resource::<CategoryResource>()
            .custom_page(
                CustomPage::make("cat-board", "Bảng danh mục")
                    .can_access(allow_panel)
                    .table(
                        PageTable::<CategoryResource>::make("cat-table", "Danh mục")
                            .table(|t| t.column(TextColumn::make(Category::name).label("Tên"))),
                    ),
            )
    };

    configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(build_panel)).create()
}

#[laravel::test(app = shift_ops_app)]
async fn custom_page_http_enforces_401_403_before_422_row_scoping_and_strips_sensitive_data(app: Application) {
    let admin = user("admin").await;
    let staff_a = user("staff").await;
    let staff_b = user("staff").await;
    let viewer = user("viewer").await;

    let cat = category("Bánh ngọt").await;
    let _p_staff_a_visible = product("Bánh sừng bò A", "SKU-A1", &cat, Some(&staff_a), true).await;
    let _p_staff_a_hidden = product("Bánh ẩn A", "SKU-A2", &cat, Some(&staff_a), false).await;
    let _p_staff_b_visible = product("Bánh kem B", "SKU-B1", &cat, Some(&staff_b), true).await;

    // 1. Guest receives 401 on every custom page endpoint.
    app.get("/admin/_schema?page=shift-ops")
        .header("accept", "application/json")
        .await
        .assert_status(401);
    app.get("/admin/_pages/shift-ops/_tables/visible-products")
        .header("accept", "application/json")
        .await
        .assert_status(401);
    app.get("/admin/_pages/shift-ops/_forms/handover-note")
        .header("accept", "application/json")
        .await
        .assert_status(401);
    app.put("/admin/_pages/shift-ops/_forms/handover-note")
        .json(json!({}))
        .await
        .assert_status(401);
    app.post("/admin/_pages/shift-ops/_actions/ping-kitchen")
        .json(json!({}))
        .await
        .assert_status(401);

    // 2. Viewer (has panel access, but `can_access` = false on `shift-ops`) receives 403 everywhere,
    //    even when sending invalid query parameters or an empty/invalid body (`403` beats `422`),
    //    and `shift-ops` is omitted from sidebar navigation.
    let viewer_dash: Value = app
        .get("/admin/_schema?page=")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await
        .assert_status(200)
        .json();
    assert!(
        !viewer_dash["navigation"].to_string().contains("\"shift-ops\""),
        "unauthorized custom page must not appear in navigation"
    );
    app.get("/admin/_schema?page=shift-ops")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await
        .assert_status(403);
    app.get("/admin/_pages/shift-ops/_tables/visible-products?sort=INVALID_COL")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await
        .assert_status(403);
    app.get("/admin/_pages/shift-ops/_forms/handover-note")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await
        .assert_status(403);
    app.put("/admin/_pages/shift-ops/_forms/handover-note")
        .acting_as(&viewer)
        .json(json!({}))
        .await
        .assert_status(403);
    app.post("/admin/_pages/shift-ops/_actions/ping-kitchen")
        .acting_as(&viewer)
        .json(json!({}))
        .await
        .assert_status(403);
    app.get("/admin/_widgets/shift-summary?range=INVALID")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await
        .assert_status(403);

    // 3. Staff A (`can_access` = true, `can_save` = false, `ping-kitchen.can_run` = false):
    //    - Sees `shift-ops` in navigation with badge = 2 (two visible products in DB).
    //    - `_schema?page=shift-ops` validates against JSON Schema `Page`, filters out `admin-only-kpi`
    //      and `ping-kitchen`, and marks `handover-note` with `can_save: false`.
    //    - `PUT /_forms/handover-note` with empty `{}` returns `403` (NOT `422`!).
    //    - `POST /_actions/ping-kitchen` with empty `{}` (missing required reason & station) returns `403` (NOT `422`!).
    //    - `GET /_tables/visible-products` applies BOTH `ProductResource::query(staff_a)` (only staff_a's rows)
    //      AND `narrow` (`visible = true`), so ONLY `SKU-A1` is returned (`SKU-A2` hidden, `SKU-B1` out of scope!).
    let staff_schema: Value = app
        .get("/admin/_schema?page=shift-ops")
        .header("accept", "application/json")
        .acting_as(&staff_a)
        .await
        .assert_status(200)
        .json();
    assert_schema("Page", &staff_schema);
    assert_eq!(staff_schema["page"]["kind"], json!("custom"));
    assert_eq!(staff_schema["page"]["title"], json!("Vận hành ca"));
    assert!(staff_schema.get("actions").is_none());
    let blocks = staff_schema["blocks"].as_array().unwrap();
    assert_eq!(blocks[0]["widgets"].as_array().unwrap().len(), 1);
    assert_eq!(blocks[0]["widgets"][0]["id"], json!("shift-summary"));
    let form_blk = blocks.iter().find(|b| b["id"] == "handover-note").unwrap();
    assert_eq!(form_blk["can_save"], json!(false));

    app.put("/admin/_pages/shift-ops/_forms/handover-note")
        .acting_as(&staff_a)
        .json(json!({}))
        .await
        .assert_status(403);
    app.post("/admin/_pages/shift-ops/_actions/ping-kitchen")
        .acting_as(&staff_a)
        .json(json!({}))
        .await
        .assert_status(403);
    app.get("/admin/_widgets/admin-only-kpi")
        .header("accept", "application/json")
        .acting_as(&staff_a)
        .await
        .assert_status(403);
    let kpi_data: Value = app
        .get("/admin/_widgets/shift-summary")
        .header("accept", "application/json")
        .acting_as(&staff_a)
        .await
        .assert_status(200)
        .json();
    assert_schema("StatsData", &kpi_data);
    assert_eq!(kpi_data["stats"][0]["value"], json!(2));

    let staff_rows: Value = app
        .get("/admin/_pages/shift-ops/_tables/visible-products")
        .header("accept", "application/json")
        .acting_as(&staff_a)
        .await
        .assert_status(200)
        .json();
    assert_schema("Rows", &staff_rows);
    let row_items = staff_rows["data"].as_array().unwrap();
    assert_eq!(row_items.len(), 1);
    assert_eq!(row_items[0]["sku"], json!("SKU-A1"));
    assert_eq!(row_items[0]["category.name"], json!("Bánh ngọt"));

    // 4. Form GET strips undeclared sensitive keys (`password`, `api_token`, `two_factor_secret`).
    let form_record: Value = app
        .get("/admin/_pages/shift-ops/_forms/handover-note")
        .header("accept", "application/json")
        .acting_as(&staff_a)
        .await
        .assert_status(200)
        .json();
    assert_schema("Record", &form_record);
    assert_eq!(form_record["key"], json!("handover-note"));
    assert_eq!(form_record["data"]["shift"], json!("morning"));
    assert_eq!(form_record["data"]["locked_branch"], json!("CN-Q1"));
    assert!(form_record["data"].get("password").is_none());
    assert!(form_record["data"].get("api_token").is_none());
    assert!(form_record["data"].get("two_factor_secret").is_none());

    // 5. Admin (`can_save` = true, `ping-kitchen.can_run` = true):
    //    - Validation error `422` when required fields are empty.
    //    - Disabled field (`locked_branch`) ignores client tampering and preserves `CN-Q1`.
    //    - Relationship options endpoint `/_options/category_id` returns scoped options.
    //    - Valid `PUT` updates state and returns `200 ActionResult`; subsequent `GET` reflects new state.
    //    - `POST /_actions/ping-kitchen` validates reason/fields (`422`) and executes (`200 ActionResult`).
    let invalid_put = app
        .put("/admin/_pages/shift-ops/_forms/handover-note")
        .acting_as(&admin)
        .json(json!({ "shift": "", "note": "" }))
        .await;
    invalid_put.assert_status(422);
    let invalid_json: Value = invalid_put.json();
    assert_schema("ValidationError", &invalid_json);
    assert!(invalid_json["errors"].get("shift").is_some());
    assert!(invalid_json["errors"].get("note").is_some());

    let opts: Value = app
        .get("/admin/_pages/shift-ops/_forms/handover-note/_options/category_id")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .assert_status(200)
        .json();
    assert_schema("Options", &opts);
    assert_eq!(opts["data"][0]["label"], json!("Bánh ngọt"));

    let ok_put: Value = app
        .put("/admin/_pages/shift-ops/_forms/handover-note")
        .acting_as(&admin)
        .json(json!({
            "shift": "evening",
            "note": "Đã kiểm kho cuối ca chiều",
            "category_id": cat.id.to_string(),
            "locked_branch": "TAMPERED-BRANCH"
        }))
        .await
        .assert_status(200)
        .json();
    assert_schema("ActionResult", &ok_put);
    assert_eq!(ok_put["notification"]["title"], json!("Đã lưu sổ bàn giao ca"));

    let reloaded: Value = app
        .get("/admin/_pages/shift-ops/_forms/handover-note")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .assert_status(200)
        .json();
    assert_eq!(reloaded["data"]["shift"], json!("evening"));
    assert_eq!(reloaded["data"]["note"], json!("Đã kiểm kho cuối ca chiều"));
    assert_eq!(reloaded["data"]["locked_branch"], json!("CN-Q1"));
    assert_eq!(reloaded["labels"]["category_id"], json!("Bánh ngọt"));

    // Action validation 422 then 200.
    app.post("/admin/_pages/shift-ops/_actions/ping-kitchen")
        .acting_as(&admin)
        .json(json!({}))
        .await
        .assert_status(422);
    let act_ok: Value = app
        .post("/admin/_pages/shift-ops/_actions/ping-kitchen")
        .acting_as(&admin)
        .json(json!({
            "reason": "Đơn gấp bàn 4",
            "data": { "station": "Quầy bánh nóng" }
        }))
        .await
        .assert_status(200)
        .json();
    assert_schema("ActionResult", &act_ok);
    assert_eq!(
        act_ok["notification"]["title"],
        json!("Đã nhắc Quầy bánh nóng (Đơn gấp bàn 4)")
    );
}

#[laravel::test(app = cat_board_app)]
async fn custom_page_table_returns_403_when_target_resource_denies_view_any_and_supports_clusters(app: Application) {
    let viewer = user("viewer").await;
    let admin = user("admin").await;
    let _c = category("Bánh mì").await;

    // Viewer can open `cat-board`, sees cluster navigation with `cat-board` (while `categories` is hidden),
    // `cat-table` block is hidden from `_schema`, and direct `GET /_tables/cat-table?sort=BAD` returns 403 (not 422!).
    let viewer_page: Value = app
        .get("/admin/_schema?page=cat-board")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await
        .assert_status(200)
        .json();
    assert_schema("Page", &viewer_page);
    assert!(viewer_page.get("blocks").is_none());
    assert_eq!(viewer_page["cluster"]["slug"], json!("van-hanh"));
    assert_eq!(
        viewer_page["cluster"]["sections"][0]["items"],
        json!([{ "label": "Bảng danh mục", "page": "cat-board", "icon": "doc" }])
    );

    app.get("/admin/_pages/cat-board/_tables/cat-table?sort=BAD_COL")
        .header("accept", "application/json")
        .acting_as(&viewer)
        .await
        .assert_status(403);

    // Admin sees both items in the cluster and gets 200 Rows on `cat-table`.
    let admin_rows: Value = app
        .get("/admin/_pages/cat-board/_tables/cat-table")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .assert_status(200)
        .json();
    assert_eq!(admin_rows["total"], json!(1));
}
