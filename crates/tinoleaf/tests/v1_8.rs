//! Integration, adversarial, and boot-check tests for schema v1.8 / Tinoleaf 0.2.2 server features:
//! 1. `visible_when`, dependency chains (hidden = null), untyped `When`, and lifting relation/action restrictions
//! 2. `Repeater` (2-level CRUD, shape & field validation, dotted error paths, key/lock rules, adversarial tests)
//! 3. `Table::reorderable`, `Table::before_reorder`, `_rows` default ordering, and `_reorder` on tables & `has_many`
//! 4. `ActionOutcome::fill_form` filtering (record vs bulk/header) and `ActionOutcome::redirect`

mod common;

use std::sync::Mutex;

use laravel::db::Builder;
use laravel::model::{BelongsToMany, create, model, update};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::{Sometimes, invalid};
use serde_json::{Map, Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

use common::{TestRenderer, User, assert_schema, can_use_panel, configure_with, user};

#[model(table = "v18_groups")]
pub struct V18Group {
    pub id: u64,
    pub name: String,
    #[default]
    pub position: i32,
    #[default]
    pub locked: bool,
    pub owner_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to_many]
    pub badges: BelongsToMany<V18Badge>,
}

#[model(table = "v18_entries")]
pub struct V18Entry {
    pub id: u64,
    pub group_id: u64,
    pub name: String,
    #[default]
    pub kind: String,
    pub question_type: Option<String>,
    pub options_hint: Option<String>,
    pub reason: Option<String>,
    pub extra_note: Option<String>,
    pub items: Option<Value>,
    #[default]
    pub position: i32,
    #[default]
    pub locked: bool,
    pub owner_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model(table = "v18_badges")]
pub struct V18Badge {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input(fills = V18Group)]
#[validate(authenticated)]
pub struct CreateGroupInput {
    #[validate(required)]
    pub name: String,
}

#[laravel::input(fills = V18Group)]
#[validate(authenticated)]
pub struct UpdateGroupInput {
    #[validate(required)]
    pub name: Sometimes<String>,
}

#[laravel::input(fills = V18Entry)]
#[validate(authenticated)]
pub struct CreateEntryInput {
    #[validate(required, exists(V18Group::id))]
    pub group_id: u64,
    #[validate(required)]
    pub name: String,
    #[serde(default = "default_kind")]
    pub kind: String,
    pub question_type: Option<String>,
    pub options_hint: Option<String>,
    pub reason: Option<String>,
    pub extra_note: Option<String>,
    pub items: Option<Value>,
    #[serde(default)]
    pub locked: bool,
}

fn default_kind() -> String {
    "question".to_owned()
}

#[laravel::input(fills = V18Entry)]
#[validate(authenticated)]
pub struct UpdateEntryInput {
    #[validate(required, exists(V18Group::id))]
    pub group_id: Sometimes<u64>,
    #[validate(required)]
    pub name: Sometimes<String>,
    pub kind: Sometimes<String>,
    pub question_type: Sometimes<Option<String>>,
    pub options_hint: Sometimes<Option<String>>,
    pub reason: Sometimes<Option<String>>,
    pub extra_note: Sometimes<Option<String>>,
    pub items: Sometimes<Option<Value>>,
    pub locked: Sometimes<bool>,
}

#[laravel::input(fills = V18Badge)]
#[validate(authenticated)]
pub struct BadgeInput {
    #[validate(required)]
    pub name: String,
}

#[laravel::input]
#[validate(anyone)]
pub struct DialogCondInput {
    #[validate(required)]
    pub mode: String,
    pub note: Option<String>,
    pub locked_note: Option<String>,
    pub default_note: Option<String>,
}

fn is_admin(u: &User) -> bool {
    u.role == "admin"
}

fn can_write(u: &User) -> bool {
    matches!(u.role.as_str(), "admin" | "staff")
}

type CapturedDialog = (String, Option<String>, Option<String>, Option<String>);

/// Captures validated dialog inputs from `dialog-cond` so tests can inspect exact values received.
static LAST_DIALOG_INPUT: std::sync::LazyLock<Mutex<Option<CapturedDialog>>> =
    std::sync::LazyLock::new(|| Mutex::new(None));

struct V18BadgeResource;

impl Resource for V18BadgeResource {
    type Model = V18Badge;
    type User = User;
    type CreateInput = BadgeInput;
    type UpdateInput = BadgeInput;
    const SLUG: &'static str = "v18-badges";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "nhãn"
    }
    fn plural_label() -> &'static str {
        "Nhãn"
    }
    fn table(table: Table<V18Badge>) -> Table<V18Badge> {
        table.column(TextColumn::make(V18Badge::name).label("Tên"))
    }
    fn form(form: Form<V18Badge>) -> Form<V18Badge> {
        form.field(TextInput::make(V18Badge::name).label("Tên").required())
    }
    fn query(_: &User) -> Builder<V18Badge> {
        V18Badge::query()
    }
    fn can_view_any(u: &User) -> bool {
        can_use_panel(u)
    }
    fn can_view(u: &User, _: &V18Badge) -> bool {
        can_use_panel(u)
    }
    fn can_create(u: &User) -> bool {
        is_admin(u)
    }
    fn can_update(u: &User, _: &V18Badge) -> bool {
        is_admin(u)
    }
    fn can_delete(u: &User, _: &V18Badge) -> bool {
        is_admin(u)
    }
    async fn create(input: BadgeInput) -> laravel::Result<V18Badge> {
        create!(V18Badge { ..input }).await
    }
    async fn update(mut record: V18Badge, input: BadgeInput) -> laravel::Result<V18Badge> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: V18Badge) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

struct V18GroupResource;

impl Resource for V18GroupResource {
    type Model = V18Group;
    type User = User;
    type CreateInput = CreateGroupInput;
    type UpdateInput = UpdateGroupInput;
    const SLUG: &'static str = "v18-groups";
    const ICON: Icon = Icon::Layers;

    fn label() -> &'static str {
        "nhóm"
    }
    fn plural_label() -> &'static str {
        "Nhóm"
    }
    fn table(table: Table<V18Group>) -> Table<V18Group> {
        table
            .column(TextColumn::make(V18Group::name).label("Tên").sortable())
            .column(NumberColumn::make(V18Group::position).label("Vị trí"))
            .reorderable(V18Group::position)
            .before_reorder(|ctx: ActionContext<User>, groups: Vec<V18Group>| async move {
                // Locked groups cannot be placed first.
                if let Some(first) = groups.first()
                    && first.locked
                {
                    let msg = match ctx.locale {
                        Locale::Vi => "Nhóm bị khoá không thể đứng đầu.",
                        Locale::En => "A locked group cannot come first.",
                    };
                    invalid!(keys => msg);
                }
                Ok(())
            })
            .action(EditAction)
    }
    fn form(form: Form<V18Group>) -> Form<V18Group> {
        form.field(TextInput::make(V18Group::name).label("Tên").required())
    }
    fn soft_delete_column() -> Option<laravel::model::Column<V18Group, Option<Timestamp>>> {
        Some(V18Group::deleted_at)
    }
    fn query(user: &User) -> Builder<V18Group> {
        if is_admin(user) || user.role == "viewer" {
            V18Group::query()
        } else {
            V18Group::query().filter(V18Group::owner_id.eq(user.id))
        }
    }
    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }
    fn can_view(user: &User, _: &V18Group) -> bool {
        can_use_panel(user)
    }
    fn can_create(user: &User) -> bool {
        can_write(user)
    }
    fn can_update(user: &User, record: &V18Group) -> bool {
        if is_admin(user) {
            true
        } else if user.role == "staff" {
            !record.locked
        } else {
            false
        }
    }
    fn can_delete(user: &User, _: &V18Group) -> bool {
        is_admin(user)
    }
    async fn create(input: CreateGroupInput) -> laravel::Result<V18Group> {
        create!(V18Group { ..input }).await
    }
    async fn update(mut record: V18Group, input: UpdateGroupInput) -> laravel::Result<V18Group> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: V18Group) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }

    fn relations() -> Vec<RelationManager<V18Group, User>> {
        vec![
            RelationManager::has_many::<V18EntryResource>("entries", V18Entry::group_id)
                .title("Mục trong nhóm")
                .table(|t| {
                    t.column(TextColumn::make(V18Entry::name).label("Tên").sortable())
                        .column(NumberColumn::make(V18Entry::position).label("Thứ tự"))
                        .reorderable(V18Entry::position)
                        .before_reorder(|ctx: ActionContext<User>, entries: Vec<V18Entry>| async move {
                            // A locked entry cannot come before an unlocked entry.
                            let mut seen_locked = false;
                            for entry in &entries {
                                if entry.locked {
                                    seen_locked = true;
                                } else if seen_locked {
                                    let msg = match ctx.locale {
                                        Locale::Vi => "Mục khoá phải đứng sau mục thường.",
                                        Locale::En => "Locked entries must come after unlocked ones.",
                                    };
                                    invalid!(keys => msg);
                                }
                            }
                            Ok(())
                        })
                        .action(EditAction)
                })
                .form(|f| {
                    f.field(TextInput::make(V18Entry::name).label("Tên").required())
                        .field(
                            Select::make(V18Entry::kind)
                                .label("Loại")
                                .options([("section", "Mục"), ("question", "Câu hỏi")])
                                .default("question"),
                        )
                        .field(
                            TextInput::make(V18Entry::reason)
                                .label("Lý do")
                                .default("Mặc định quan hệ")
                                .visible_when(When::eq(V18Entry::kind, "section")),
                        )
                        .field(
                            TextInput::make(V18Entry::extra_note)
                                .label("Ghi chú")
                                .default("Ghi chú mặc định")
                                .disabled_when(When::eq(V18Entry::kind, "section")),
                        )
                        .field(
                            Repeater::make(V18Entry::items)
                                .label("Danh sách mục")
                                .item_key("code")
                                .item_label("name")
                                .lock_field("locked")
                                .field(TextInput::make_untyped("name").label("Tên").required().max_length(40)),
                        )
                })
                .into(),
            RelationManager::belongs_to_many::<V18BadgeResource, _>("badges", V18Group::badges, V18Badge::name)
                .title("Nhãn")
                .into(),
        ]
    }
}

fn fill_sample_action() -> Action<V18Entry, User> {
    Action::make("fill-sample", "Điền mẫu")
        .can_run(|u: &User, _: &V18Entry| can_write(u))
        .handle(|_ctx, entry: V18Entry| async move {
            let mut map = Map::new();
            map.insert("reason".into(), json!(format!("Mẫu cho {}", entry.name)));
            map.insert("unknown_secret".into(), json!("must-be-stripped"));
            map.insert("id".into(), json!(999));
            Ok(ActionOutcome::success("Đã điền").fill_form(map))
        })
}

fn go_groups_action() -> Action<V18Entry, User> {
    Action::make("go-groups", "Về nhóm")
        .can_run(|u: &User, _: &V18Entry| can_write(u))
        .handle(|_ctx, _: V18Entry| async move { Ok(ActionOutcome::info("Chuyển trang").redirect("v18-groups")) })
}

fn dialog_cond_action() -> Action<V18Entry, User, tinoleaf::TypedInput<DialogCondInput>> {
    Action::with_input::<DialogCondInput>("dialog-cond", "Hộp thoại điều kiện")
        .field(
            Select::make_untyped("mode")
                .label("Chế độ")
                .options([("simple", "Đơn giản"), ("full", "Đầy đủ")])
                .required()
                .default("simple"),
        )
        .field(
            TextInput::make_untyped("note")
                .label("Ghi chú")
                .visible_when(When::eq_untyped("mode", "full")),
        )
        .field(
            TextInput::make_untyped("default_note")
                .label("Ghi chú mặc định")
                .default("DEF-HIDDEN")
                .visible_when(When::eq_untyped("mode", "full")),
        )
        .field(
            TextInput::make_untyped("locked_note")
                .label("Ghi chú khoá")
                .default("DEF-LOCKED")
                .disabled_when(When::eq_untyped("mode", "simple")),
        )
        .can_run(|u: &User, _: &V18Entry| is_admin(u))
        .handle(|_ctx, _entry: V18Entry, input: DialogCondInput| async move {
            *LAST_DIALOG_INPUT.lock().unwrap() = Some((input.mode, input.note, input.locked_note, input.default_note));
            Ok(ActionOutcome::success("Xong"))
        })
}

struct V18EntryResource;

impl Resource for V18EntryResource {
    type Model = V18Entry;
    type User = User;
    type CreateInput = CreateEntryInput;
    type UpdateInput = UpdateEntryInput;
    const SLUG: &'static str = "v18-entries";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "mục v1.8"
    }
    fn plural_label() -> &'static str {
        "Mục v1.8"
    }
    fn table(table: Table<V18Entry>) -> Table<V18Entry> {
        table
            .column(TextColumn::make(V18Entry::name).label("Tên").sortable())
            .action(EditAction)
            .action(fill_sample_action())
            .action(go_groups_action())
            .action(dialog_cond_action())
            .bulk_action(
                BulkCustomAction::make("bulk-fill", "Điền hàng loạt")
                    .can_run(|u: &User, _: &V18Entry| is_admin(u))
                    .handle_batch(|_ctx, records: Vec<V18Entry>| async move {
                        let mut map = Map::new();
                        map.insert("reason".into(), json!("bulk-should-strip"));
                        Ok(ActionOutcome::success(format!("Đã xử lý {}", records.len())).fill_form(map))
                    }),
            )
            .header_action(
                HeaderAction::make("header-fill", "Điền đầu bảng")
                    .can_run(|u: &User| is_admin(u))
                    .handle(|_ctx| async move {
                        let mut map = Map::new();
                        map.insert("reason".into(), json!("header-should-strip"));
                        Ok(ActionOutcome::success("Đầu bảng").fill_form(map))
                    }),
            )
    }

    fn header_actions() -> Vec<ResourceAction<V18Entry, User>> {
        vec![fill_sample_action().into(), go_groups_action().into()]
    }

    fn form(form: Form<V18Entry>) -> Form<V18Entry> {
        form.columns(2)
            .section(
                Section::make("Cơ bản")
                    .field(
                        Select::make(V18Entry::group_id)
                            .label("Nhóm")
                            .relationship(V18Group::name)
                            .required(),
                    )
                    .field(TextInput::make(V18Entry::name).label("Tên").required())
                    .field(
                        Select::make(V18Entry::kind)
                            .label("Loại")
                            .options([("section", "Mục"), ("question", "Câu hỏi")])
                            .default("question"),
                    )
                    .field(
                        Select::make(V18Entry::question_type)
                            .label("Kiểu câu hỏi")
                            .options([("text", "Văn bản"), ("choice", "Lựa chọn")])
                            .default("text")
                            .visible_when(When::eq(V18Entry::kind, "question")),
                    )
                    .field(
                        TextInput::make(V18Entry::options_hint)
                            .label("Gợi ý lựa chọn")
                            .default("DEFAULT-HINT")
                            .visible_when(When::eq(V18Entry::question_type, "choice")),
                    )
                    .field(
                        Textarea::make(V18Entry::reason)
                            .label("Lý do")
                            .visible_when(When::eq(V18Entry::kind, "section")),
                    )
                    .field(
                        TextInput::make(V18Entry::extra_note)
                            .label("Ghi chú thêm")
                            .default("DEFAULT-EXTRA")
                            .disabled_when(When::blank(V18Entry::question_type)),
                    ),
            )
            .section(
                Section::make("Nhóm lựa chọn").field(
                    Repeater::make(V18Entry::items)
                        .label("Nhóm lựa chọn")
                        .column_span_full()
                        .item_key("code")
                        .item_label("name")
                        .lock_field("locked")
                        .min_items(0)
                        .max_items(5)
                        .columns(2)
                        .field(
                            TextInput::make_untyped("name")
                                .label("Tên nhóm")
                                .required()
                                .max_length(20),
                        )
                        .field(Textarea::make_untyped("bio").label("Mô tả").max_length(50))
                        .field(
                            Select::make_untyped("display")
                                .label("Kiểu hiển thị")
                                .options([
                                    ("buttons", "Nút chọn"),
                                    ("dropdown", "Danh sách thả"),
                                    ("swatch", "Ô màu"),
                                ])
                                .default("buttons")
                                .disabled_when(When::eq_untyped("locked", true)),
                        )
                        .field(
                            Radio::make_untyped("tier")
                                .label("Hạng")
                                .options([("a", "A"), ("b", "B")]),
                        )
                        .field(DatePicker::make_untyped("due_on").label("Ngày"))
                        .field(DateTimePicker::make_untyped("starts_at").label("Thời điểm"))
                        .field(NumberInput::make_untyped("weight").label("Trọng số").min(1).max(10))
                        .field(MoneyInput::make_untyped("fee").label("Phụ phí").min(0).max(500_000))
                        .field(Toggle::make_untyped("active").label("Bật"))
                        .field(
                            TagsInput::make_untyped("tags")
                                .label("Thẻ")
                                .max_items(3)
                                .max_tag_length(10),
                        )
                        .field(
                            CheckboxList::make_untyped("channels")
                                .label("Kênh")
                                .options([("web", "Web"), ("pos", "Quầy")])
                                .max_items(2),
                        )
                        .field(
                            MultiSelect::make_untyped("flags")
                                .label("Cờ")
                                .options([("hot", "Nổi bật"), ("new", "Mới")]),
                        )
                        .field(
                            TextInput::make_untyped("swatch_note")
                                .label("Ghi chú ô màu")
                                .visible_when(When::eq_untyped("display", "swatch")),
                        )
                        .field(
                            Repeater::make_untyped("values")
                                .label("Giá trị")
                                .column_span_full()
                                .item_key("code")
                                .item_label("label")
                                .lock_field("locked")
                                .min_items(0)
                                .max_items(5)
                                .visible_when(When::is_in_untyped("display", ["buttons", "dropdown"]))
                                .field(TextInput::make_untyped("label").label("Nhãn").required().max_length(15)),
                        ),
                ),
            )
    }

    fn soft_delete_column() -> Option<laravel::model::Column<V18Entry, Option<Timestamp>>> {
        Some(V18Entry::deleted_at)
    }
    fn query(user: &User) -> Builder<V18Entry> {
        if is_admin(user) || user.role == "viewer" {
            V18Entry::query()
        } else {
            V18Entry::query().filter(V18Entry::owner_id.eq(user.id))
        }
    }
    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }
    fn can_view(user: &User, _: &V18Entry) -> bool {
        can_use_panel(user)
    }
    fn can_create(user: &User) -> bool {
        can_write(user)
    }
    fn can_update(user: &User, record: &V18Entry) -> bool {
        if is_admin(user) {
            true
        } else if user.role == "staff" {
            !record.locked
        } else {
            false
        }
    }
    fn can_delete(user: &User, _: &V18Entry) -> bool {
        is_admin(user)
    }
    async fn create(input: CreateEntryInput) -> laravel::Result<V18Entry> {
        create!(V18Entry { ..input }).await
    }
    async fn update(mut record: V18Entry, input: UpdateEntryInput) -> laravel::Result<V18Entry> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: V18Entry) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

/// Separate resource without `max_items` on `Repeater` to verify the default 200-item cap and `min_items`/`required`.
struct V18CapEntryResource;

impl Resource for V18CapEntryResource {
    type Model = V18Entry;
    type User = User;
    type CreateInput = CreateEntryInput;
    type UpdateInput = UpdateEntryInput;
    const SLUG: &'static str = "v18-cap";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "mục trần"
    }
    fn plural_label() -> &'static str {
        "Mục trần"
    }
    fn table(table: Table<V18Entry>) -> Table<V18Entry> {
        table.column(TextColumn::make(V18Entry::name).label("Tên"))
    }
    fn form(form: Form<V18Entry>) -> Form<V18Entry> {
        form.field(NumberInput::make(V18Entry::group_id).label("Nhóm").required())
            .field(TextInput::make(V18Entry::name).label("Tên").required())
            .field(
                Repeater::make(V18Entry::items)
                    .label("Danh sách")
                    .required()
                    .min_items(2)
                    .field(TextInput::make_untyped("label").label("Nhãn").required()),
            )
    }
    fn query(_: &User) -> Builder<V18Entry> {
        V18Entry::query()
    }
    fn can_view_any(u: &User) -> bool {
        is_admin(u)
    }
    fn can_view(u: &User, _: &V18Entry) -> bool {
        is_admin(u)
    }
    fn can_create(u: &User) -> bool {
        is_admin(u)
    }
    fn can_update(u: &User, _: &V18Entry) -> bool {
        is_admin(u)
    }
    fn can_delete(u: &User, _: &V18Entry) -> bool {
        is_admin(u)
    }
    async fn create(input: CreateEntryInput) -> laravel::Result<V18Entry> {
        create!(V18Entry { ..input }).await
    }
    async fn update(mut record: V18Entry, input: UpdateEntryInput) -> laravel::Result<V18Entry> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: V18Entry) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

fn panel_vi() -> Panel<User> {
    Panel::<User>::make("v18")
        .path("/v18")
        .brand("Test v1.8")
        .locale(Locale::Vi)
        .access(can_use_panel)
        .resource::<V18GroupResource>()
        .resource::<V18EntryResource>()
        .resource::<V18BadgeResource>()
}

fn panel_en() -> Panel<User> {
    Panel::<User>::make("v18-en")
        .path("/v18-en")
        .brand("Test v1.8 EN")
        .locale(Locale::En)
        .access(can_use_panel)
        .resource::<V18GroupResource>()
        .resource::<V18EntryResource>()
        .resource::<V18BadgeResource>()
}

fn panel_cap() -> Panel<User> {
    Panel::<User>::make("v18-cap")
        .path("/v18-cap")
        .brand("Test v1.8 Cap")
        .locale(Locale::Vi)
        .access(can_use_panel)
        .resource::<V18CapEntryResource>()
}

fn app() -> Application {
    configure_with(
        TinoleafServiceProvider::<TestRenderer>::new()
            .panel(panel_vi)
            .panel(panel_en)
            .panel(panel_cap),
    )
    .create()
}

async fn get(app: &Application, u: &User, path: &str) -> laravel::testing::TestResponse {
    app.get(path).header("accept", "application/json").acting_as(u).await
}

async fn post_json(app: &Application, u: &User, path: &str, body: &Value) -> laravel::testing::TestResponse {
    app.post(path)
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .json(body)
        .acting_as(u)
        .await
}

async fn patch_json(app: &Application, u: &User, path: &str, body: &Value) -> laravel::testing::TestResponse {
    app.patch(path)
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .json(body)
        .acting_as(u)
        .await
}

async fn seed_group(name: &str, position: i32, locked: bool, owner: Option<&User>) -> V18Group {
    create!(V18Group {
        name: name.to_owned(),
        position: position,
        locked: locked,
        owner_id: owner.map(|u| u.id),
    })
    .await
    .expect("seed group")
}

async fn seed_entry(group: &V18Group, name: &str, position: i32, locked: bool, owner: Option<&User>) -> V18Entry {
    create!(V18Entry {
        group_id: group.id,
        name: name.to_owned(),
        kind: "question".to_owned(),
        question_type: Some("choice".to_owned()),
        options_hint: Some("SAVED-HINT".to_owned()),
        reason: Some("SAVED-REASON".to_owned()),
        extra_note: Some("SAVED-EXTRA".to_owned()),
        items: None,
        position: position,
        locked: locked,
        owner_id: owner.map(|u| u.id),
    })
    .await
    .expect("seed entry")
}

#[laravel::test(app = app)]
async fn visible_when_chains_drop_hidden_values_and_check_permissions_first(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let group = seed_group("G1", 1, false, None).await;

    // Schema validates against schema/v1/tinoleaf.schema.json.
    let schema = get(&app, &admin, "/v18/_schema?page=v18-entries/create").await;
    schema.assert_ok();
    assert_schema("Page", &schema.json());

    // 403 before 422 on create.
    post_json(
        &app,
        &viewer,
        "/v18/_records/v18-entries",
        &json!({ "items": "not-an-array" }),
    )
    .await
    .assert_status(403);

    // Create with kind = "section":
    // - `reason` is visible -> keeps submitted value.
    // - `question_type` is hidden -> treated as null -> uses default ("text").
    // - `options_hint` depends on `question_type == "choice"` -> since `question_type` is hidden (null),
    //   `options_hint` is ALSO hidden (chain A -> B -> C) -> drops submitted value and uses default ("DEFAULT-HINT").
    // - `extra_note` has `disabled_when(blank(question_type))` -> since hidden `question_type` is null (blank),
    //   `extra_note` is locked -> drops submitted value and uses default ("DEFAULT-EXTRA").
    let res = post_json(
        &app,
        &admin,
        "/v18/_records/v18-entries",
        &json!({
            "group_id": group.id,
            "name": "Mục 1",
            "kind": "section",
            "question_type": "choice",
            "options_hint": "SPOOFED-HINT",
            "reason": "Lý do hợp lệ",
            "extra_note": "SPOOFED-EXTRA"
        }),
    )
    .await;
    res.assert_status(201);
    let key: u64 = res.json()["key"].as_str().unwrap().parse().unwrap();
    let created = V18Entry::find(key).await.unwrap().unwrap();
    assert_eq!(created.reason.as_deref(), Some("Lý do hợp lệ"));
    assert_eq!(created.question_type.as_deref(), Some("text"));
    assert_eq!(created.options_hint.as_deref(), Some("DEFAULT-HINT"));
    assert_eq!(created.extra_note.as_deref(), Some("DEFAULT-EXTRA"));

    // Update: existing record has kind = "question", question_type = "choice", options_hint = "SAVED-HINT",
    // reason = "SAVED-REASON", extra_note = "SAVED-EXTRA".
    let existing = seed_entry(&group, "Mục 2", 1, false, None).await;

    // 403 before 422 on update.
    patch_json(
        &app,
        &viewer,
        &format!("/v18/_records/v18-entries/{}", existing.id),
        &json!({ "items": "not-an-array" }),
    )
    .await
    .assert_status(403);

    // Switch kind to "section": hides `question_type` (null) -> chain hides `options_hint` and locks `extra_note`.
    // Submitted changes to hidden/locked fields are dropped so stored values remain intact; visible `reason` updates.
    patch_json(
        &app,
        &admin,
        &format!("/v18/_records/v18-entries/{}", existing.id),
        &json!({
            "kind": "section",
            "question_type": "text",
            "options_hint": "TAMPERED-HINT",
            "extra_note": "TAMPERED-EXTRA",
            "reason": "NEW-REASON"
        }),
    )
    .await
    .assert_ok();
    let after = V18Entry::find(existing.id).await.unwrap().unwrap();
    assert_eq!(after.kind, "section");
    assert_eq!(after.reason.as_deref(), Some("NEW-REASON"));
    assert_eq!(after.question_type.as_deref(), Some("choice"));
    assert_eq!(after.options_hint.as_deref(), Some("SAVED-HINT"));
    assert_eq!(after.extra_note.as_deref(), Some("SAVED-EXTRA"));

    // Switch kind back to "question" with question_type = "choice": `reason` is hidden (keeps "NEW-REASON"),
    // `options_hint` and `extra_note` are visible/unlocked and update.
    patch_json(
        &app,
        &admin,
        &format!("/v18/_records/v18-entries/{}", existing.id),
        &json!({
            "kind": "question",
            "question_type": "choice",
            "options_hint": "UPDATED-HINT",
            "extra_note": "UPDATED-EXTRA",
            "reason": "TAMPERED-REASON"
        }),
    )
    .await
    .assert_ok();
    let after2 = V18Entry::find(existing.id).await.unwrap().unwrap();
    assert_eq!(after2.reason.as_deref(), Some("NEW-REASON"));
    assert_eq!(after2.options_hint.as_deref(), Some("UPDATED-HINT"));
    assert_eq!(after2.extra_note.as_deref(), Some("UPDATED-EXTRA"));
}

#[laravel::test(app = app)]
async fn relation_form_and_action_dialog_enforce_conditions_and_permissions(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let group = seed_group("Nhóm 1", 1, false, Some(&staff)).await;

    // Relation manager create with kind = "question": `reason` is hidden (uses default "Mặc định quan hệ"),
    // `extra_note` is unlocked (updates).
    let res = post_json(
        &app,
        &admin,
        &format!("/v18/_relations/v18-groups/{}/entries/_records", group.id),
        &json!({
            "name": "Con 1",
            "kind": "question",
            "reason": "SPOOFED",
            "extra_note": "Ghi chú mới",
            "items": [{ "code": "strip-on-create", "name": "Màu" }]
        }),
    )
    .await;
    res.assert_status(201);
    let child_id: u64 = res.json()["key"].as_str().unwrap().parse().unwrap();
    let mut child = V18Entry::find(child_id).await.unwrap().unwrap();
    assert_eq!(child.reason.as_deref(), Some("Mặc định quan hệ"));
    assert_eq!(child.extra_note.as_deref(), Some("Ghi chú mới"));
    assert_eq!(child.items, Some(json!([{ "locked": false, "name": "Màu" }])));

    // Mark an item as locked in DB, then test relation manager PATCH keeps stored values & blocks locked delete.
    update!(child {
        items: Some(json!([{ "code": "g_1", "locked": true, "name": "Kích cỡ" }])),
    })
    .await
    .unwrap();
    let res = patch_json(
        &app,
        &admin,
        &format!("/v18/_relations/v18-groups/{}/entries/_records/{}", group.id, child.id),
        &json!({
            "kind": "section",
            "reason": "Lý do hợp lệ",
            "extra_note": "SPOOFED-LOCKED",
            "items": []
        }),
    )
    .await;
    res.assert_status(422);
    assert!(res.json()["errors"]["items"][0].as_str().unwrap().contains("Kích cỡ"));

    // Now keep the locked item: `extra_note` is disabled_when(kind == "section") -> stays "Ghi chú mới".
    patch_json(
        &app,
        &admin,
        &format!("/v18/_relations/v18-groups/{}/entries/_records/{}", group.id, child.id),
        &json!({
            "kind": "section",
            "reason": "Lý do mới",
            "extra_note": "SPOOFED-LOCKED",
            "items": [{ "code": "g_1", "locked": false, "name": "Kích cỡ" }]
        }),
    )
    .await
    .assert_ok();
    let child_after = V18Entry::find(child.id).await.unwrap().unwrap();
    assert_eq!(child_after.reason.as_deref(), Some("Lý do mới"));
    assert_eq!(child_after.extra_note.as_deref(), Some("Ghi chú mới"));
    assert_eq!(child_after.items.unwrap()[0]["locked"], json!(true));

    // Action dialog: viewer sees the record via `query(viewer)` but lacks `can_run` (admin only)
    // -> 403 BEFORE 422 even with missing required `mode`.
    let viewer = user("viewer").await;
    post_json(
        &app,
        &viewer,
        "/v18/_action/v18-entries/dialog-cond",
        &json!({ "key": child.id.to_string(), "data": {} }),
    )
    .await
    .assert_status(403);

    // Admin runs dialog-cond with mode = "simple":
    // - `note` hidden (no default) -> None (submitted value dropped)
    // - `default_note` hidden (default "DEF-HIDDEN") -> Some("DEF-HIDDEN")
    // - `locked_note` disabled_when(mode == "simple", default "DEF-LOCKED") -> Some("DEF-LOCKED")
    *LAST_DIALOG_INPUT.lock().unwrap() = None;
    post_json(
        &app,
        &admin,
        "/v18/_action/v18-entries/dialog-cond",
        &json!({
            "key": child.id.to_string(),
            "data": {
                "mode": "simple",
                "note": "SPOOFED-NOTE",
                "default_note": "SPOOFED-DEF",
                "locked_note": "SPOOFED-LOCKED"
            }
        }),
    )
    .await
    .assert_ok();
    assert_eq!(
        *LAST_DIALOG_INPUT.lock().unwrap(),
        Some((
            "simple".into(),
            None,
            Some("DEF-LOCKED".into()),
            Some("DEF-HIDDEN".into()),
        ))
    );

    // Admin runs dialog-cond with mode = "full": all three fields are visible & unlocked -> submitted values pass through.
    post_json(
        &app,
        &admin,
        "/v18/_action/v18-entries/dialog-cond",
        &json!({
            "key": child.id.to_string(),
            "data": {
                "mode": "full",
                "note": "Real note",
                "default_note": "Custom def",
                "locked_note": "Unlocked note"
            }
        }),
    )
    .await
    .assert_ok();
    assert_eq!(
        *LAST_DIALOG_INPUT.lock().unwrap(),
        Some((
            "full".into(),
            Some("Real note".into()),
            Some("Unlocked note".into()),
            Some("Custom def".into()),
        ))
    );
}

#[laravel::test(app = app)]
async fn repeater_crud_shapes_validation_bounds_keys_and_dotted_paths(app: Application) {
    let admin = user("admin").await;
    let group = seed_group("Nhóm Repeater", 1, false, None).await;

    // 1. Create with 2-level repeater, unknown keys, and client-supplied keys (must be stripped on create).
    let res = post_json(
        &app,
        &admin,
        "/v18/_records/v18-entries",
        &json!({
            "group_id": group.id,
            "name": "Bánh kem",
            "items": [
                {
                    "code": "spoofed_g",
                    "locked": true,
                    "rogue_key": "drop-me",
                    "name": "Kích cỡ",
                    "bio": "Chọn đường kính bánh",
                    "display": "buttons",
                    "tier": "a",
                    "due_on": "2026-12-25",
                    "starts_at": "2026-12-25T08:00:00+07:00",
                    "weight": 5,
                    "fee": 25000,
                    "active": true,
                    "tags": ["Nến", "Ghi chữ"],
                    "channels": ["web", "pos"],
                    "flags": ["hot"],
                    "swatch_note": "HIDDEN-MUST-BE-DROPPED",
                    "values": [
                        { "code": "spoofed_v", "locked": true, "extra": 123, "label": "20 cm" },
                        { "label": "24 cm" }
                    ]
                }
            ]
        }),
    )
    .await;
    res.assert_status(201);
    let key: u64 = res.json()["key"].as_str().unwrap().parse().unwrap();

    // Read back via GET _records: returns JSON array as stored, stripped of keys/unknown/hidden fields, locked=false.
    let read = get(&app, &admin, &format!("/v18/_records/v18-entries/{key}")).await;
    read.assert_ok();
    let items = read.json()["data"]["items"].as_array().unwrap().clone();
    assert_eq!(items.len(), 1);
    let g0 = items[0].as_object().unwrap();
    assert!(!g0.contains_key("code"), "create must strip item_key");
    assert!(!g0.contains_key("rogue_key"), "unknown keys must be dropped");
    assert!(!g0.contains_key("swatch_note"), "hidden sub-field must be dropped");
    assert_eq!(g0.get("locked"), Some(&json!(false)), "create forces lock_field false");
    assert_eq!(g0.get("name"), Some(&json!("Kích cỡ")));
    let vals = g0["values"].as_array().unwrap();
    assert_eq!(vals.len(), 2);
    assert!(!vals[0].as_object().unwrap().contains_key("code"));
    assert!(!vals[0].as_object().unwrap().contains_key("extra"));
    assert_eq!(vals[0]["locked"], json!(false));
    assert_eq!(vals[0]["label"], json!("20 cm"));

    // 2. Null value for non-required repeater becomes empty array [].
    patch_json(
        &app,
        &admin,
        &format!("/v18/_records/v18-entries/{key}"),
        &json!({ "items": null }),
    )
    .await
    .assert_ok();
    assert_eq!(V18Entry::find(key).await.unwrap().unwrap().items, Some(json!([])));

    // 3. Wrong shape for EVERY sub-field kind -> 422 at exact dotted path `items.0.<field>`.
    let bad_shapes = [
        ("name", json!(123)),
        ("bio", json!(true)),
        ("display", json!(99)),
        ("tier", json!(false)),
        ("due_on", json!(20261225)),
        ("starts_at", json!(1234567890)),
        ("weight", json!("five")),
        ("fee", json!("10000")),
        ("active", json!("yes")),
        ("tags", json!("not-an-array")),
        ("channels", json!(["web", 2])),
        ("flags", json!({ "hot": true })),
        ("values", json!("not-an-array")),
    ];
    for (field_name, bad_value) in bad_shapes {
        let mut obj = json!({ "name": "Valid", "display": "buttons" });
        obj[field_name] = bad_value;
        let res = post_json(
            &app,
            &admin,
            "/v18/_records/v18-entries",
            &json!({ "group_id": group.id, "name": "Bad", "items": [obj] }),
        )
        .await;
        res.assert_status(422);
        let errors = res.json()["errors"].as_object().unwrap().clone();
        let expected_path = format!("items.0.{field_name}");
        assert!(
            errors.contains_key(&expected_path),
            "expected error at {expected_path}, got {errors:?}"
        );
    }

    // 4. Value validation: required, max_length (Unicode chars), static options, min/max, date/datetime, nested path.
    let res = post_json(
        &app,
        &admin,
        "/v18/_records/v18-entries",
        &json!({
            "group_id": group.id,
            "name": "Bad values",
            "items": [
                {
                    "name": "Một hai ba bốn năm sáu bảy",
                    "display": "invalid_opt",
                    "tier": "z",
                    "due_on": "2026-02-30",
                    "starts_at": "not-a-datetime",
                    "weight": 99,
                    "fee": -10,
                    "channels": ["unknown"],
                    "flags": ["unknown"]
                },
                {
                    "name": "Hợp lệ",
                    "display": "buttons",
                    "values": [
                        { "label": "" }
                    ]
                }
            ]
        }),
    )
    .await;
    res.assert_status(422);
    let errs = res.json()["errors"].as_object().unwrap().clone();
    for path in [
        "items.0.name",
        "items.0.display",
        "items.0.tier",
        "items.0.due_on",
        "items.0.starts_at",
        "items.0.weight",
        "items.0.fee",
        "items.0.channels",
        "items.0.flags",
        "items.1.values.0.label",
    ] {
        assert!(errs.contains_key(path), "missing error at {path}; got {errs:?}");
    }

    // 5. max_items (5 on V18EntryResource).
    let six: Vec<Value> = (0..6).map(|i| json!({ "name": format!("G{i}") })).collect();
    let res = post_json(
        &app,
        &admin,
        "/v18/_records/v18-entries",
        &json!({ "group_id": group.id, "name": "Too many", "items": six }),
    )
    .await;
    res.assert_status(422);
    assert!(res.json()["errors"].get("items").is_some());

    // 6. min_items (2), required, and default 200 cap on V18CapEntryResource.
    let res = post_json(
        &app,
        &admin,
        "/v18-cap/_records/v18-cap",
        &json!({ "group_id": group.id, "name": "Too few", "items": [{ "label": "Only one" }] }),
    )
    .await;
    res.assert_status(422);
    assert!(res.json()["errors"].get("items").is_some());

    let over_200: Vec<Value> = (0..201).map(|i| json!({ "label": format!("L{i}") })).collect();
    let res = post_json(
        &app,
        &admin,
        "/v18-cap/_records/v18-cap",
        &json!({ "group_id": group.id, "name": "Over cap", "items": over_200 }),
    )
    .await;
    res.assert_status(422);
    assert!(res.json()["errors"].get("items").is_some());

    // 7. Duplicate item_key -> 422 at `items.1`, and unmatched item_key on update -> stripped as new item.
    let mut entry = V18Entry::find(key).await.unwrap().unwrap();
    update!(entry {
        items: Some(json!([
            { "code": "g_1", "locked": false, "name": "Nhóm 1", "display": "buttons", "values": [] }
        ])),
    })
    .await
    .unwrap();

    let dup = patch_json(
        &app,
        &admin,
        &format!("/v18/_records/v18-entries/{key}"),
        &json!({
            "items": [
                { "code": "g_1", "name": "Nhóm 1" },
                { "code": "g_1", "name": "Trùng khoá" }
            ]
        }),
    )
    .await;
    dup.assert_status(422);
    assert!(dup.json()["errors"].get("items.1").is_some());

    patch_json(
        &app,
        &admin,
        &format!("/v18/_records/v18-entries/{key}"),
        &json!({
            "items": [
                { "code": "g_1", "name": "Nhóm 1 sửa" },
                { "code": "unknown_from_client", "name": "Nhóm mới" }
            ]
        }),
    )
    .await
    .assert_ok();
    let saved_items = V18Entry::find(key).await.unwrap().unwrap().items.unwrap();
    assert_eq!(saved_items[0]["code"], json!("g_1"));
    assert!(saved_items[1].as_object().unwrap().get("code").is_none());
}

#[laravel::test(app = app)]
async fn repeater_adversarial_locking_protection_and_disabled_subfields(app: Application) {
    let admin = user("admin").await;
    let group = seed_group("Nhóm khoá", 1, false, None).await;

    let mut entry = seed_entry(&group, "Bánh khoá", 1, false, None).await;
    update!(entry {
        items: Some(json!([
            {
                "code": "g_locked",
                "locked": true,
                "name": "Kích cỡ",
                "display": "buttons",
                "values": [
                    { "code": "v_locked", "locked": true, "label": "20 cm" },
                    { "code": "v_free", "locked": false, "label": "24 cm" }
                ]
            },
            {
                "code": "g_parent",
                "locked": false,
                "name": "Màu sắc",
                "display": "buttons",
                "values": [
                    { "code": "v_child_locked", "locked": true, "label": "Đỏ" }
                ]
            }
        ])),
    })
    .await
    .unwrap();

    // 1. Delete locked top-level item -> 422 with exact Vietnamese and English messages.
    let del_vi = patch_json(
        &app,
        &admin,
        &format!("/v18/_records/v18-entries/{}", entry.id),
        &json!({
            "items": [
                { "code": "g_parent", "name": "Màu sắc", "display": "buttons", "values": [{ "code": "v_child_locked", "label": "Đỏ" }] }
            ]
        }),
    )
    .await;
    del_vi.assert_status(422);
    assert_eq!(
        del_vi.json()["errors"]["items"][0],
        json!("Không xóa được «Kích cỡ» vì đã khóa.")
    );

    let del_en = patch_json(
        &app,
        &admin,
        &format!("/v18-en/_records/v18-entries/{}", entry.id),
        &json!({
            "items": [
                { "code": "g_parent", "name": "Màu sắc", "display": "buttons", "values": [{ "code": "v_child_locked", "label": "Đỏ" }] }
            ]
        }),
    )
    .await;
    del_en.assert_status(422);
    assert_eq!(
        del_en.json()["errors"]["items"][0],
        json!("«Kích cỡ» is locked and cannot be removed.")
    );

    // 2. Delete unlocked parent item that contains a locked child -> 422.
    let del_parent = patch_json(
        &app,
        &admin,
        &format!("/v18/_records/v18-entries/{}", entry.id),
        &json!({
            "items": [
                { "code": "g_locked", "name": "Kích cỡ", "display": "buttons", "values": [{ "code": "v_locked", "label": "20 cm" }] }
            ]
        }),
    )
    .await;
    del_parent.assert_status(422);
    assert_eq!(
        del_parent.json()["errors"]["items"][0],
        json!("Không xóa được «Màu sắc» vì đã khóa.")
    );

    // 3. Move locked child (`v_child_locked`) from `g_parent` to `g_locked` -> 422 (missing from its parent).
    let move_child = patch_json(
        &app,
        &admin,
        &format!("/v18/_records/v18-entries/{}", entry.id),
        &json!({
            "items": [
                {
                    "code": "g_locked",
                    "name": "Kích cỡ",
                    "display": "buttons",
                    "values": [
                        { "code": "v_locked", "label": "20 cm" },
                        { "code": "v_child_locked", "label": "Đỏ" }
                    ]
                },
                {
                    "code": "g_parent",
                    "name": "Màu sắc",
                    "display": "buttons",
                    "values": []
                }
            ]
        }),
    )
    .await;
    move_child.assert_status(422);
    assert!(move_child.json()["errors"].get("items.1.values").is_some());

    // 4. Hide nested repeater (`display: "swatch"` hides `values`) on `g_parent` containing locked child -> 422.
    let hide_locked = patch_json(
        &app,
        &admin,
        &format!("/v18/_records/v18-entries/{}", entry.id),
        &json!({
            "items": [
                { "code": "g_locked", "name": "Kích cỡ", "display": "buttons", "values": [{ "code": "v_locked", "label": "20 cm" }] },
                { "code": "g_parent", "name": "Màu sắc", "display": "swatch", "swatch_note": "Ẩn con khoá" }
            ]
        }),
    )
    .await;
    hide_locked.assert_status(422);
    assert!(hide_locked.json()["errors"].get("items.1.values").is_some());

    // 5. Client tries:
    // - `locked: false` on `g_locked` and `v_locked` -> server keeps `true`.
    // - `locked: true` on a new item -> server sets `false`.
    // - changing `display` (which is `disabled_when(locked == true)`) on `g_locked` from `"buttons"` to `"dropdown"` -> keeps `"buttons"`.
    // - sending hidden `swatch_note` when `display == "buttons"` -> stripped from item.
    patch_json(
        &app,
        &admin,
        &format!("/v18/_records/v18-entries/{}", entry.id),
        &json!({
            "items": [
                {
                    "code": "g_locked",
                    "locked": false,
                    "name": "Kích cỡ (đã đổi tên)",
                    "display": "dropdown",
                    "swatch_note": "SHOULD-BE-STRIPPED",
                    "values": [
                        { "code": "v_locked", "locked": false, "label": "20 cm" }
                    ]
                },
                {
                    "code": "g_parent",
                    "locked": true,
                    "name": "Màu sắc",
                    "display": "buttons",
                    "values": [
                        { "code": "v_child_locked", "locked": false, "label": "Đỏ" }
                    ]
                },
                {
                    "locked": true,
                    "name": "Nhóm mới",
                    "display": "swatch",
                    "swatch_note": "Ghi chú màu"
                }
            ]
        }),
    )
    .await
    .assert_ok();

    let saved = V18Entry::find(entry.id).await.unwrap().unwrap().items.unwrap();
    assert_eq!(saved[0]["code"], json!("g_locked"));
    assert_eq!(saved[0]["locked"], json!(true));
    assert_eq!(
        saved[0]["display"],
        json!("buttons"),
        "disabled_when sub-field must keep stored value"
    );
    assert!(saved[0].as_object().unwrap().get("swatch_note").is_none());
    assert_eq!(saved[0]["values"][0]["locked"], json!(true));

    assert_eq!(
        saved[1]["locked"],
        json!(false),
        "unlocked existing item cannot be spoofed to locked=true"
    );
    assert_eq!(saved[1]["values"][0]["locked"], json!(true));

    assert_eq!(saved[2]["locked"], json!(false), "new item must have locked=false");
    assert!(saved[2].as_object().unwrap().get("code").is_none());
    assert_eq!(saved[2]["swatch_note"], json!("Ghi chú màu"));
    assert!(
        saved[2].as_object().unwrap().get("values").is_none(),
        "hidden nested repeater stripped"
    );
}

#[laravel::test(app = app)]
async fn reorder_table_and_relations_cover_success_hooks_404_403_and_422(app: Application) {
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let staff = user("staff").await;
    let other_staff = user("staff").await;

    // Non-reorderable table -> 404.
    post_json(
        &app,
        &admin,
        "/v18/_records/v18-badges/_reorder",
        &json!({ "keys": ["1"] }),
    )
    .await
    .assert_status(404);

    // Seed groups: g1, g2 (both unlocked, owned by staff), g3 (locked, owned by staff),
    // g_other (owned by other_staff), g_trashed (soft-deleted).
    let g1 = seed_group("Một", 1, false, Some(&staff)).await;
    let g2 = seed_group("Hai", 2, false, Some(&staff)).await;
    let g3 = seed_group("Ba (khoá)", 3, true, Some(&staff)).await;
    let g_other = seed_group("Khác", 4, false, Some(&other_staff)).await;
    let g_trashed = create!(V18Group {
        name: "Trong thùng rác".to_owned(),
        position: 5,
        locked: false,
        owner_id: Some(staff.id),
        deleted_at: Timestamp::now(),
    })
    .await
    .unwrap();

    // Schema emits `reorderable: true` on v18-groups and omits it on v18-badges.
    let list_schema = get(&app, &admin, "/v18/_schema?page=v18-groups").await;
    list_schema.assert_ok();
    assert_schema("Page", &list_schema.json());
    assert_eq!(list_schema.json()["table"]["reorderable"], json!(true));
    let badge_schema = get(&app, &admin, "/v18/_schema?page=v18-badges").await;
    badge_schema.assert_ok();
    assert!(badge_schema.json()["table"].get("reorderable").is_none());

    // 403 before 422: viewer cannot update records (even with mismatched keys).
    post_json(
        &app,
        &viewer,
        "/v18/_records/v18-groups/_reorder",
        &json!({ "keys": [g1.id.to_string()] }),
    )
    .await
    .assert_status(403);

    // Staff cannot update `g3` (locked) which is in staff's scope -> 403.
    post_json(
        &app,
        &staff,
        "/v18/_records/v18-groups/_reorder",
        &json!({ "keys": [g1.id.to_string(), g2.id.to_string(), g3.id.to_string()] }),
    )
    .await
    .assert_status(403);

    // Missing key -> 422.
    post_json(
        &app,
        &admin,
        "/v18/_records/v18-groups/_reorder",
        &json!({ "keys": [g1.id.to_string(), g2.id.to_string(), g3.id.to_string()] }),
    )
    .await
    .assert_status(422);

    // Extra / unknown key -> 422.
    post_json(
        &app,
        &admin,
        "/v18/_records/v18-groups/_reorder",
        &json!({ "keys": [g1.id.to_string(), g2.id.to_string(), g3.id.to_string(), g_other.id.to_string(), "999999"] }),
    )
    .await
    .assert_status(422);

    // Duplicate key -> 422.
    post_json(
        &app,
        &admin,
        "/v18/_records/v18-groups/_reorder",
        &json!({ "keys": [g1.id.to_string(), g1.id.to_string(), g2.id.to_string(), g3.id.to_string()] }),
    )
    .await
    .assert_status(422);

    // Trashed key included -> 422.
    post_json(
        &app,
        &admin,
        "/v18/_records/v18-groups/_reorder",
        &json!({ "keys": [g1.id.to_string(), g2.id.to_string(), g3.id.to_string(), g_other.id.to_string(), g_trashed.id.to_string()] }),
    )
    .await
    .assert_status(422);

    // Wrong JSON shape -> 422 on `keys`.
    let bad_shape = post_json(&app, &admin, "/v18/_records/v18-groups/_reorder", &json!({})).await;
    bad_shape.assert_status(422);
    assert!(bad_shape.json()["errors"].get("keys").is_some());

    // `before_reorder` rejects placing locked `g3` first -> 422, DB unchanged.
    let hook_reject = post_json(
        &app,
        &admin,
        "/v18/_records/v18-groups/_reorder",
        &json!({ "keys": [g3.id.to_string(), g2.id.to_string(), g1.id.to_string(), g_other.id.to_string()] }),
    )
    .await;
    hook_reject.assert_status(422);
    assert_eq!(
        hook_reject.json()["errors"]["keys"][0],
        json!("Nhóm bị khoá không thể đứng đầu.")
    );
    assert_eq!(V18Group::find(g1.id).await.unwrap().unwrap().position, 1);
    assert_eq!(V18Group::find(g3.id).await.unwrap().unwrap().position, 3);

    // Valid table reorder (omits trashed `g_trashed`) -> 204; `_rows` without `?sort` returns new order.
    post_json(
        &app,
        &admin,
        "/v18/_records/v18-groups/_reorder",
        &json!({ "keys": [g_other.id.to_string(), g2.id.to_string(), g1.id.to_string(), g3.id.to_string()] }),
    )
    .await
    .assert_status(204);

    let rows = get(&app, &admin, "/v18/_rows/v18-groups").await;
    rows.assert_ok();
    let got_keys: Vec<String> = rows.json()["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["_key"].as_str().unwrap().to_owned())
        .collect();
    assert_eq!(
        got_keys,
        vec![
            g_other.id.to_string(),
            g2.id.to_string(),
            g1.id.to_string(),
            g3.id.to_string(),
        ]
    );

    // Out-of-scope key in table reorder: other_staff only sees `g_other` (unlocked).
    // Sending `g1` (belongs to staff) -> 422; sending `[g_other]` -> 204.
    post_json(
        &app,
        &other_staff,
        "/v18/_records/v18-groups/_reorder",
        &json!({ "keys": [g_other.id.to_string(), g1.id.to_string()] }),
    )
    .await
    .assert_status(422);
    post_json(
        &app,
        &other_staff,
        "/v18/_records/v18-groups/_reorder",
        &json!({ "keys": [g_other.id.to_string()] }),
    )
    .await
    .assert_status(204);

    // --- Relation reorder ---
    // `belongs_to_many` relation -> 404 (and schema omits `reorderable`).
    post_json(
        &app,
        &admin,
        &format!("/v18/_relations/v18-groups/{}/badges/_reorder", g1.id),
        &json!({ "keys": ["1"] }),
    )
    .await
    .assert_status(404);

    let edit_schema = get(&app, &admin, &format!("/v18/_schema?page=v18-groups/{}/edit", g1.id)).await;
    edit_schema.assert_ok();
    assert_schema("Page", &edit_schema.json());
    let rels = edit_schema.json()["relations"].as_array().unwrap().clone();
    assert_eq!(rels[0]["table"]["reorderable"], json!(true));
    assert!(rels[1]["table"].get("reorderable").is_none());

    let e1 = seed_entry(&g1, "E1", 1, false, Some(&staff)).await;
    let e2 = seed_entry(&g1, "E2", 2, false, Some(&staff)).await;
    let e3_locked = seed_entry(&g1, "E3 (khoá)", 3, true, Some(&staff)).await;
    let e_other_parent = seed_entry(&g2, "Thuộc nhóm khác", 1, false, Some(&staff)).await;

    // 403 before 422 when user cannot update parent (`viewer` on g1, or `staff` on locked `g3`), even with `{}`.
    post_json(
        &app,
        &viewer,
        &format!("/v18/_relations/v18-groups/{}/entries/_reorder", g1.id),
        &json!({}),
    )
    .await
    .assert_status(403);
    post_json(
        &app,
        &staff,
        &format!("/v18/_relations/v18-groups/{}/entries/_reorder", g3.id),
        &json!({}),
    )
    .await
    .assert_status(403);

    // Child belonging to another parent -> 422.
    post_json(
        &app,
        &admin,
        &format!("/v18/_relations/v18-groups/{}/entries/_reorder", g1.id),
        &json!({ "keys": [e1.id.to_string(), e2.id.to_string(), e3_locked.id.to_string(), e_other_parent.id.to_string()] }),
    )
    .await
    .assert_status(422);

    // Relation `before_reorder` blocks locked `e3_locked` before unlocked `e1` -> 422, no write.
    let rel_hook = post_json(
        &app,
        &admin,
        &format!("/v18/_relations/v18-groups/{}/entries/_reorder", g1.id),
        &json!({ "keys": [e3_locked.id.to_string(), e1.id.to_string(), e2.id.to_string()] }),
    )
    .await;
    rel_hook.assert_status(422);
    assert_eq!(
        rel_hook.json()["errors"]["keys"][0],
        json!("Mục khoá phải đứng sau mục thường.")
    );
    assert_eq!(V18Entry::find(e1.id).await.unwrap().unwrap().position, 1);

    // Valid relation reorder -> 204, reflected in `_relations/.../_rows`.
    post_json(
        &app,
        &admin,
        &format!("/v18/_relations/v18-groups/{}/entries/_reorder", g1.id),
        &json!({ "keys": [e2.id.to_string(), e1.id.to_string(), e3_locked.id.to_string()] }),
    )
    .await
    .assert_status(204);

    let rel_rows = get(
        &app,
        &admin,
        &format!("/v18/_relations/v18-groups/{}/entries/_rows", g1.id),
    )
    .await;
    rel_rows.assert_ok();
    let rel_keys: Vec<String> = rel_rows.json()["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["_key"].as_str().unwrap().to_owned())
        .collect();
    assert_eq!(
        rel_keys,
        vec![e2.id.to_string(), e1.id.to_string(), e3_locked.id.to_string()]
    );
}

#[laravel::test(app = app)]
async fn fill_form_filters_record_actions_strips_bulk_and_header_and_redirect_works(app: Application) {
    let admin = user("admin").await;
    let group = seed_group("Nhóm Fill", 1, false, None).await;
    let entry = seed_entry(&group, "Bánh Dâu", 1, false, None).await;

    // Single-record action keeps declared form fields (`reason`) and strips unknown keys (`unknown_secret`, `id`).
    let rec = post_json(
        &app,
        &admin,
        "/v18/_action/v18-entries/fill-sample",
        &json!({ "key": entry.id.to_string() }),
    )
    .await;
    rec.assert_ok();
    let body = rec.json();
    assert_schema("ActionResult", &body);
    assert_eq!(body["fill_form"], json!({ "reason": "Mẫu cho Bánh Dâu" }));

    // Bulk action strips `fill_form` completely.
    let bulk = post_json(
        &app,
        &admin,
        "/v18/_action/v18-entries/bulk-fill",
        &json!({ "ids": [entry.id.to_string()] }),
    )
    .await;
    bulk.assert_ok();
    assert!(bulk.json().get("fill_form").is_none());

    // List header action strips `fill_form` completely.
    let header = post_json(&app, &admin, "/v18/_action/v18-entries/header-fill", &json!({})).await;
    header.assert_ok();
    assert!(header.json().get("fill_form").is_none());

    // Redirect works on `ActionOutcome::redirect`.
    let redir = post_json(
        &app,
        &admin,
        "/v18/_action/v18-entries/go-groups",
        &json!({ "key": entry.id.to_string() }),
    )
    .await;
    redir.assert_ok();
    assert_eq!(redir.json()["redirect"], json!("v18-groups"));
}

#[test]
fn boot_checks_reject_every_invalid_visible_when_repeater_and_reorder_config() {
    macro_rules! boot_resource {
        ($name:ident, $table:expr, $form:expr) => {
            struct $name;
            impl Resource for $name {
                type Model = V18Entry;
                type User = User;
                type CreateInput = CreateEntryInput;
                type UpdateInput = UpdateEntryInput;
                const SLUG: &'static str = "bad";
                const ICON: Icon = Icon::Cube;
                fn label() -> &'static str {
                    "mục"
                }
                fn plural_label() -> &'static str {
                    "Mục"
                }
                fn table(t: Table<V18Entry>) -> Table<V18Entry> {
                    $table(t)
                }
                fn form(f: Form<V18Entry>) -> Form<V18Entry> {
                    $form(f)
                }
                fn query(_: &User) -> Builder<V18Entry> {
                    V18Entry::query()
                }
                fn can_view_any(_: &User) -> bool {
                    true
                }
                fn can_view(_: &User, _: &V18Entry) -> bool {
                    true
                }
                fn can_create(_: &User) -> bool {
                    true
                }
                fn can_update(_: &User, _: &V18Entry) -> bool {
                    true
                }
                fn can_delete(_: &User, _: &V18Entry) -> bool {
                    true
                }
                async fn create(_: CreateEntryInput) -> laravel::Result<V18Entry> {
                    Err(laravel::abort_with(501, "unused"))
                }
                async fn update(_: V18Entry, _: UpdateEntryInput) -> laravel::Result<V18Entry> {
                    Err(laravel::abort_with(501, "unused"))
                }
                async fn delete(_: V18Entry) -> laravel::Result<()> {
                    Err(laravel::abort_with(501, "unused"))
                }
            }
        };
    }

    fn check<R: Resource<User = User>>() -> Result<(), String> {
        Panel::<User>::make("bad")
            .access(can_use_panel)
            .resource::<R>()
            .check()
            .map_err(|e| e.to_string())
    }

    // 1. visible_when self-reference
    boot_resource!(VisSelf, |t| t, |f: Form<V18Entry>| f
        .field(TextInput::make(V18Entry::name).visible_when(When::filled(V18Entry::name))));
    assert!(check::<VisSelf>().unwrap_err().contains("cannot target itself"));

    // 2. visible_when missing target
    boot_resource!(VisMissing, |t| t, |f: Form<V18Entry>| f
        .field(TextInput::make(V18Entry::name).visible_when(When::eq(V18Entry::kind, "a"))));
    assert!(check::<VisMissing>().unwrap_err().contains("not a field in this form"));

    // 3. visible_when 2-cycle (A -> B -> A)
    boot_resource!(VisCycle2, |t| t, |f: Form<V18Entry>| f
        .field(TextInput::make(V18Entry::name).visible_when(When::filled(V18Entry::reason)))
        .field(
            TextInput::make(V18Entry::reason).visible_when(When::filled(V18Entry::name))
        ));
    assert!(check::<VisCycle2>().unwrap_err().contains("cycle"));

    // 4. visible_when 3-cycle (A -> B -> C -> A)
    boot_resource!(VisCycle3, |t| t, |f: Form<V18Entry>| f
        .field(TextInput::make(V18Entry::name).visible_when(When::filled(V18Entry::reason)))
        .field(TextInput::make(V18Entry::reason).visible_when(When::filled(V18Entry::extra_note)))
        .field(
            TextInput::make(V18Entry::extra_note).visible_when(When::filled(V18Entry::name))
        ));
    assert!(check::<VisCycle3>().unwrap_err().contains("cycle"));

    // 5. visible_when bad static option
    boot_resource!(VisBadOpt, |t| t, |f: Form<V18Entry>| f
        .field(Select::make(V18Entry::kind).options([("a", "A")]))
        .field(TextInput::make(V18Entry::name).visible_when(When::eq(V18Entry::kind, "b"))));
    assert!(
        check::<VisBadOpt>()
            .unwrap_err()
            .contains("not among its static options")
    );

    // 6. visible_when type mismatch (string on toggle in action dialog), non-finite, empty/over-50 in, eq on multi-value
    boot_resource!(
        VisTypeMismatch,
        |t: Table<V18Entry>| t.action(
            Action::make("act", "Act")
                .field(Toggle::make_untyped("flag"))
                .field(TextInput::make_untyped("a").visible_when(When::eq_untyped("flag", "yes")))
                .can_run(|_: &User, _: &V18Entry| true)
                .handle(|_, _| async { Ok(ActionOutcome::success("ok")) })
        ),
        |f| f
    );
    assert!(check::<VisTypeMismatch>().unwrap_err().contains("boolean"));

    boot_resource!(VisNonFinite, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items)
            .field(NumberInput::make_untyped("n"))
            .field(TextInput::make_untyped("a").visible_when(When::eq_untyped("n", f64::NAN)))
    ));
    assert!(check::<VisNonFinite>().unwrap_err().contains("finite"));

    boot_resource!(VisEmptyIn, |t| t, |f: Form<V18Entry>| f
        .field(TextInput::make(V18Entry::kind))
        .field(
            TextInput::make(V18Entry::name).visible_when(When::is_in(V18Entry::kind, Vec::<&str>::new()))
        ));
    assert!(check::<VisEmptyIn>().unwrap_err().contains("1 to 50 values"));

    boot_resource!(VisOver50In, |t| t, |f: Form<V18Entry>| {
        let many: Vec<String> = (0..51).map(|i| format!("v{i}")).collect();
        f.field(TextInput::make(V18Entry::kind))
            .field(TextInput::make(V18Entry::name).visible_when(When::is_in(V18Entry::kind, many)))
    });
    assert!(check::<VisOver50In>().unwrap_err().contains("1 to 50 values"));

    boot_resource!(VisEqMultiValue, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items)
            .field(TagsInput::make_untyped("tags"))
            .field(TextInput::make_untyped("a").visible_when(When::eq_untyped("tags", "x")))
    ));
    assert!(check::<VisEqMultiValue>().unwrap_err().contains("single-value"));

    // 7. Repeater in action dialog -> rejected
    boot_resource!(
        RepInDialog,
        |t: Table<V18Entry>| t.action(
            Action::make("act", "Act")
                .field(tinoleaf::FormField::from(
                    Repeater::make_untyped("items").field(TextInput::make_untyped("x"))
                ))
                .can_run(|_: &User, _: &V18Entry| true)
                .handle(|_, _| async { Ok(ActionOutcome::success("ok")) })
        ),
        |f| f
    );
    assert!(check::<RepInDialog>().unwrap_err().contains("Repeater"));

    // 8. Repeater depth 3 -> rejected
    boot_resource!(RepDepth3, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items).field(
            Repeater::make_untyped("l2").field(Repeater::make_untyped("l3").field(TextInput::make_untyped("leaf")))
        )
    ));
    assert!(check::<RepDepth3>().unwrap_err().contains("at most 2"));

    // 9. Repeater 0 sub-fields -> rejected
    boot_resource!(RepEmpty, |t| t, |f: Form<V18Entry>| f
        .field(Repeater::make(V18Entry::items)));
    assert!(check::<RepEmpty>().unwrap_err().contains("between 1 and 30"));

    // 10. Repeater 31 sub-fields -> rejected
    boot_resource!(RepTooManyFields, |t| t, |f: Form<V18Entry>| {
        let mut r = Repeater::make(V18Entry::items);
        let names: [&'static str; 31] = [
            "f01", "f02", "f03", "f04", "f05", "f06", "f07", "f08", "f09", "f10", "f11", "f12", "f13", "f14", "f15",
            "f16", "f17", "f18", "f19", "f20", "f21", "f22", "f23", "f24", "f25", "f26", "f27", "f28", "f29", "f30",
            "f31",
        ];
        for n in names {
            r = r.field(TextInput::make_untyped(n));
        }
        f.field(r)
    });
    assert!(check::<RepTooManyFields>().unwrap_err().contains("between 1 and 30"));

    // 11. Repeater bad columns / min / max / min > max
    boot_resource!(RepCols5, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items)
            .columns(5)
            .field(TextInput::make_untyped("a"))
    ));
    assert!(check::<RepCols5>().unwrap_err().contains("columns(5)"));

    boot_resource!(RepMinGtMax, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items)
            .min_items(5)
            .max_items(2)
            .field(TextInput::make_untyped("a"))
    ));
    assert!(
        check::<RepMinGtMax>()
            .unwrap_err()
            .contains("min_items(5) cannot exceed max_items(2)")
    );

    boot_resource!(RepMax201, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items)
            .max_items(201)
            .field(TextInput::make_untyped("a"))
    ));
    assert!(check::<RepMax201>().unwrap_err().contains("between 1 and 200"));

    // 12. Repeater item_key == lock_field, and sub-field colliding with item_key / lock_field
    boot_resource!(RepKeyEqLock, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items)
            .item_key("code")
            .lock_field("code")
            .field(TextInput::make_untyped("a"))
    ));
    assert!(
        check::<RepKeyEqLock>()
            .unwrap_err()
            .contains("cannot share the same name")
    );

    boot_resource!(RepSubKeyCollision, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items)
            .item_key("code")
            .field(TextInput::make_untyped("code"))
    ));
    assert!(check::<RepSubKeyCollision>().unwrap_err().contains("collides with"));

    boot_resource!(RepLockWithoutKey, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items)
            .lock_field("locked")
            .field(TextInput::make_untyped("a"))
    ));
    assert!(
        check::<RepLockWithoutKey>()
            .unwrap_err()
            .contains("lock_field `locked` needs item_key")
    );

    // 13. Repeater invalid item_label (missing, or pointing to repeater)
    boot_resource!(RepBadLabel, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items)
            .item_label("missing")
            .field(TextInput::make_untyped("a"))
    ));
    assert!(check::<RepBadLabel>().unwrap_err().contains("item_label"));

    boot_resource!(RepLabelIsRepeater, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items)
            .item_label("sub")
            .field(Repeater::make_untyped("sub").field(TextInput::make_untyped("x")))
    ));
    assert!(
        check::<RepLabelIsRepeater>()
            .unwrap_err()
            .contains("cannot point to a nested `Repeater`")
    );

    // 14. Repeater forbidden sub-fields (`json`, relationship `select`)
    boot_resource!(RepJsonSub, |t| t, |f: Form<V18Entry>| f
        .field(Repeater::make(V18Entry::items).field(JsonInput::make_untyped("meta"))));
    assert!(check::<RepJsonSub>().unwrap_err().contains("JsonInput"));

    boot_resource!(RepRelSelectSub, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items).field(Select::make_untyped("group_id").relationship(V18Group::name))
    ));
    assert!(check::<RepRelSelectSub>().unwrap_err().contains("relationship"));

    // 15. Repeater sub-field column_span > repeater columns
    boot_resource!(RepSpanExceeds, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items)
            .columns(2)
            .field(TextInput::make_untyped("a").column_span(3))
    ));
    assert!(
        check::<RepSpanExceeds>()
            .unwrap_err()
            .contains("exceeds repeater columns")
    );

    // 16. Sub-field condition targeting lock_field with wrong type (string instead of bool)
    boot_resource!(RepLockWrongType, |t| t, |f: Form<V18Entry>| f.field(
        Repeater::make(V18Entry::items)
            .item_key("code")
            .lock_field("locked")
            .field(TextInput::make_untyped("a").disabled_when(When::eq_untyped("locked", "yes")))
    ));
    assert!(check::<RepLockWrongType>().unwrap_err().contains("boolean"));

    // 17. `before_reorder` without `reorderable` -> rejected
    boot_resource!(
        BeforeWithoutReorder,
        |t: Table<V18Entry>| t.before_reorder(|_ctx: ActionContext<User>, _: Vec<V18Entry>| async { Ok(()) }),
        |f| f
    );
    assert!(
        check::<BeforeWithoutReorder>()
            .unwrap_err()
            .contains("requires `.reorderable(..)`")
    );

    // 18. `before_reorder` with wrong User type -> rejected
    struct WrongUser;
    boot_resource!(
        BeforeWrongUser,
        |t: Table<V18Entry>| t
            .reorderable(V18Entry::position)
            .before_reorder(|_ctx: ActionContext<WrongUser>, _: Vec<V18Entry>| async { Ok(()) }),
        |f| f
    );
    assert!(
        check::<BeforeWrongUser>()
            .unwrap_err()
            .contains("does not match resource user")
    );
}

/// The children of a record in the trash are read, not written, until the record is restored.
#[laravel::test(app = app)]
async fn the_children_of_a_record_in_the_trash_are_not_written(app: Application) {
    const IN_TRASH: &str = "Bản ghi chứa danh sách này đang nằm trong thùng rác. Hãy khôi phục bản ghi đó trước.";
    let admin = user("admin").await;
    let viewer = user("viewer").await;
    let group = seed_group("Nhóm", 1, false, None).await;
    let entry = seed_entry(&group, "Mục", 1, false, None).await;
    let badge = create!(V18Badge {
        name: "Mới".to_owned()
    })
    .await
    .unwrap();
    let base = format!("/v18/_relations/v18-groups/{}", group.id);
    let child = format!("{base}/entries/_records/{}", entry.id);
    let edit_page = format!("/v18/_schema?page=v18-groups/{}/edit", group.id);
    let writes = [
        ("POST", format!("{base}/entries/_records"), json!({ "name": "Thêm" })),
        ("PATCH", child.clone(), json!({ "name": "Sửa" })),
        ("DELETE", child.clone(), json!({})),
        (
            "POST",
            format!("{base}/entries/_reorder"),
            json!({ "keys": [entry.id.to_string()] }),
        ),
        (
            "POST",
            format!("{base}/badges/_attach"),
            json!({ "id": badge.id.to_string() }),
        ),
        (
            "POST",
            format!("{base}/badges/_detach"),
            json!({ "ids": [badge.id.to_string()] }),
        ),
        ("GET", format!("{base}/badges/_attach-options"), json!({})),
    ];
    let send = async |who: &User, method: &str, url: &str, body: &Value| {
        let request = match method {
            "POST" => app.post(url),
            "PATCH" => app.patch(url),
            "DELETE" => app.delete(url),
            _ => app.get(url),
        };
        let request = request.header("accept", "application/json").acting_as(who);
        if method == "GET" {
            request.await
        } else {
            request.json(body.clone()).await
        }
    };

    let offered = get(&app, &admin, &edit_page).await.assert_ok().json()["relations"].clone();
    assert_eq!(offered[0]["can"]["create"], true);
    assert_eq!(offered[1]["can"]["attach"], true);

    let mut gone = group.clone();
    update!(gone {
        deleted_at: Timestamp::now()
    })
    .await
    .unwrap();
    for (method, url, body) in &writes {
        // Who may not change the parent learns nothing about the trash.
        send(&viewer, method, url, body).await.assert_status(403);
        let refused = send(&admin, method, url, body).await;
        refused.assert_status(409);
        assert_schema("Error", &refused.json());
        assert_eq!(refused.json()["message"], IN_TRASH, "{method} {url}");
    }
    let kept = V18Entry::query().get().await.unwrap();
    assert_eq!(kept.iter().map(|e| e.name.as_str()).collect::<Vec<_>>(), ["Mục"]);
    let page = get(&app, &admin, &edit_page).await.assert_ok().json();
    assert_schema("Page", &page);
    for relation in page["relations"].as_array().unwrap() {
        for write in ["create", "attach", "detach"] {
            assert_eq!(relation["can"][write], false, "{} {write}", relation["name"]);
        }
    }
    get(&app, &admin, &format!("{base}/entries/_rows")).await.assert_ok();

    update!(gone { deleted_at: None }).await.unwrap();
    send(&admin, "PATCH", &child, &json!({ "name": "Sửa" }))
        .await
        .assert_ok();
}
