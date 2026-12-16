//! Integration, security, and boot-check tests for schema v1.9 / Tinoleaf 0.2.3 server features:
//! 1. `Select` & `MultiSelect` `.options_using(..)` and `.depends_on(..)` (form, 2-level Repeater, custom action dialogs)
//! 2. `POST {path}/_options/{resource}/{field_path}` (access branches, dotted paths, `q` Vietnamese folding, 200 cap, 404/403/422/500)
//! 3. Save-time re-validation (`_records` create/update, 2-level Repeater, custom action dialogs, hidden/locked skips)
//! 4. `TextColumn::url` / `.download()` and `TextEntry::url` / `.download()` (`_urls` on `_rows`, relations, `TableWidget`, `_infolist`; safe URL rules; plain CSV)

mod common;

use std::sync::atomic::{AtomicUsize, Ordering};

use laravel::db::{Builder, Json};
use laravel::model::{BelongsToMany, create, model, update};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

use common::{Category, CategoryResource, TestRenderer, User, assert_schema, can_use_panel, configure_with, user};

#[model(table = "v19_parents")]
pub struct V19Parent {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model(table = "v19_items")]
pub struct V19Item {
    pub id: u64,
    pub parent_id: Option<u64>,
    pub name: String,
    pub code: String,
    pub country: Option<String>,
    pub city: Option<String>,
    pub tags: Option<Json<Vec<String>>>,
    pub hidden_opt: Option<String>,
    pub locked_opt: Option<String>,
    #[default]
    pub show_hidden: bool,
    #[default]
    pub locked: bool,
    pub groups: Option<Value>,
    pub link_url: Option<String>,
    pub owner_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to_many]
    pub categories: BelongsToMany<Category>,
}

#[laravel::input(fills = V19Parent)]
#[validate(authenticated)]
pub struct ParentInput {
    #[validate(required)]
    pub name: String,
}

#[laravel::input(fills = V19Item)]
#[validate(authenticated)]
pub struct CreateV19ItemInput {
    pub parent_id: Option<u64>,
    #[validate(required)]
    pub name: String,
    #[validate(required)]
    pub code: String,
    pub country: Option<String>,
    pub city: Option<String>,
    #[fill(skip)]
    #[serde(default)]
    pub tags: Vec<String>,
    pub hidden_opt: Option<String>,
    pub locked_opt: Option<String>,
    #[serde(default)]
    pub show_hidden: bool,
    #[serde(default)]
    pub locked: bool,
    pub groups: Option<Value>,
    pub link_url: Option<String>,
}

#[laravel::input(fills = V19Item)]
#[validate(authenticated)]
pub struct UpdateV19ItemInput {
    pub parent_id: Sometimes<Option<u64>>,
    #[validate(required)]
    pub name: Sometimes<String>,
    #[validate(required)]
    pub code: Sometimes<String>,
    pub country: Sometimes<Option<String>>,
    pub city: Sometimes<Option<String>>,
    #[fill(skip)]
    pub tags: Sometimes<Vec<String>>,
    pub hidden_opt: Sometimes<Option<String>>,
    pub locked_opt: Sometimes<Option<String>>,
    pub show_hidden: Sometimes<bool>,
    pub locked: Sometimes<bool>,
    pub groups: Sometimes<Option<Value>>,
    pub link_url: Sometimes<Option<String>>,
}

#[laravel::input]
#[validate(anyone)]
pub struct RecordDialogInput {
    #[validate(required)]
    pub region: String,
    pub branch: Option<String>,
    #[serde(default)]
    pub show_extra: bool,
    pub extra_opt: Option<String>,
}

#[laravel::input]
#[validate(anyone)]
pub struct HeaderDialogInput {
    #[validate(required)]
    pub division: String,
    pub target_dept: Option<String>,
}

#[laravel::input]
#[validate(anyone)]
pub struct BulkDialogInput {
    pub bulk_opt: Option<String>,
}

fn is_admin(u: &User) -> bool {
    u.role == "admin"
}

fn is_staff(u: &User) -> bool {
    u.role == "staff"
}

static CITY_CALLBACK_CALLS: AtomicUsize = AtomicUsize::new(0);
static RECORD_ACTION_CALLBACK_CALLS: AtomicUsize = AtomicUsize::new(0);
static HEADER_ACTION_CALLBACK_CALLS: AtomicUsize = AtomicUsize::new(0);

fn city_choices_for_country(country: Option<&str>) -> Vec<Choice> {
    match country {
        Some("vn") => vec![
            Choice::new("hcm", "Hồ Chí Minh"),
            Choice::new("hn", "Hà Nội"),
            Choice::new("dn", "Đà Nẵng"),
        ],
        Some("jp") => vec![Choice::new("tyo", "Tokyo"), Choice::new("osa", "Osaka")],
        _ => Vec::new(),
    }
}

struct V19ParentResource;

impl Resource for V19ParentResource {
    type Model = V19Parent;
    type User = User;
    type CreateInput = ParentInput;
    type UpdateInput = ParentInput;
    const SLUG: &'static str = "v19-parents";
    const ICON: Icon = Icon::Layers;

    fn label() -> &'static str {
        "nhóm cha"
    }
    fn plural_label() -> &'static str {
        "Nhóm cha"
    }
    fn table(table: Table<V19Parent>) -> Table<V19Parent> {
        table.column(TextColumn::make(V19Parent::name).label("Tên"))
    }
    fn form(form: Form<V19Parent>) -> Form<V19Parent> {
        form.field(TextInput::make(V19Parent::name).label("Tên").required())
    }
    fn relations() -> Vec<RelationManager<V19Parent, User>> {
        vec![
            RelationManager::has_many::<V19ItemResource>("items", V19Item::parent_id)
                .title("Mục con")
                .table(|t| {
                    t.column(
                        TextColumn::make(V19Item::code)
                            .label("Mã")
                            .url(|item: &V19Item| item.link_url.clone()),
                    )
                    .column(TextColumn::make(V19Item::name).label("Tên"))
                })
                .into(),
        ]
    }
    fn query(_: &User) -> Builder<V19Parent> {
        V19Parent::query()
    }
    fn can_view_any(u: &User) -> bool {
        can_use_panel(u)
    }
    fn can_view(u: &User, _: &V19Parent) -> bool {
        can_use_panel(u)
    }
    fn can_create(u: &User) -> bool {
        is_admin(u)
    }
    fn can_update(u: &User, _: &V19Parent) -> bool {
        is_admin(u)
    }
    fn can_delete(u: &User, _: &V19Parent) -> bool {
        is_admin(u)
    }
    async fn create(input: ParentInput) -> laravel::Result<V19Parent> {
        create!(V19Parent { ..input }).await
    }
    async fn update(mut record: V19Parent, input: ParentInput) -> laravel::Result<V19Parent> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: V19Parent) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

struct V19ItemResource;

impl Resource for V19ItemResource {
    type Model = V19Item;
    type User = User;
    type CreateInput = CreateV19ItemInput;
    type UpdateInput = UpdateV19ItemInput;
    const SLUG: &'static str = "v19-items";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "mục"
    }
    fn plural_label() -> &'static str {
        "Mục"
    }

    fn table(table: Table<V19Item>) -> Table<V19Item> {
        table
            .column(
                TextColumn::make(V19Item::code)
                    .label("Mã")
                    .mono()
                    .url(|item: &V19Item| item.link_url.clone()),
            )
            .column(
                TextColumn::make(V19Item::name)
                    .label("Tên")
                    .url(|item: &V19Item| {
                        item.link_url
                            .as_ref()
                            .filter(|u| u.starts_with("/admin/_files/"))
                            .cloned()
                    })
                    .download(),
            )
            .action(ViewAction)
            .action(EditAction)
            .action(assign_branch_action())
            .bulk_action(bulk_tag_action())
            .header_action(header_dept_action())
            .export_csv(CsvExport::make().filename("v19-items.csv").can_export(is_admin))
    }

    fn form(form: Form<V19Item>) -> Form<V19Item> {
        form.section(
            Section::make("Chính")
                .field(TextInput::make(V19Item::name).label("Tên").required())
                .field(TextInput::make(V19Item::code).label("Mã").required())
                .field(Select::make(V19Item::country).label("Quốc gia").options([
                    ("vn", "Việt Nam"),
                    ("jp", "Nhật Bản"),
                    ("many", "250 mục"),
                    ("boom", "Lỗi"),
                ]))
                .field(
                    Select::make(V19Item::city)
                        .label("Thành phố")
                        .searchable()
                        .options_using(|ctx: OptionsContext<User>| async move {
                            CITY_CALLBACK_CALLS.fetch_add(1, Ordering::SeqCst);
                            let country = ctx.form.get("country").and_then(Value::as_str);
                            if country == Some("boom") {
                                return Err(laravel::abort_with(500, "SECRET_SQL_ERROR_12345"));
                            }
                            if country == Some("many") {
                                return Ok((0..250)
                                    .map(|i| Choice::new(format!("c_{i}"), format!("Tỉnh số {i}")))
                                    .collect());
                            }
                            if country == Some("echo") {
                                let label = format!(
                                    "u={} loc={:?} rec={} q={}",
                                    ctx.user.id,
                                    ctx.locale,
                                    ctx.record.as_deref().unwrap_or("-"),
                                    ctx.q
                                );
                                return Ok(vec![Choice::new("echo_ok", label)]);
                            }
                            Ok(city_choices_for_country(country))
                        })
                        .depends_on(["country"]),
                )
                .field(
                    MultiSelect::make(V19Item::tags)
                        .label("Thẻ động")
                        .searchable()
                        .options_using(|ctx: OptionsContext<User>| async move {
                            let country = ctx.form.get("country").and_then(Value::as_str);
                            let choices = match country {
                                Some("vn") => vec![Choice::new("t_bac", "Miền Bắc"), Choice::new("t_nam", "Miền Nam")],
                                _ => vec![Choice::new("t_global", "Toàn cầu")],
                            };
                            Ok(choices)
                        })
                        .depends_on(["country"]),
                )
                .field(
                    Toggle::make(V19Item::show_hidden)
                        .label("Hiện tuỳ chọn ẩn")
                        .default(false),
                )
                .field(
                    Select::make(V19Item::hidden_opt)
                        .label("Tuỳ chọn ẩn")
                        .visible_when(When::eq(V19Item::show_hidden, true))
                        .options_using(|_ctx: OptionsContext<User>| async move {
                            Ok(vec![Choice::new("allowed_hidden", "Cho phép ẩn")])
                        }),
                )
                .field(Toggle::make(V19Item::locked).label("Khoá").default(false))
                .field(
                    Select::make(V19Item::locked_opt)
                        .label("Tuỳ chọn bị khoá")
                        .disabled_when(When::eq(V19Item::locked, true))
                        .options_using(|_ctx: OptionsContext<User>| async move {
                            Ok(vec![Choice::new("allowed_locked", "Cho phép khoá")])
                        }),
                )
                .field(
                    Repeater::make(V19Item::groups)
                        .label("Nhóm")
                        .item_key("code")
                        .lock_field("locked")
                        .field(TextInput::make_untyped("name").label("Tên nhóm").required())
                        .field(
                            Select::make_untyped("show_if_group")
                                .label("Hiện khi chọn nhóm")
                                .options_using(|ctx: OptionsContext<User>| async move {
                                    let idx = ctx.item_index.first().copied().unwrap_or(0);
                                    let groups = ctx
                                        .form
                                        .get("groups")
                                        .and_then(Value::as_array)
                                        .map(Vec::as_slice)
                                        .unwrap_or(&[]);
                                    let limit = idx.min(groups.len());
                                    let mut out = Vec::new();
                                    for g in &groups[..limit] {
                                        if let (Some(code), Some(name)) = (
                                            g.get("code").and_then(Value::as_str).filter(|s| !s.is_empty()),
                                            g.get("name").and_then(Value::as_str),
                                        ) {
                                            out.push(Choice::new(code, name));
                                        }
                                    }
                                    Ok(out)
                                }),
                        )
                        .field(
                            Select::make_untyped("show_if_value")
                                .label("Hiện khi chọn giá trị")
                                .visible_when(When::filled_untyped("show_if_group"))
                                .disabled_when(When::eq_untyped("locked", true))
                                .depends_on(["show_if_group"])
                                .options_using(|ctx: OptionsContext<User>| async move {
                                    let target = ctx
                                        .item
                                        .as_ref()
                                        .and_then(|item| item.get("show_if_group"))
                                        .and_then(Value::as_str);
                                    let Some(target) = target else {
                                        return Ok(Vec::new());
                                    };
                                    let idx = ctx.item_index.first().copied().unwrap_or(0);
                                    let groups = ctx
                                        .form
                                        .get("groups")
                                        .and_then(Value::as_array)
                                        .map(Vec::as_slice)
                                        .unwrap_or(&[]);
                                    let limit = idx.min(groups.len());
                                    let Some(found) = groups[..limit]
                                        .iter()
                                        .find(|g| g.get("code").and_then(Value::as_str) == Some(target))
                                    else {
                                        return Ok(Vec::new());
                                    };
                                    let values = found
                                        .get("values")
                                        .and_then(Value::as_array)
                                        .map(Vec::as_slice)
                                        .unwrap_or(&[]);
                                    let mut out = Vec::new();
                                    for v in values {
                                        if let (Some(code), Some(label)) = (
                                            v.get("code").and_then(Value::as_str).filter(|s| !s.is_empty()),
                                            v.get("label").and_then(Value::as_str),
                                        ) {
                                            out.push(Choice::new(code, label));
                                        }
                                    }
                                    Ok(out)
                                }),
                        )
                        .field(
                            Repeater::make_untyped("values")
                                .label("Giá trị")
                                .item_key("code")
                                .field(TextInput::make_untyped("label").label("Nhãn").required())
                                .field(Select::make_untyped("sub_opt").label("Mã phụ").options_using(
                                    |ctx: OptionsContext<User>| async move {
                                        let path_tag = format!(
                                            "idx_{}_{}",
                                            ctx.item_index.first().copied().unwrap_or(99),
                                            ctx.item_index.get(1).copied().unwrap_or(99)
                                        );
                                        let label = ctx
                                            .item
                                            .as_ref()
                                            .and_then(|item| item.get("label"))
                                            .and_then(Value::as_str)
                                            .unwrap_or("");
                                        Ok(vec![
                                            Choice::new(path_tag, format!("Mục {label}")),
                                            Choice::new("sub_ok", "Hợp lệ"),
                                        ])
                                    },
                                )),
                        ),
                ),
        )
    }

    fn infolist(infolist: Infolist<V19Item>) -> Infolist<V19Item> {
        infolist.section(
            InfolistSection::make("Chi tiết")
                .entry(
                    TextEntry::make(V19Item::code)
                        .label("Mã")
                        .mono()
                        .url(|item: &V19Item| item.link_url.clone()),
                )
                .entry(
                    TextEntry::make(V19Item::name)
                        .label("Tải tệp")
                        .url(|item: &V19Item| {
                            item.link_url
                                .as_ref()
                                .filter(|u| u.starts_with("/admin/_files/"))
                                .cloned()
                        })
                        .download(),
                ),
        )
    }

    fn soft_delete_column() -> Option<laravel::model::Column<V19Item, Option<Timestamp>>> {
        Some(V19Item::deleted_at)
    }

    fn query(user: &User) -> Builder<V19Item> {
        if is_staff(user) {
            V19Item::query().filter(V19Item::owner_id.eq(user.id))
        } else {
            V19Item::query()
        }
    }

    fn can_view_any(u: &User) -> bool {
        can_use_panel(u)
    }
    fn can_view(u: &User, _: &V19Item) -> bool {
        can_use_panel(u)
    }
    fn can_create(u: &User) -> bool {
        is_admin(u) || is_staff(u)
    }
    fn can_update(u: &User, record: &V19Item) -> bool {
        is_admin(u) || (is_staff(u) && !record.locked)
    }
    fn can_delete(u: &User, _: &V19Item) -> bool {
        is_admin(u)
    }

    async fn create(input: CreateV19ItemInput) -> laravel::Result<V19Item> {
        let tags = Some(Json(input.tags.clone()));
        create!(V19Item { tags, ..input }).await
    }

    async fn update(mut record: V19Item, input: UpdateV19ItemInput) -> laravel::Result<V19Item> {
        let tags = input.tags.present().cloned();
        update!(record { ..input }).await?;
        if let Some(tags) = tags {
            update!(record { tags: Some(Json(tags)) }).await?;
        }
        Ok(record)
    }

    async fn delete(record: V19Item) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

fn assign_branch_action() -> Action<V19Item, User, TypedInput<RecordDialogInput>> {
    Action::with_input::<RecordDialogInput>("assign-branch", "Gán chi nhánh")
        .can_run(|u, record: &V19Item| is_admin(u) || (is_staff(u) && !record.locked))
        .field(
            Select::make_untyped("region")
                .label("Miền")
                .options([("south", "Miền Nam"), ("north", "Miền Bắc")])
                .required(),
        )
        .field(
            Select::make_untyped("branch")
                .label("Chi nhánh")
                .depends_on(["region"])
                .options_using(|ctx: OptionsContext<User>| async move {
                    RECORD_ACTION_CALLBACK_CALLS.fetch_add(1, Ordering::SeqCst);
                    let rec = ctx.record.as_deref().unwrap_or("none");
                    let region = ctx.form.get("region").and_then(Value::as_str);
                    let choices = match region {
                        Some("south") => vec![
                            Choice::new("b_hcm", format!("Chi nhánh HCM ({rec})")),
                            Choice::new("b_ct", "Cần Thơ"),
                        ],
                        Some("north") => vec![Choice::new("b_hn", "Hà Nội")],
                        _ => Vec::new(),
                    };
                    Ok(choices)
                }),
        )
        .field(Toggle::make_untyped("show_extra").label("Mở thêm").default(false))
        .field(
            Select::make_untyped("extra_opt")
                .label("Phụ")
                .visible_when(When::eq_untyped("show_extra", true))
                .options_using(|_ctx: OptionsContext<User>| async move { Ok(vec![Choice::new("e_1", "Phụ 1")]) }),
        )
        .handle(|_ctx, record: V19Item, input: RecordDialogInput| async move {
            Ok(ActionOutcome::success(format!(
                "Gán {} -> {}",
                record.code,
                input.branch.unwrap_or_default()
            )))
        })
}

fn header_dept_action() -> HeaderAction<User, TypedInput<HeaderDialogInput>> {
    HeaderAction::with_input::<HeaderDialogInput>("header-dept", "Chuyển phòng")
        .can_run(is_admin)
        .field(
            Select::make_untyped("division")
                .label("Khối")
                .options([("ops", "Vận hành"), ("sales", "Kinh doanh")])
                .required(),
        )
        .field(
            Select::make_untyped("target_dept")
                .label("Phòng ban")
                .depends_on(["division"])
                .options_using(|ctx: OptionsContext<User>| async move {
                    HEADER_ACTION_CALLBACK_CALLS.fetch_add(1, Ordering::SeqCst);
                    let rec = ctx.record.as_deref().unwrap_or("none");
                    let div = ctx.form.get("division").and_then(Value::as_str);
                    let choices = match div {
                        Some("ops") => vec![Choice::new("d_kho", format!("Kho vận ({rec})"))],
                        Some("sales") => vec![Choice::new("d_ban", format!("Bán hàng ({rec})"))],
                        _ => Vec::new(),
                    };
                    Ok(choices)
                }),
        )
        .handle(|_ctx, input: HeaderDialogInput| async move {
            Ok(ActionOutcome::success(format!(
                "Chuyển {}",
                input.target_dept.unwrap_or_default()
            )))
        })
}

fn bulk_tag_action() -> BulkCustomAction<V19Item, User, TypedInput<BulkDialogInput>> {
    BulkCustomAction::with_input::<BulkDialogInput>("bulk-tag", "Gắn thẻ lô")
        .can_run(|u, _: &V19Item| is_admin(u))
        .field(Select::make_untyped("bulk_opt").label("Nhãn lô").options_using(
            |ctx: OptionsContext<User>| async move {
                assert!(ctx.record.is_none(), "bulk action never receives record");
                Ok(vec![Choice::new("bulk_ok", "Hợp lệ")])
            },
        ))
        .handle_batch(|_ctx, items: Vec<V19Item>, _input: BulkDialogInput| async move {
            Ok(ActionOutcome::success(format!("Đã xử lý {}", items.len())))
        })
}

fn v19_panel() -> Panel<User> {
    Panel::make("admin")
        .brand("Tiệm bánh Lá")
        .access(can_use_panel)
        .resource::<V19ParentResource>()
        .resource::<V19ItemResource>()
        .resource::<CategoryResource>()
        .widget(
            TableWidget::<V19ItemResource>::latest("muc-moi", 20)
                .title("Mục mới")
                .column(
                    TextColumn::make(V19Item::code)
                        .label("Mã")
                        .url(|item: &V19Item| item.link_url.clone()),
                )
                .column(TextColumn::make(V19Item::name).label("Tên")),
        )
}

fn create_v19_app() -> Application {
    configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(v19_panel)).create()
}

/// Separate panel where `V19NoLinkResource` has no `.url(..)` columns so `_urls` must be omitted.
struct V19PlainResource;

impl Resource for V19PlainResource {
    type Model = V19Parent;
    type User = User;
    type CreateInput = ParentInput;
    type UpdateInput = ParentInput;
    const SLUG: &'static str = "v19-plain";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "trơn"
    }
    fn plural_label() -> &'static str {
        "Trơn"
    }
    fn table(table: Table<V19Parent>) -> Table<V19Parent> {
        table.column(TextColumn::make(V19Parent::name).label("Tên"))
    }
    fn form(form: Form<V19Parent>) -> Form<V19Parent> {
        form.field(TextInput::make(V19Parent::name).label("Tên").required())
    }
    fn infolist(infolist: Infolist<V19Parent>) -> Infolist<V19Parent> {
        infolist.entry(TextEntry::make(V19Parent::name).label("Tên"))
    }
    fn query(_: &User) -> Builder<V19Parent> {
        V19Parent::query()
    }
    fn can_view_any(u: &User) -> bool {
        can_use_panel(u)
    }
    fn can_view(u: &User, _: &V19Parent) -> bool {
        can_use_panel(u)
    }
    fn can_create(u: &User) -> bool {
        is_admin(u)
    }
    fn can_update(u: &User, _: &V19Parent) -> bool {
        is_admin(u)
    }
    fn can_delete(u: &User, _: &V19Parent) -> bool {
        is_admin(u)
    }
    async fn create(input: ParentInput) -> laravel::Result<V19Parent> {
        create!(V19Parent { ..input }).await
    }
    async fn update(mut record: V19Parent, input: ParentInput) -> laravel::Result<V19Parent> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: V19Parent) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

// =========================================================================
// 1. Boot-check tests: every v1.9 rule rejected with an actionable message
// =========================================================================

#[test]
fn panel_check_rejects_every_v19_violation() {
    // Baseline valid panel passes.
    v19_panel().check().expect("valid v1.9 panel boots");

    // Helper macro to build one-off Resource types cleanly for each boot failure.
    macro_rules! check_bad_form {
        ($name:ident, $form_expr:expr, $expected:expr) => {{
            struct $name;
            impl Resource for $name {
                type Model = V19Item;
                type User = User;
                type CreateInput = CreateV19ItemInput;
                type UpdateInput = UpdateV19ItemInput;
                const SLUG: &'static str = "bad-form";
                const ICON: Icon = Icon::Cube;
                fn label() -> &'static str {
                    "mục"
                }
                fn plural_label() -> &'static str {
                    "Mục"
                }
                fn table(t: Table<V19Item>) -> Table<V19Item> {
                    t.column(TextColumn::make(V19Item::name))
                }
                fn form(form: Form<V19Item>) -> Form<V19Item> {
                    let f: fn(Form<V19Item>) -> Form<V19Item> = $form_expr;
                    f(form)
                }
                fn query(_: &User) -> Builder<V19Item> {
                    V19Item::query()
                }
                fn can_view_any(_: &User) -> bool {
                    true
                }
                fn can_view(_: &User, _: &V19Item) -> bool {
                    true
                }
                fn can_create(_: &User) -> bool {
                    true
                }
                fn can_update(_: &User, _: &V19Item) -> bool {
                    true
                }
                fn can_delete(_: &User, _: &V19Item) -> bool {
                    true
                }
                async fn create(_: CreateV19ItemInput) -> laravel::Result<V19Item> {
                    unimplemented!()
                }
                async fn update(_: V19Item, _: UpdateV19ItemInput) -> laravel::Result<V19Item> {
                    unimplemented!()
                }
                async fn delete(_: V19Item) -> laravel::Result<()> {
                    unimplemented!()
                }
            }
            let err = Panel::<User>::make("admin")
                .access(can_use_panel)
                .resource::<$name>()
                .resource::<CategoryResource>()
                .check()
                .expect_err(stringify!($name))
                .to_string();
            assert!(
                err.contains($expected),
                "{}: expected `{}` in `{err}`",
                stringify!($name),
                $expected
            );
        }};
    }

    // 1. Select options_using + static options
    check_bad_form!(
        SelectStaticAndDynamic,
        |f| f.field(
            Select::make(V19Item::city)
                .options([("a", "A")])
                .options_using(|_: OptionsContext<User>| async { Ok(Vec::new()) })
        ),
        "cannot combine `options_using(..)` with static `.options(..)`"
    );

    // 2. Select options_using + relationship
    check_bad_form!(
        SelectRelAndDynamic,
        |f| f.field(
            Select::make(V19Item::parent_id)
                .relationship(Category::name)
                .options_using(|_: OptionsContext<User>| async { Ok(Vec::new()) })
        ),
        "cannot combine `options_using(..)` with a relationship"
    );

    // 3. MultiSelect options_using + static options
    check_bad_form!(
        MultiStaticAndDynamic,
        |f| f.field(
            MultiSelect::make(V19Item::tags)
                .options([("a", "A")])
                .options_using(|_: OptionsContext<User>| async { Ok(Vec::new()) })
        ),
        "cannot combine `options_using(..)` with static `.options(..)`"
    );

    // 4. MultiSelect options_using + relationship
    check_bad_form!(
        MultiRelAndDynamic,
        |f| f.field(
            MultiSelect::make(V19Item::tags)
                .relationship(Category::name)
                .options_using(|_: OptionsContext<User>| async { Ok(Vec::new()) })
        ),
        "cannot combine `options_using(..)` with a relationship"
    );

    // 5. MultiSelect belongs_to_many + options_using
    check_bad_form!(
        MultiJoinAndDynamic,
        |f| f.field(
            MultiSelect::belongs_to_many("categories", V19Item::categories, Category::name)
                .options_using(|_: OptionsContext<User>| async { Ok(Vec::new()) })
        ),
        "cannot combine `options_using(..)` with a relationship"
    );

    // 6. depends_on without options_using
    check_bad_form!(
        DependsWithoutDynamic,
        |f| f.field(TextInput::make(V19Item::country)).field(
            Select::make(V19Item::city)
                .options([("a", "A")])
                .depends_on(["country"])
        ),
        "uses `depends_on(..)` without `options_using(..)`"
    );

    // 7. depends_on targeting self
    check_bad_form!(
        DependsOnSelf,
        |f| f.field(
            Select::make(V19Item::city)
                .options_using(|_: OptionsContext<User>| async { Ok(Vec::new()) })
                .depends_on(["city"])
        ),
        "cannot target itself"
    );

    // 8. depends_on targeting missing field
    check_bad_form!(
        DependsOnMissing,
        |f| f.field(
            Select::make(V19Item::city)
                .options_using(|_: OptionsContext<User>| async { Ok(Vec::new()) })
                .depends_on(["ghost"])
        ),
        "not a field in this scope"
    );

    // 9. depends_on duplicate names
    check_bad_form!(
        DependsOnDuplicate,
        |f| f.field(TextInput::make(V19Item::country)).field(
            Select::make(V19Item::city)
                .options_using(|_: OptionsContext<User>| async { Ok(Vec::new()) })
                .depends_on(["country", "country"])
        ),
        "more than once"
    );

    // 10. depends_on > 10 names
    check_bad_form!(
        DependsOnTooMany,
        |f| f.field(TextInput::make(V19Item::country)).field(
            Select::make(V19Item::city)
                .options_using(|_: OptionsContext<User>| async { Ok(Vec::new()) })
                .depends_on(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"])
        ),
        "at most 10 fields"
    );

    // 11. depends_on inside Repeater targeting outer-scope field (not in repeater scope)
    check_bad_form!(
        RepeaterDependsOnOuterField,
        |f| f.field(TextInput::make(V19Item::country)).field(
            Repeater::make(V19Item::groups)
                .field(TextInput::make_untyped("name"))
                .field(
                    Select::make_untyped("sub")
                        .options_using(|_: OptionsContext<User>| async { Ok(Vec::new()) })
                        .depends_on(["country"])
                )
        ),
        "not a field in this scope"
    );

    // 12. options_using wrong user type
    struct OtherUser;
    check_bad_form!(
        WrongUserType,
        |f| f.field(Select::make(V19Item::city).options_using(|_: OptionsContext<OtherUser>| async { Ok(Vec::new()) })),
        "does not match resource user"
    );

    // 13. options_using inside RelationManager form (direct and nested in Repeater)
    struct BadRelParent;
    impl Resource for BadRelParent {
        type Model = V19Parent;
        type User = User;
        type CreateInput = ParentInput;
        type UpdateInput = ParentInput;
        const SLUG: &'static str = "bad-rel-parent";
        const ICON: Icon = Icon::Layers;
        fn label() -> &'static str {
            "cha"
        }
        fn plural_label() -> &'static str {
            "Cha"
        }
        fn table(t: Table<V19Parent>) -> Table<V19Parent> {
            t.column(TextColumn::make(V19Parent::name))
        }
        fn form(f: Form<V19Parent>) -> Form<V19Parent> {
            f.field(TextInput::make(V19Parent::name))
        }
        fn relations() -> Vec<RelationManager<V19Parent, User>> {
            vec![
                RelationManager::has_many::<V19ItemResource>("items", V19Item::parent_id)
                    .title("Mục")
                    .table(|t| t.column(TextColumn::make(V19Item::name)))
                    .form(|f| {
                        f.field(
                            Select::make(V19Item::city)
                                .options_using(|_: OptionsContext<User>| async { Ok(Vec::new()) }),
                        )
                    })
                    .into(),
            ]
        }
        fn query(_: &User) -> Builder<V19Parent> {
            V19Parent::query()
        }
        fn can_view_any(_: &User) -> bool {
            true
        }
        fn can_view(_: &User, _: &V19Parent) -> bool {
            true
        }
        fn can_create(_: &User) -> bool {
            true
        }
        fn can_update(_: &User, _: &V19Parent) -> bool {
            true
        }
        fn can_delete(_: &User, _: &V19Parent) -> bool {
            true
        }
        async fn create(_: ParentInput) -> laravel::Result<V19Parent> {
            unimplemented!()
        }
        async fn update(_: V19Parent, _: ParentInput) -> laravel::Result<V19Parent> {
            unimplemented!()
        }
        async fn delete(_: V19Parent) -> laravel::Result<()> {
            unimplemented!()
        }
    }
    let rel_err = Panel::<User>::make("admin")
        .access(can_use_panel)
        .resource::<BadRelParent>()
        .resource::<V19ItemResource>()
        .check()
        .expect_err("options_using in RelationManager form")
        .to_string();
    assert!(rel_err.contains("RelationManager"), "{rel_err}");

    // 14. options_using inside Repeater inside RelationManager form
    struct BadRelRepeaterParent;
    impl Resource for BadRelRepeaterParent {
        type Model = V19Parent;
        type User = User;
        type CreateInput = ParentInput;
        type UpdateInput = ParentInput;
        const SLUG: &'static str = "bad-rel-rep-parent";
        const ICON: Icon = Icon::Layers;
        fn label() -> &'static str {
            "cha"
        }
        fn plural_label() -> &'static str {
            "Cha"
        }
        fn table(t: Table<V19Parent>) -> Table<V19Parent> {
            t.column(TextColumn::make(V19Parent::name))
        }
        fn form(f: Form<V19Parent>) -> Form<V19Parent> {
            f.field(TextInput::make(V19Parent::name))
        }
        fn relations() -> Vec<RelationManager<V19Parent, User>> {
            vec![
                RelationManager::has_many::<V19ItemResource>("items", V19Item::parent_id)
                    .title("Mục")
                    .table(|t| t.column(TextColumn::make(V19Item::name)))
                    .form(|f| {
                        f.field(
                            Repeater::make(V19Item::groups).field(
                                Select::make_untyped("sub")
                                    .options_using(|_: OptionsContext<User>| async { Ok(Vec::new()) }),
                            ),
                        )
                    })
                    .into(),
            ]
        }
        fn query(_: &User) -> Builder<V19Parent> {
            V19Parent::query()
        }
        fn can_view_any(_: &User) -> bool {
            true
        }
        fn can_view(_: &User, _: &V19Parent) -> bool {
            true
        }
        fn can_create(_: &User) -> bool {
            true
        }
        fn can_update(_: &User, _: &V19Parent) -> bool {
            true
        }
        fn can_delete(_: &User, _: &V19Parent) -> bool {
            true
        }
        async fn create(_: ParentInput) -> laravel::Result<V19Parent> {
            unimplemented!()
        }
        async fn update(_: V19Parent, _: ParentInput) -> laravel::Result<V19Parent> {
            unimplemented!()
        }
        async fn delete(_: V19Parent) -> laravel::Result<()> {
            unimplemented!()
        }
    }
    let rel_rep_err = Panel::<User>::make("admin")
        .access(can_use_panel)
        .resource::<BadRelRepeaterParent>()
        .resource::<V19ItemResource>()
        .check()
        .expect_err("options_using in Repeater inside RelationManager")
        .to_string();
    assert!(rel_rep_err.contains("RelationManager"), "{rel_rep_err}");

    // 15. Action dialog depends_on missing field
    struct BadActionDialog;
    impl Resource for BadActionDialog {
        type Model = V19Parent;
        type User = User;
        type CreateInput = ParentInput;
        type UpdateInput = ParentInput;
        const SLUG: &'static str = "bad-action-dialog";
        const ICON: Icon = Icon::Layers;
        fn label() -> &'static str {
            "cha"
        }
        fn plural_label() -> &'static str {
            "Cha"
        }
        fn table(t: Table<V19Parent>) -> Table<V19Parent> {
            t.column(TextColumn::make(V19Parent::name)).header_action(
                HeaderAction::make("bad-act", "Bad")
                    .can_run(is_admin)
                    .field(
                        Select::make_untyped("opt")
                            .options_using(|_: OptionsContext<User>| async { Ok(Vec::new()) })
                            .depends_on(["missing_field"]),
                    )
                    .handle(|_| async { Ok(ActionOutcome::success("ok")) }),
            )
        }
        fn form(f: Form<V19Parent>) -> Form<V19Parent> {
            f.field(TextInput::make(V19Parent::name))
        }
        fn query(_: &User) -> Builder<V19Parent> {
            V19Parent::query()
        }
        fn can_view_any(_: &User) -> bool {
            true
        }
        fn can_view(_: &User, _: &V19Parent) -> bool {
            true
        }
        fn can_create(_: &User) -> bool {
            true
        }
        fn can_update(_: &User, _: &V19Parent) -> bool {
            true
        }
        fn can_delete(_: &User, _: &V19Parent) -> bool {
            true
        }
        async fn create(_: ParentInput) -> laravel::Result<V19Parent> {
            unimplemented!()
        }
        async fn update(_: V19Parent, _: ParentInput) -> laravel::Result<V19Parent> {
            unimplemented!()
        }
        async fn delete(_: V19Parent) -> laravel::Result<()> {
            unimplemented!()
        }
    }
    let act_err = Panel::<User>::make("admin")
        .access(can_use_panel)
        .resource::<BadActionDialog>()
        .check()
        .expect_err("action dialog depends_on missing field")
        .to_string();
    assert!(act_err.contains("not a field in this scope"), "{act_err}");

    // 16. TextColumn::download() without .url(..)
    struct BadColumnDownload;
    impl Resource for BadColumnDownload {
        type Model = V19Parent;
        type User = User;
        type CreateInput = ParentInput;
        type UpdateInput = ParentInput;
        const SLUG: &'static str = "bad-col-dl";
        const ICON: Icon = Icon::Layers;
        fn label() -> &'static str {
            "cha"
        }
        fn plural_label() -> &'static str {
            "Cha"
        }
        fn table(t: Table<V19Parent>) -> Table<V19Parent> {
            t.column(TextColumn::make(V19Parent::name).download())
        }
        fn form(f: Form<V19Parent>) -> Form<V19Parent> {
            f.field(TextInput::make(V19Parent::name))
        }
        fn query(_: &User) -> Builder<V19Parent> {
            V19Parent::query()
        }
        fn can_view_any(_: &User) -> bool {
            true
        }
        fn can_view(_: &User, _: &V19Parent) -> bool {
            true
        }
        fn can_create(_: &User) -> bool {
            true
        }
        fn can_update(_: &User, _: &V19Parent) -> bool {
            true
        }
        fn can_delete(_: &User, _: &V19Parent) -> bool {
            true
        }
        async fn create(_: ParentInput) -> laravel::Result<V19Parent> {
            unimplemented!()
        }
        async fn update(_: V19Parent, _: ParentInput) -> laravel::Result<V19Parent> {
            unimplemented!()
        }
        async fn delete(_: V19Parent) -> laravel::Result<()> {
            unimplemented!()
        }
    }
    let col_dl_err = Panel::<User>::make("admin")
        .access(can_use_panel)
        .resource::<BadColumnDownload>()
        .check()
        .expect_err("TextColumn download without url")
        .to_string();
    assert!(col_dl_err.contains(".download()` without `.url(..)"), "{col_dl_err}");

    // 17. TextEntry::download() without .url(..)
    struct BadEntryDownload;
    impl Resource for BadEntryDownload {
        type Model = V19Parent;
        type User = User;
        type CreateInput = ParentInput;
        type UpdateInput = ParentInput;
        const SLUG: &'static str = "bad-entry-dl";
        const ICON: Icon = Icon::Layers;
        fn label() -> &'static str {
            "cha"
        }
        fn plural_label() -> &'static str {
            "Cha"
        }
        fn table(t: Table<V19Parent>) -> Table<V19Parent> {
            t.column(TextColumn::make(V19Parent::name))
        }
        fn form(f: Form<V19Parent>) -> Form<V19Parent> {
            f.field(TextInput::make(V19Parent::name))
        }
        fn infolist(i: Infolist<V19Parent>) -> Infolist<V19Parent> {
            i.entry(TextEntry::make(V19Parent::name).download())
        }
        fn query(_: &User) -> Builder<V19Parent> {
            V19Parent::query()
        }
        fn can_view_any(_: &User) -> bool {
            true
        }
        fn can_view(_: &User, _: &V19Parent) -> bool {
            true
        }
        fn can_create(_: &User) -> bool {
            true
        }
        fn can_update(_: &User, _: &V19Parent) -> bool {
            true
        }
        fn can_delete(_: &User, _: &V19Parent) -> bool {
            true
        }
        async fn create(_: ParentInput) -> laravel::Result<V19Parent> {
            unimplemented!()
        }
        async fn update(_: V19Parent, _: ParentInput) -> laravel::Result<V19Parent> {
            unimplemented!()
        }
        async fn delete(_: V19Parent) -> laravel::Result<()> {
            unimplemented!()
        }
    }
    let entry_dl_err = Panel::<User>::make("admin")
        .access(can_use_panel)
        .resource::<BadEntryDownload>()
        .check()
        .expect_err("TextEntry download without url")
        .to_string();
    assert!(
        entry_dl_err.contains(".download()` without `.url(..)"),
        "{entry_dl_err}"
    );
}

// =========================================================================
// 2. POST {path}/_options/{resource}/{field_path}
// =========================================================================

#[laravel::test(app = create_v19_app)]
async fn post_options_access_paths_filtering_cap_and_errors(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let viewer = user("viewer").await;

    let admin_item = create!(V19Item {
        name: "Mục quản trị",
        code: "ADM-1",
        owner_id: Some(admin.id),
    })
    .await
    .unwrap();
    let staff_item = create!(V19Item {
        name: "Mục nhân viên",
        code: "STF-1",
        owner_id: Some(staff.id),
    })
    .await
    .unwrap();
    let staff_locked = create!(V19Item {
        name: "Mục khoá",
        code: "STF-LOCK",
        owner_id: Some(staff.id),
        locked: true,
    })
    .await
    .unwrap();
    let trashed_item = create!(V19Item {
        name: "Mục thùng rác",
        code: "TRASH-1",
        owner_id: Some(admin.id),
        deleted_at: Timestamp::now(),
    })
    .await
    .unwrap();

    // Schema emits options_from_server: true, depends_on, and omits options.
    let create_schema = app.get("/admin/_schema?page=v19-items/create").acting_as(&admin).await;
    create_schema.assert_ok();
    assert_schema("Page", &create_schema.json());
    let fields = create_schema.json()["form"]["sections"][0]["fields"]
        .as_array()
        .unwrap()
        .clone();
    let city_schema = fields.iter().find(|f| f["name"] == "city").unwrap();
    assert_eq!(city_schema["options_from_server"], json!(true));
    assert_eq!(city_schema["depends_on"], json!(["country"]));
    assert!(city_schema.get("options").is_none());

    // 2a. Create form: succeeds, record is None, Vietnamese q filtering (accented, unaccented, case, NFD).
    let resp = app
        .post("/admin/_options/v19-items/city")
        .acting_as(&admin)
        .json(json!({ "form": { "country": "vn" } }))
        .await;
    resp.assert_ok();
    assert_schema("Options", &resp.json());
    assert_eq!(resp.json()["data"].as_array().unwrap().len(), 3);

    for q in ["da nang", "ĐÀ NẴNG", "đà", "d\u{0061}\u{0300}"] {
        let filtered = app
            .post("/admin/_options/v19-items/city")
            .acting_as(&admin)
            .json(json!({ "form": { "country": "vn" }, "q": q }))
            .await;
        filtered.assert_ok();
        assert_schema("Options", &filtered.json());
        let data = filtered.json()["data"].as_array().unwrap().clone();
        assert_eq!(data.len(), 1, "q={q:?} -> {data:?}");
        assert_eq!(data[0]["value"], json!("dn"));
    }

    // Callback receives ctx.user, ctx.locale, ctx.record (None on create), ctx.q.
    let echo_create = app
        .post("/admin/_options/v19-items/city")
        .acting_as(&admin)
        .json(json!({ "form": { "country": "echo" }, "q": "echo" }))
        .await;
    echo_create.assert_ok();
    let echo_label = echo_create.json()["data"][0]["label"].as_str().unwrap().to_owned();
    assert!(
        echo_label.contains(&format!("u={} loc=Vi rec=- q=echo", admin.id)),
        "{echo_label}"
    );

    // 2b. Edit form: ctx.record is Some(id) after can_update passes.
    let echo_edit = app
        .post("/admin/_options/v19-items/city")
        .acting_as(&admin)
        .json(json!({
            "record": admin_item.id.to_string(),
            "form": { "country": "echo" }
        }))
        .await;
    echo_edit.assert_ok();
    let edit_label = echo_edit.json()["data"][0]["label"].as_str().unwrap().to_owned();
    assert!(edit_label.contains(&format!("rec={}", admin_item.id)), "{edit_label}");

    // 2c. MultiSelect with options_using.
    let multi = app
        .post("/admin/_options/v19-items/tags")
        .acting_as(&admin)
        .json(json!({ "form": { "country": "vn" } }))
        .await;
    multi.assert_ok();
    assert_schema("Options", &multi.json());
    assert_eq!(multi.json()["data"].as_array().unwrap().len(), 2);

    // 2d. Repeater level 1 dotted path (`groups.show_if_value`) with `item` and `item_index`.
    let rep_l1 = app
        .post("/admin/_options/v19-items/groups.show_if_value")
        .acting_as(&admin)
        .json(json!({
            "record": admin_item.id.to_string(),
            "form": {
                "groups": [
                    {
                        "code": "g_1",
                        "name": "Kích cỡ",
                        "values": [
                            { "code": "v_1", "label": "S (16 cm)" },
                            { "code": "v_2", "label": "M (20 cm)" }
                        ]
                    },
                    {
                        "code": "g_2",
                        "name": "Màu kem",
                        "show_if_group": "g_1"
                    }
                ]
            },
            "item": { "code": "g_2", "name": "Màu kem", "show_if_group": "g_1" },
            "item_index": [1]
        }))
        .await;
    rep_l1.assert_ok();
    assert_schema("Options", &rep_l1.json());
    assert_eq!(
        rep_l1.json()["data"],
        json!([
            { "value": "v_1", "label": "S (16 cm)" },
            { "value": "v_2", "label": "M (20 cm)" }
        ])
    );

    // 2e. Repeater level 2 dotted path (`groups.values.sub_opt`) with 2-element `item_index`.
    let rep_l2 = app
        .post("/admin/_options/v19-items/groups.values.sub_opt")
        .acting_as(&admin)
        .json(json!({
            "form": { "groups": [] },
            "item": { "label": "M" },
            "item_index": [1, 0]
        }))
        .await;
    rep_l2.assert_ok();
    assert_schema("Options", &rep_l2.json());
    assert_eq!(rep_l2.json()["data"][0]["value"], json!("idx_1_0"));

    // 2f. Single-record action dialog: receives verified `record`.
    let rec_act = app
        .post("/admin/_options/v19-items/branch")
        .acting_as(&admin)
        .json(json!({
            "action": "assign-branch",
            "record": admin_item.id.to_string(),
            "form": { "region": "south" }
        }))
        .await;
    rec_act.assert_ok();
    assert_schema("Options", &rec_act.json());
    assert_eq!(
        rec_act.json()["data"][0]["label"],
        json!(format!("Chi nhánh HCM ({})", admin_item.id))
    );

    // 2g. Header action dialog: `ctx.record` is always None (even if request passes a `record`).
    let hdr_act = app
        .post("/admin/_options/v19-items/target_dept")
        .acting_as(&admin)
        .json(json!({
            "action": "header-dept",
            "record": admin_item.id.to_string(),
            "form": { "division": "ops" }
        }))
        .await;
    hdr_act.assert_ok();
    assert_schema("Options", &hdr_act.json());
    assert_eq!(hdr_act.json()["data"][0]["label"], json!("Kho vận (none)"));

    // 2h. Bulk action dialog.
    let bulk_act = app
        .post("/admin/_options/v19-items/bulk_opt")
        .acting_as(&admin)
        .json(json!({
            "action": "bulk-tag",
            "form": {}
        }))
        .await;
    bulk_act.assert_ok();
    assert_schema("Options", &bulk_act.json());
    assert_eq!(bulk_act.json()["data"][0]["value"], json!("bulk_ok"));

    // 2i. 200-choice ceiling.
    let capped = app
        .post("/admin/_options/v19-items/city")
        .acting_as(&admin)
        .json(json!({ "form": { "country": "many" } }))
        .await;
    capped.assert_ok();
    assert_schema("Options", &capped.json());
    assert_eq!(capped.json()["data"].as_array().unwrap().len(), 200);

    // 2j. 404 cases: field without options_using, unknown path, unknown nested path, unknown resource.
    for path in [
        "/admin/_options/v19-items/country",
        "/admin/_options/v19-items/name",
        "/admin/_options/v19-items/does_not_exist",
        "/admin/_options/v19-items/groups.nope",
        "/admin/_options/unknown-slug/city",
    ] {
        app.post(path)
            .acting_as(&admin)
            .json(json!({ "form": {} }))
            .await
            .assert_status(404);
    }

    // 2k. 401/403/404 access branches — callback MUST NOT run on any denied request!
    app.post("/admin/_options/v19-items/city")
        .header("accept", "application/json")
        .json(json!({ "form": { "country": "vn" } }))
        .await
        .assert_status(401);

    let city_before = CITY_CALLBACK_CALLS.load(Ordering::SeqCst);
    // Viewer lacks can_create -> 403 (even with missing `form`: 403 beats 422).
    app.post("/admin/_options/v19-items/city")
        .acting_as(&viewer)
        .json(json!({}))
        .await
        .assert_status(403);
    // Viewer lacks can_update on edit form -> 403.
    app.post("/admin/_options/v19-items/city")
        .acting_as(&viewer)
        .json(json!({ "record": admin_item.id.to_string(), "form": { "country": "vn" } }))
        .await
        .assert_status(403);
    // Staff lacks can_update on their own locked record -> 403.
    app.post("/admin/_options/v19-items/city")
        .acting_as(&staff)
        .json(json!({ "record": staff_locked.id.to_string(), "form": { "country": "vn" } }))
        .await
        .assert_status(403);
    // Staff requesting admin's record (outside staff's query(user)) -> 404 (cannot read foreign record).
    app.post("/admin/_options/v19-items/city")
        .acting_as(&staff)
        .json(json!({ "record": admin_item.id.to_string(), "form": { "country": "vn" } }))
        .await
        .assert_status(404);
    assert_eq!(
        CITY_CALLBACK_CALLS.load(Ordering::SeqCst),
        city_before,
        "city callback must never run on 403/404"
    );

    let rec_act_before = RECORD_ACTION_CALLBACK_CALLS.load(Ordering::SeqCst);
    // Single-record action without `record` -> 404.
    app.post("/admin/_options/v19-items/branch")
        .acting_as(&admin)
        .json(json!({ "action": "assign-branch", "form": { "region": "south" } }))
        .await
        .assert_status(404);
    // Single-record action on trashed record -> 404.
    app.post("/admin/_options/v19-items/branch")
        .acting_as(&admin)
        .json(json!({
            "action": "assign-branch",
            "record": trashed_item.id.to_string(),
            "form": { "region": "south" }
        }))
        .await
        .assert_status(404);
    // Single-record action where can_run is false (viewer, or staff on locked record) -> 403.
    app.post("/admin/_options/v19-items/branch")
        .acting_as(&viewer)
        .json(json!({
            "action": "assign-branch",
            "record": admin_item.id.to_string(),
            "form": { "region": "south" }
        }))
        .await
        .assert_status(403);
    app.post("/admin/_options/v19-items/branch")
        .acting_as(&staff)
        .json(json!({
            "action": "assign-branch",
            "record": staff_locked.id.to_string(),
            "form": { "region": "south" }
        }))
        .await
        .assert_status(403);
    // Staff on admin's record -> 404.
    app.post("/admin/_options/v19-items/branch")
        .acting_as(&staff)
        .json(json!({
            "action": "assign-branch",
            "record": admin_item.id.to_string(),
            "form": { "region": "south" }
        }))
        .await
        .assert_status(404);
    assert_eq!(
        RECORD_ACTION_CALLBACK_CALLS.load(Ordering::SeqCst),
        rec_act_before,
        "record action callback must never run on 403/404"
    );

    // Staff on their own unlocked record DOES succeed!
    app.post("/admin/_options/v19-items/branch")
        .acting_as(&staff)
        .json(json!({
            "action": "assign-branch",
            "record": staff_item.id.to_string(),
            "form": { "region": "south" }
        }))
        .await
        .assert_ok();

    let hdr_before = HEADER_ACTION_CALLBACK_CALLS.load(Ordering::SeqCst);
    // Staff lacks can_run on header action -> 403.
    app.post("/admin/_options/v19-items/target_dept")
        .acting_as(&staff)
        .json(json!({ "action": "header-dept", "form": { "division": "ops" } }))
        .await
        .assert_status(403);
    assert_eq!(
        HEADER_ACTION_CALLBACK_CALLS.load(Ordering::SeqCst),
        hdr_before,
        "header action callback must never run on 403"
    );

    // 2l. 422 invalid OptionsRequest shapes.
    let long_q = "a".repeat(101);
    for bad_body in [
        json!({}),
        json!({ "form": "not-an-object" }),
        json!({ "form": {}, "unknown_key": 1 }),
        json!({ "form": {}, "item": "bad" }),
        json!({ "form": {}, "item_index": [] }),
        json!({ "form": {}, "item_index": [0, 1, 2] }),
        json!({ "form": {}, "item_index": [-1] }),
        json!({ "form": {}, "item_index": ["0"] }),
        json!({ "form": {}, "q": long_q }),
        json!({ "form": {}, "q": 123 }),
        json!({ "form": {}, "record": 123 }),
        json!({ "form": {}, "action": 123 }),
        json!([]),
    ] {
        let bad = app
            .post("/admin/_options/v19-items/city")
            .acting_as(&admin)
            .json(bad_body.clone())
            .await;
        bad.assert_status(422);
        assert_schema("ValidationError", &bad.json());
    }

    // 2m. Callback error -> 500 without leaking error details.
    let err_500 = app
        .post("/admin/_options/v19-items/city")
        .acting_as(&admin)
        .json(json!({ "form": { "country": "boom" } }))
        .await;
    err_500.assert_status(500);
    assert_schema("Error", &err_500.json());
    assert!(
        !err_500.text().contains("SECRET_SQL_ERROR_12345"),
        "500 leaked details: {}",
        err_500.text()
    );
}

// =========================================================================
// 3. Save-time re-validation across forms, Repeaters (2 levels), and actions
// =========================================================================

#[laravel::test(app = create_v19_app)]
async fn save_revalidates_options_using_across_forms_repeaters_and_actions(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;

    // 3a. Create: invalid top-level Select -> 422 at `city`.
    let bad_city = app
        .post("/admin/_records/v19-items")
        .acting_as(&admin)
        .json(json!({
            "name": "Mục 1",
            "code": "I-1",
            "country": "vn",
            "city": "tyo"
        }))
        .await;
    bad_city.assert_status(422);
    assert_schema("ValidationError", &bad_city.json());
    assert!(bad_city.json()["errors"]["city"].is_array(), "{}", bad_city.json());

    // 3b. Create: invalid MultiSelect (one valid + one invalid) -> 422 at `tags`.
    let bad_tags = app
        .post("/admin/_records/v19-items")
        .acting_as(&admin)
        .json(json!({
            "name": "Mục 1",
            "code": "I-1",
            "country": "vn",
            "city": "hcm",
            "tags": ["t_bac", "t_invalid"]
        }))
        .await;
    bad_tags.assert_status(422);
    assert!(bad_tags.json()["errors"]["tags"].is_array(), "{}", bad_tags.json());

    // 3c. Create: hidden (`show_hidden = false`) and locked (`locked = true`) options_using fields skip check & drop values.
    // Empty values (`""` / `[]`) also pass (left to `required`).
    let created = app
        .post("/admin/_records/v19-items")
        .acting_as(&admin)
        .json(json!({
            "name": "Mục hợp lệ",
            "code": "I-OK",
            "country": "vn",
            "city": "hcm",
            "tags": ["t_bac", "t_nam"],
            "show_hidden": false,
            "hidden_opt": "bogus_ignored_because_hidden",
            "locked": true,
            "locked_opt": "bogus_ignored_because_locked",
            "groups": [
                {
                    "name": "Kích cỡ",
                    "values": [
                        { "label": "S", "sub_opt": "idx_0_0" }
                    ]
                }
            ]
        }))
        .await;
    created.assert_status(201);
    let id = created.json()["key"].as_str().unwrap().to_owned();
    let item = V19Item::find(id.parse::<u64>().unwrap()).await.unwrap().unwrap();
    assert_eq!(item.city.as_deref(), Some("hcm"));
    assert_eq!(
        item.tags.as_ref().map(|t| &t.0),
        Some(&vec!["t_bac".to_owned(), "t_nam".to_owned()])
    );
    assert_eq!(item.hidden_opt, None);
    assert_eq!(item.locked_opt, None);

    // 3d. Create: invalid nested Repeater level-2 sub_opt -> 422 at `groups.0.values.0.sub_opt`.
    let bad_l2 = app
        .post("/admin/_records/v19-items")
        .acting_as(&admin)
        .json(json!({
            "name": "Mục lỗi L2",
            "code": "I-L2",
            "groups": [
                {
                    "name": "Kích cỡ",
                    "values": [
                        { "label": "S", "sub_opt": "not_allowed" }
                    ]
                }
            ]
        }))
        .await;
    bad_l2.assert_status(422);
    assert!(
        bad_l2.json()["errors"]["groups.0.values.0.sub_opt"].is_array(),
        "{}",
        bad_l2.json()
    );

    // 3e. Update (partial PATCH omitting `country`): sees stored `country == "vn"`, accepts `hn`, rejects `tyo`.
    app.patch(format!("/admin/_records/v19-items/{id}"))
        .acting_as(&admin)
        .json(json!({ "city": "hn" }))
        .await
        .assert_ok();
    assert_eq!(
        V19Item::find(item.id).await.unwrap().unwrap().city.as_deref(),
        Some("hn")
    );

    let bad_patch = app
        .patch(format!("/admin/_records/v19-items/{id}"))
        .acting_as(&admin)
        .json(json!({ "city": "tyo" }))
        .await;
    bad_patch.assert_status(422);
    assert!(bad_patch.json()["errors"]["city"].is_array());
    assert_eq!(
        V19Item::find(item.id).await.unwrap().unwrap().city.as_deref(),
        Some("hn"),
        "failed save must not modify DB"
    );

    // 3f. Update Repeater level 1 dependent options (`show_if_group` & `show_if_value`):
    // First store server-assigned codes on the item, then test valid & invalid dependent choices.
    let mut stored = V19Item::find(item.id).await.unwrap().unwrap();
    let seeded_groups = json!([
        {
            "code": "g_1",
            "locked": false,
            "name": "Kích cỡ",
            "values": [
                { "code": "v_1", "label": "S" },
                { "code": "v_2", "label": "M" }
            ]
        },
        {
            "code": "g_2",
            "locked": true,
            "name": "Màu kem",
            "show_if_group": "g_1",
            "show_if_value": "v_1",
            "values": []
        },
        {
            "code": "g_3",
            "locked": false,
            "name": "Hộp quà",
            "values": []
        }
    ]);
    update!(stored {
        groups: Some(seeded_groups)
    })
    .await
    .unwrap();

    // Valid dependent choice on g_3 (`show_if_group: "g_1"`, `show_if_value: "v_2"`),
    // and locked g_2 sending bogus `show_if_value` is ignored (keeps stored `"v_1"`).
    app.patch(format!("/admin/_records/v19-items/{id}"))
        .acting_as(&admin)
        .json(json!({
            "groups": [
                {
                    "code": "g_1",
                    "name": "Kích cỡ",
                    "values": [
                        { "code": "v_1", "label": "S" },
                        { "code": "v_2", "label": "M" }
                    ]
                },
                {
                    "code": "g_2",
                    "name": "Màu kem",
                    "show_if_group": "g_1",
                    "show_if_value": "bogus_ignored_because_locked",
                    "values": []
                },
                {
                    "code": "g_3",
                    "name": "Hộp quà",
                    "show_if_group": "g_1",
                    "show_if_value": "v_2",
                    "values": []
                }
            ]
        }))
        .await
        .assert_ok();
    let saved_groups = V19Item::find(item.id).await.unwrap().unwrap().groups.unwrap();
    assert_eq!(saved_groups[1]["show_if_value"], json!("v_1"));
    assert_eq!(saved_groups[2]["show_if_value"], json!("v_2"));

    // Invalid dependent choice on g_3 (`show_if_value: "v_99"`) -> 422 at `groups.2.show_if_value`.
    let bad_dep = app
        .patch(format!("/admin/_records/v19-items/{id}"))
        .acting_as(&admin)
        .json(json!({
            "groups": [
                {
                    "code": "g_1",
                    "name": "Kích cỡ",
                    "values": [
                        { "code": "v_1", "label": "S" },
                        { "code": "v_2", "label": "M" }
                    ]
                },
                {
                    "code": "g_2",
                    "name": "Màu kem",
                    "show_if_group": "g_1",
                    "values": []
                },
                {
                    "code": "g_3",
                    "name": "Hộp quà",
                    "show_if_group": "g_1",
                    "show_if_value": "v_99",
                    "values": []
                }
            ]
        }))
        .await;
    bad_dep.assert_status(422);
    assert!(
        bad_dep.json()["errors"]["groups.2.show_if_value"].is_array(),
        "{}",
        bad_dep.json()
    );

    // 3g. Update: callback failure -> 500 without leaking details.
    let save_500 = app
        .patch(format!("/admin/_records/v19-items/{id}"))
        .acting_as(&admin)
        .json(json!({ "country": "boom", "city": "anything" }))
        .await;
    save_500.assert_status(500);
    assert!(
        !save_500.text().contains("SECRET_SQL_ERROR_12345"),
        "save 500 leaked details: {}",
        save_500.text()
    );

    // 3h. Unauthorized update gets 403 before 422.
    app.patch(format!("/admin/_records/v19-items/{id}"))
        .acting_as(&viewer)
        .json(json!({ "city": "tyo" }))
        .await
        .assert_status(403);

    // 3i. Custom action dialogs: single-record, header, and bulk actions re-validate options_using.
    let bad_rec_act = app
        .post("/admin/_action/v19-items/assign-branch")
        .acting_as(&admin)
        .json(json!({
            "key": id,
            "data": { "region": "south", "branch": "b_hn" }
        }))
        .await;
    bad_rec_act.assert_status(422);
    assert!(bad_rec_act.json()["errors"]["branch"].is_array());

    // Hidden `extra_opt` in dialog skips check; valid `branch` passes.
    let ok_rec_act = app
        .post("/admin/_action/v19-items/assign-branch")
        .acting_as(&admin)
        .json(json!({
            "key": id,
            "data": {
                "region": "south",
                "branch": "b_hcm",
                "show_extra": false,
                "extra_opt": "bogus_hidden_dialog_val"
            }
        }))
        .await;
    ok_rec_act.assert_ok();

    let bad_hdr_act = app
        .post("/admin/_action/v19-items/header-dept")
        .acting_as(&admin)
        .json(json!({
            "data": { "division": "ops", "target_dept": "d_ban" }
        }))
        .await;
    bad_hdr_act.assert_status(422);
    assert!(bad_hdr_act.json()["errors"]["target_dept"].is_array());

    app.post("/admin/_action/v19-items/header-dept")
        .acting_as(&admin)
        .json(json!({
            "data": { "division": "ops", "target_dept": "d_kho" }
        }))
        .await
        .assert_ok();

    let bad_bulk_act = app
        .post("/admin/_action/v19-items/bulk-tag")
        .acting_as(&admin)
        .json(json!({
            "ids": [id],
            "data": { "bulk_opt": "invalid" }
        }))
        .await;
    bad_bulk_act.assert_status(422);
    assert!(bad_bulk_act.json()["errors"]["bulk_opt"].is_array());

    app.post("/admin/_action/v19-items/bulk-tag")
        .acting_as(&admin)
        .json(json!({
            "ids": [id],
            "data": { "bulk_opt": "bulk_ok" }
        }))
        .await
        .assert_ok();
}

// =========================================================================
// 4. TextColumn & TextEntry links (`url`, `download`, `_urls`, CSV)
// =========================================================================

#[laravel::test(app = create_v19_app)]
async fn text_links_emit_safe_urls_drop_unsafe_ones_and_keep_csv_plain(app: Application) {
    let admin = user("admin").await;
    let parent = create!(V19Parent { name: "Cha 1" }).await.unwrap();

    // Schema emits `link: "page"` and `link: "download"` on table, relation table, widget, and infolist.
    let list_schema = app.get("/admin/_schema?page=v19-items").acting_as(&admin).await;
    list_schema.assert_ok();
    assert_schema("Page", &list_schema.json());
    let cols = list_schema.json()["table"]["columns"].as_array().unwrap().clone();
    assert_eq!(cols[0]["link"], json!("page"));
    assert_eq!(cols[1]["link"], json!("download"));

    let good_page = create!(V19Item {
        parent_id: Some(parent.id),
        name: "Tốt page",
        code: "GOOD-PAGE",
        link_url: Some("/admin/orders/1"),
    })
    .await
    .unwrap();
    let good_dl = create!(V19Item {
        parent_id: Some(parent.id),
        name: "Tốt tải",
        code: "GOOD-DL",
        link_url: Some("/admin/_files/products/1/image_path"),
    })
    .await
    .unwrap();
    let exact_2048 = format!("/{}", "a".repeat(2047));
    let good_max = create!(V19Item {
        parent_id: Some(parent.id),
        name: "Tốt 2048",
        code: "GOOD-2048",
        link_url: Some(exact_2048.as_str()),
    })
    .await
    .unwrap();

    let too_long_2049 = format!("/{}", "a".repeat(2048));
    let bad_urls = [
        ("BAD-JS", "javascript:alert(1)"),
        ("BAD-PROTO", "//evil.example"),
        ("BAD-BSLASH", "/a\\b"),
        ("BAD-SPACE", "/a b"),
        ("BAD-HTTP", "http://x"),
        ("BAD-LEN", too_long_2049.as_str()),
        ("BAD-CTRL", "/a\x01b"),
    ];
    let mut bad_items = Vec::new();
    for (code, url) in bad_urls {
        let rec = create!(V19Item {
            parent_id: Some(parent.id),
            name: "Xấu",
            code,
            link_url: Some(url),
        })
        .await
        .unwrap();
        bad_items.push((code, rec));
    }

    // 4a. `_rows`: safe URLs kept, every unsafe URL dropped (and `_urls` omitted when empty).
    let rows = app.get("/admin/_rows/v19-items?per_page=25").acting_as(&admin).await;
    rows.assert_ok();
    assert_schema("Rows", &rows.json());
    let data = rows.json()["data"].as_array().unwrap().clone();
    let row_by_code = |code: &str| data.iter().find(|r| r["code"] == json!(code)).unwrap().clone();

    assert_eq!(row_by_code("GOOD-PAGE")["_urls"], json!({ "code": "/admin/orders/1" }));
    assert_eq!(
        row_by_code("GOOD-DL")["_urls"],
        json!({
            "code": "/admin/_files/products/1/image_path",
            "name": "/admin/_files/products/1/image_path"
        })
    );
    assert_eq!(row_by_code("GOOD-2048")["_urls"], json!({ "code": exact_2048 }));
    for (code, _) in &bad_items {
        assert!(
            row_by_code(code).get("_urls").is_none(),
            "unsafe URL for {code} must be dropped and `_urls` omitted: {}",
            row_by_code(code)
        );
    }

    // 4b. Relation manager `_rows`: emits `_urls` for valid URLs and omits for unsafe.
    let rel_rows = app
        .get(format!("/admin/_relations/v19-parents/{}/items/_rows", parent.id))
        .acting_as(&admin)
        .await;
    rel_rows.assert_ok();
    assert_schema("Rows", &rel_rows.json());
    let rel_data = rel_rows.json()["data"].as_array().unwrap().clone();
    let rel_good = rel_data.iter().find(|r| r["code"] == json!("GOOD-PAGE")).unwrap();
    assert_eq!(rel_good["_urls"], json!({ "code": "/admin/orders/1" }));
    let rel_bad = rel_data.iter().find(|r| r["code"] == json!("BAD-JS")).unwrap();
    assert!(rel_bad.get("_urls").is_none());

    // 4c. TableWidget (`GET _widgets/muc-moi`): uses shared row projection -> emits `_urls`.
    let widget = app.get("/admin/_widgets/muc-moi").acting_as(&admin).await;
    widget.assert_ok();
    assert_schema("TableWidgetData", &widget.json());
    let widget_rows = widget.json()["data"].as_array().unwrap().clone();
    let widget_good = widget_rows.iter().find(|r| r["code"] == json!("GOOD-PAGE")).unwrap();
    assert_eq!(widget_good["_urls"], json!({ "code": "/admin/orders/1" }));
    let widget_bad = widget_rows.iter().find(|r| r["code"] == json!("BAD-JS")).unwrap();
    assert!(widget_bad.get("_urls").is_none());

    // 4d. View page schema + `_infolist`: safe URLs kept, unsafe URLs dropped, `_urls` omitted when empty.
    let view_schema = app
        .get(format!("/admin/_schema?page=v19-items/{}", good_dl.id))
        .acting_as(&admin)
        .await;
    view_schema.assert_ok();
    assert_schema("Page", &view_schema.json());
    let entries = view_schema.json()["infolist"]["sections"][0]["entries"]
        .as_array()
        .unwrap()
        .clone();
    assert_eq!(entries[0]["link"], json!("page"));
    assert_eq!(entries[1]["link"], json!("download"));

    let infolist_good = app
        .get(format!("/admin/_infolist/v19-items/{}", good_page.id))
        .acting_as(&admin)
        .await;
    infolist_good.assert_ok();
    assert_schema("InfolistRecord", &infolist_good.json());
    assert_eq!(infolist_good.json()["_urls"], json!({ "code": "/admin/orders/1" }));

    let infolist_dl = app
        .get(format!("/admin/_infolist/v19-items/{}", good_dl.id))
        .acting_as(&admin)
        .await;
    infolist_dl.assert_ok();
    assert_schema("InfolistRecord", &infolist_dl.json());
    assert_eq!(
        infolist_dl.json()["_urls"],
        json!({
            "code": "/admin/_files/products/1/image_path",
            "name": "/admin/_files/products/1/image_path"
        })
    );

    let infolist_2048 = app
        .get(format!("/admin/_infolist/v19-items/{}", good_max.id))
        .acting_as(&admin)
        .await;
    infolist_2048.assert_ok();
    assert_schema("InfolistRecord", &infolist_2048.json());
    assert_eq!(infolist_2048.json()["_urls"], json!({ "code": exact_2048 }));

    for (code, rec) in &bad_items {
        let info_bad = app
            .get(format!("/admin/_infolist/v19-items/{}", rec.id))
            .acting_as(&admin)
            .await;
        info_bad.assert_ok();
        assert_schema("InfolistRecord", &info_bad.json());
        assert!(
            info_bad.json().get("_urls").is_none(),
            "unsafe URL for {code} must be omitted from _infolist: {}",
            info_bad.json()
        );
    }

    // 4e. CSV exports plain text only, never URLs.
    let csv = app.get("/admin/_export/v19-items").acting_as(&admin).await;
    csv.assert_ok();
    let body = csv.text();
    assert!(body.contains("GOOD-PAGE,Tốt page\r\n"), "{body}");
    assert!(body.contains("GOOD-DL,Tốt tải\r\n"), "{body}");
    assert!(!body.contains("/admin/orders/1"), "CSV must not contain URLs: {body}");
    assert!(
        !body.contains("/admin/_files/products/1/image_path"),
        "CSV must not contain download URLs: {body}"
    );
}

struct V19AdminOnlyResource;

impl Resource for V19AdminOnlyResource {
    type Model = V19Parent;
    type User = User;
    type CreateInput = ParentInput;
    type UpdateInput = ParentInput;
    const SLUG: &'static str = "v19-admin-only";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "nội bộ"
    }
    fn plural_label() -> &'static str {
        "Nội bộ"
    }
    fn table(table: Table<V19Parent>) -> Table<V19Parent> {
        table.column(TextColumn::make(V19Parent::name)).header_action(
            HeaderAction::make("open-action", "Mở")
                .can_run(|_: &User| true)
                .field(
                    Select::make_untyped("secret_opt")
                        .options_using(|_: OptionsContext<User>| async { Ok(vec![Choice::new("s", "S")]) }),
                )
                .handle(|_| async { Ok(ActionOutcome::success("ok")) }),
        )
    }
    fn form(form: Form<V19Parent>) -> Form<V19Parent> {
        form.field(TextInput::make(V19Parent::name).required())
    }
    fn query(_: &User) -> Builder<V19Parent> {
        V19Parent::query()
    }
    fn can_view_any(u: &User) -> bool {
        is_admin(u)
    }
    fn can_view(u: &User, _: &V19Parent) -> bool {
        is_admin(u)
    }
    fn can_create(u: &User) -> bool {
        is_admin(u)
    }
    fn can_update(u: &User, _: &V19Parent) -> bool {
        is_admin(u)
    }
    fn can_delete(u: &User, _: &V19Parent) -> bool {
        is_admin(u)
    }
    async fn create(input: ParentInput) -> laravel::Result<V19Parent> {
        create!(V19Parent { ..input }).await
    }
    async fn update(mut record: V19Parent, input: ParentInput) -> laravel::Result<V19Parent> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: V19Parent) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

fn create_plain_app() -> Application {
    let panel = || {
        Panel::make("admin")
            .brand("Plain")
            .access(can_use_panel)
            .resource::<V19AdminOnlyResource>()
    };
    configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(panel)).create()
}

fn create_no_links_app() -> Application {
    let panel = || {
        Panel::make("admin")
            .brand("Plain")
            .access(can_use_panel)
            .resource::<V19PlainResource>()
    };
    configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(panel)).create()
}

#[laravel::test(app = create_no_links_app)]
async fn rows_and_infolist_omit_urls_when_no_column_or_entry_declares_url(app: Application) {
    let admin = user("admin").await;
    let p = create!(V19Parent { name: "Trơn 1" }).await.unwrap();

    let rows = app.get("/admin/_rows/v19-plain").acting_as(&admin).await;
    rows.assert_ok();
    assert_schema("Rows", &rows.json());
    assert!(rows.json()["data"][0].get("_urls").is_none());

    let info = app
        .get(format!("/admin/_infolist/v19-plain/{}", p.id))
        .acting_as(&admin)
        .await;
    info.assert_ok();
    assert_schema("InfolistRecord", &info.json());
    assert!(info.json().get("_urls").is_none());
}

#[laravel::test(app = create_plain_app)]
async fn post_options_action_denies_when_resource_view_any_is_false(app: Application) {
    let staff = user("staff").await;
    let admin = user("admin").await;

    // Even though action `can_run` returns true, lacking resource `can_view_any` returns 403.
    app.post("/admin/_options/v19-admin-only/secret_opt")
        .acting_as(&staff)
        .json(json!({ "action": "open-action", "form": {} }))
        .await
        .assert_status(403);

    // Admin has `can_view_any` -> 200.
    app.post("/admin/_options/v19-admin-only/secret_opt")
        .acting_as(&admin)
        .json(json!({ "action": "open-action", "form": {} }))
        .await
        .assert_ok();
}
