//! Soft deletes over HTTP (`schema/v1/http-contract.md` §4): what each path reads, delete into the trash,
//! and the `restore`, `bulk_restore`, `force_delete`, `bulk_force_delete` actions with their checks.
//! Roles: `admin` does everything; `staff` sees only its own cakes and may restore but not force delete;
//! `viewer` only lists.

mod common;

use common::{NameInput, User, assert_schema, can_use_panel, user};
use laravel::db::Builder;
use laravel::model::{Column, create, model, update};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

#[model]
pub struct Cake {
    pub id: u64,
    pub name: String,
    pub owner_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct Slice {
    pub id: u64,
    pub cake_id: u64,
    pub label: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

fn may_write(user: &User) -> bool {
    matches!(user.role.as_str(), "admin" | "staff")
}

fn rename() -> Action<Cake, User> {
    Action::make("rename", "Đổi tên")
        .can_run(|user: &User, _cake: &Cake| may_write(user))
        .handle(|_ctx, cake: Cake| async move { Ok(ActionOutcome::success(format!("Đã đổi {}", cake.name))) })
}

struct CakeResource;

impl Resource for CakeResource {
    type Model = Cake;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "cakes";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "bánh"
    }
    fn plural_label() -> &'static str {
        "Bánh"
    }
    fn soft_delete_column() -> Option<Column<Cake, Option<Timestamp>>> {
        Some(Cake::deleted_at)
    }
    fn table(table: Table<Cake>) -> Table<Cake> {
        table
            .column(TextColumn::make(Cake::name).label("Bánh"))
            .action(EditAction)
            .action(DeleteAction)
            .action(RestoreAction)
            .action(ForceDeleteAction)
            .action(rename())
            .bulk_action(BulkDeleteAction)
            .bulk_action(BulkRestoreAction)
            .bulk_action(BulkForceDeleteAction)
    }
    fn form(form: Form<Cake>) -> Form<Cake> {
        form.field(TextInput::make(Cake::name).label("Tên").required())
    }
    fn infolist(infolist: Infolist<Cake>) -> Infolist<Cake> {
        infolist.entry(TextEntry::make(Cake::name).label("Tên"))
    }
    fn header_actions() -> Vec<ResourceAction<Cake, User>> {
        vec![rename().into()]
    }
    fn query(user: &User) -> Builder<Cake> {
        match user.role.as_str() {
            "staff" => Cake::query().filter(Cake::owner_id.eq(user.id)),
            _ => Cake::query(),
        }
    }
    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }
    fn can_view(_user: &User, _record: &Cake) -> bool {
        true
    }
    fn can_create(user: &User) -> bool {
        may_write(user)
    }
    fn can_update(user: &User, _record: &Cake) -> bool {
        may_write(user)
    }
    fn can_delete(user: &User, _record: &Cake) -> bool {
        may_write(user)
    }
    fn can_restore(user: &User, _record: &Cake) -> bool {
        may_write(user)
    }
    fn can_force_delete(user: &User, _record: &Cake) -> bool {
        user.role == "admin"
    }
    async fn create(input: NameInput) -> laravel::Result<Cake> {
        create!(Cake { name: input.name }).await
    }
    async fn update(record: Cake, _input: NameInput) -> laravel::Result<Cake> {
        Ok(record)
    }
    async fn delete(record: Cake) -> laravel::Result<()> {
        record.delete().await
    }
}

/// Slices point at a cake: their form's choices and titles go through `CakeResource`.
struct SliceResource;

impl Resource for SliceResource {
    type Model = Slice;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "slices";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "miếng"
    }
    fn plural_label() -> &'static str {
        "Miếng"
    }
    fn table(table: Table<Slice>) -> Table<Slice> {
        table
            .column(TextColumn::make(Slice::label).label("Miếng"))
            .column(TextColumn::make(Slice::cake_id).relationship(Cake::name).label("Bánh"))
    }
    fn form(form: Form<Slice>) -> Form<Slice> {
        form.field(Select::make(Slice::cake_id).relationship(Cake::name).label("Bánh"))
    }
    fn query(_user: &User) -> Builder<Slice> {
        Slice::query()
    }
    fn can_view_any(user: &User) -> bool {
        can_use_panel(user)
    }
    fn can_view(_user: &User, _record: &Slice) -> bool {
        true
    }
    fn can_create(user: &User) -> bool {
        may_write(user)
    }
    fn can_update(user: &User, _record: &Slice) -> bool {
        may_write(user)
    }
    fn can_delete(user: &User, _record: &Slice) -> bool {
        may_write(user)
    }
    async fn create(_input: NameInput) -> laravel::Result<Slice> {
        Err(laravel::abort_with(500, "not used"))
    }
    async fn update(record: Slice, _input: NameInput) -> laravel::Result<Slice> {
        Ok(record)
    }
    async fn delete(record: Slice) -> laravel::Result<()> {
        record.delete().await
    }
}

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .path("/admin")
            .brand("Tiệm bánh")
            .access(can_use_panel)
            .resource::<CakeResource>()
            .resource::<SliceResource>()
    });
    common::configure_with(provider).create()
}

async fn cake(name: &str, owner: Option<&User>, trashed: bool) -> Cake {
    let mut cake = create!(Cake {
        name: name,
        owner_id: owner.map(|owner| owner.id),
    })
    .await
    .expect("cake");
    if trashed {
        update!(cake {
            deleted_at: Timestamp::now()
        })
        .await
        .expect("trash the cake");
    }
    cake
}

async fn get(app: &Application, user: &User, url: &str) -> laravel::testing::TestResponse {
    app.get(url).header("accept", "application/json").acting_as(user).await
}

async fn action(app: &Application, user: &User, name: &str, body: Value) -> laravel::testing::TestResponse {
    app.post(format!("/admin/_action/cakes/{name}"))
        .acting_as(user)
        .json(body)
        .await
}

fn names(rows: &Value) -> Vec<String> {
    let mut names: Vec<String> = rows["data"]
        .as_array()
        .expect("rows")
        .iter()
        .map(|row| row["name"].as_str().expect("name").to_owned())
        .collect();
    names.sort();
    names
}

async fn is_trashed(id: u64) -> Option<bool> {
    Cake::find(id)
        .await
        .expect("read")
        .map(|cake| cake.deleted_at.is_some())
}

#[laravel::test(app = app)]
async fn the_list_hides_the_trash_unless_asked(app: Application) {
    let admin = user("admin").await;
    cake("Bông lan", None, false).await;
    cake("Su kem", None, true).await;

    let default = get(&app, &admin, "/admin/_rows/cakes").await.assert_ok().json();
    assert_schema("Rows", &default);
    assert_eq!(names(&default), ["Bông lan"]);
    let without = get(&app, &admin, "/admin/_rows/cakes?trashed=without")
        .await
        .assert_ok()
        .json();
    assert_eq!(names(&without), ["Bông lan"]);
    let with = get(&app, &admin, "/admin/_rows/cakes?trashed=with")
        .await
        .assert_ok()
        .json();
    assert_eq!(names(&with), ["Bông lan", "Su kem"]);
    let only = get(&app, &admin, "/admin/_rows/cakes?trashed=only")
        .await
        .assert_ok()
        .json();
    assert_schema("Rows", &only);
    assert_eq!(names(&only), ["Su kem"]);
    let row = &only["data"][0]["_can"];
    assert_eq!(row["trashed"], true);
    assert_eq!(row["restore"], true);
    assert_eq!(row["force_delete"], true);
    assert_eq!(row["delete"], false);
    assert_eq!(row["actions"]["rename"], false);
    let live = &default["data"][0]["_can"];
    assert!(live.get("trashed").is_none() && live.get("restore").is_none());
    assert_eq!(live["actions"]["rename"], true);

    get(&app, &admin, "/admin/_rows/cakes?trashed=all")
        .await
        .assert_status(422);
    get(&app, &admin, "/admin/_rows/slices?trashed=only")
        .await
        .assert_status(422);
    get(&app, &admin, "/admin/_rows/slices?trashed=without")
        .await
        .assert_ok();
}

#[laravel::test(app = app)]
async fn staff_sees_restore_but_not_force_delete(app: Application) {
    let staff = user("staff").await;
    cake("Của mình", Some(&staff), true).await;
    let rows = get(&app, &staff, "/admin/_rows/cakes?trashed=only")
        .await
        .assert_ok()
        .json();
    let row = &rows["data"][0]["_can"];
    assert_eq!(row["restore"], true);
    assert!(row.get("force_delete").is_none());
}

#[laravel::test(app = app)]
async fn delete_moves_into_the_trash_once(app: Application) {
    let admin = user("admin").await;
    let a = cake("A", None, false).await;
    let b = cake("B", None, false).await;
    let gone = cake("C", None, true).await;

    app.delete(format!("/admin/_records/cakes/{}", a.id))
        .acting_as(&admin)
        .await
        .assert_status(204);
    assert_eq!(is_trashed(a.id).await, Some(true));
    // Already in the trash: not deleted again.
    app.delete(format!("/admin/_records/cakes/{}", a.id))
        .acting_as(&admin)
        .await
        .assert_status(404);

    let response = action(&app, &admin, "bulk_delete", json!({ "ids": [b.id.to_string()] })).await;
    response.assert_ok().assert_json_path(
        "notification",
        json!({ "status": "success", "title": "Đã chuyển 1 bản ghi vào thùng rác" }),
    );
    assert_eq!(is_trashed(b.id).await, Some(true));
    action(&app, &admin, "bulk_delete", json!({ "ids": [gone.id.to_string()] }))
        .await
        .assert_status(404);
}

#[laravel::test(app = app)]
async fn a_record_in_the_trash_opens_flagged(app: Application) {
    let admin = user("admin").await;
    let gone = cake("Su kem", None, true).await;

    let record = get(&app, &admin, &format!("/admin/_records/cakes/{}", gone.id))
        .await
        .assert_ok()
        .json();
    assert_schema("Record", &record);
    assert_eq!(record["can"]["trashed"], true);
    assert_eq!(record["can"]["restore"], true);
    assert_eq!(record["can"]["delete"], false);

    let page = get(&app, &admin, &format!("/admin/_schema?page=cakes/{}/edit", gone.id))
        .await
        .assert_ok()
        .json();
    assert_schema("Page", &page);
    assert_eq!(page["page"]["trashed"], true);
}

#[laravel::test(app = app)]
async fn custom_actions_skip_the_trash(app: Application) {
    let admin = user("admin").await;
    let gone = cake("Su kem", None, true).await;
    action(&app, &admin, "rename", json!({ "key": gone.id.to_string() }))
        .await
        .assert_status(404);
}

#[laravel::test(app = app)]
async fn the_pages_of_a_record_in_the_trash_offer_no_action_that_runs(app: Application) {
    let admin = user("admin").await;
    let gone = cake("Su kem", None, true).await;
    let live = cake("Bông lan", None, false).await;
    for (record, count) in [(&gone, 0), (&live, 1)] {
        for page in ["", "/edit"] {
            let page = get(&app, &admin, &format!("/admin/_schema?page=cakes/{}{page}", record.id))
                .await
                .assert_ok()
                .json();
            assert_schema("Page", &page);
            let actions = page["actions"].as_array().map_or(0, Vec::len);
            assert_eq!(actions, count, "{} {}", record.name, page["page"]["kind"]);
        }
    }
}

#[laravel::test(app = app)]
async fn choices_and_titles_skip_the_trash(app: Application) {
    let admin = user("admin").await;
    let live = cake("Bông lan", None, false).await;
    let gone = cake("Su kem", None, true).await;
    create!(Slice {
        cake_id: gone.id,
        label: "Miếng 1"
    })
    .await
    .expect("slice");

    let options = get(&app, &admin, "/admin/_options/slices/cake_id")
        .await
        .assert_ok()
        .json();
    assert_eq!(
        options["data"],
        json!([{ "value": live.id.to_string(), "label": "Bông lan" }])
    );
    let rows = get(&app, &admin, "/admin/_rows/slices").await.assert_ok().json();
    assert_eq!(rows["data"][0]["cake_id"], Value::Null);
}

#[laravel::test(app = app)]
async fn restore_takes_only_records_in_the_trash_of_the_user(app: Application) {
    let staff = user("staff").await;
    let viewer = user("viewer").await;
    let own = cake("Của mình", Some(&staff), true).await;
    let others = cake("Của người khác", None, true).await;
    let live = cake("Đang bán", Some(&staff), false).await;

    action(&app, &staff, "restore", json!({ "key": others.id.to_string() }))
        .await
        .assert_status(404);
    action(&app, &staff, "restore", json!({ "key": live.id.to_string() }))
        .await
        .assert_status(404);
    action(&app, &staff, "restore", json!({ "key": "abc" }))
        .await
        .assert_status(404);
    action(&app, &viewer, "restore", json!({ "key": own.id.to_string() }))
        .await
        .assert_status(403);
    assert_eq!(is_trashed(own.id).await, Some(true));

    let response = action(&app, &staff, "restore", json!({ "key": own.id.to_string() })).await;
    response.assert_ok();
    assert_schema("ActionResult", &response.json());
    response.assert_json_path(
        "notification",
        json!({ "status": "success", "title": "Đã khôi phục 1 bản ghi" }),
    );
    assert_eq!(is_trashed(own.id).await, Some(false));
}

#[laravel::test(app = app)]
async fn bulk_restore_is_all_or_404(app: Application) {
    let staff = user("staff").await;
    let a = cake("A", Some(&staff), true).await;
    let b = cake("B", Some(&staff), true).await;
    let others = cake("C", None, true).await;

    action(
        &app,
        &staff,
        "bulk_restore",
        json!({ "ids": [a.id.to_string(), others.id.to_string()] }),
    )
    .await
    .assert_status(404);
    assert_eq!(is_trashed(a.id).await, Some(true));
    action(&app, &staff, "bulk_restore", json!({ "ids": [] }))
        .await
        .assert_status(422);

    action(
        &app,
        &staff,
        "bulk_restore",
        json!({ "ids": [a.id.to_string(), b.id.to_string(), a.id.to_string()] }),
    )
    .await
    .assert_ok()
    .assert_json_path(
        "notification",
        json!({ "status": "success", "title": "Đã khôi phục 2 bản ghi" }),
    );
    assert_eq!(is_trashed(b.id).await, Some(false));
}

#[laravel::test(app = app)]
async fn force_delete_needs_its_own_permission(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let own = cake("Của mình", Some(&staff), true).await;
    let live = cake("Đang bán", None, false).await;

    action(&app, &staff, "force_delete", json!({ "key": own.id.to_string() }))
        .await
        .assert_status(403);
    action(
        &app,
        &staff,
        "bulk_force_delete",
        json!({ "ids": [own.id.to_string()] }),
    )
    .await
    .assert_ok()
    .assert_json_path(
        "notification",
        json!({
            "status": "warning",
            "title": "Đã xóa vĩnh viễn 0 trong 1 bản ghi",
            "body": "1 bản ghi không có quyền xóa vĩnh viễn."
        }),
    );
    assert_eq!(is_trashed(own.id).await, Some(true));
    // Only a record in the trash is deleted for good.
    action(&app, &admin, "force_delete", json!({ "key": live.id.to_string() }))
        .await
        .assert_status(404);

    action(&app, &admin, "force_delete", json!({ "key": own.id.to_string() }))
        .await
        .assert_ok()
        .assert_json_path(
            "notification",
            json!({ "status": "success", "title": "Đã xóa vĩnh viễn 1 bản ghi" }),
        );
    assert_eq!(is_trashed(own.id).await, None);
}

#[laravel::test(app = app)]
async fn a_foreign_key_turns_force_delete_into_409_and_keeps_everything(app: Application) {
    let admin = user("admin").await;
    let free = cake("Không ai dùng", None, true).await;
    let used = cake("Đang có miếng", None, true).await;
    create!(Slice {
        cake_id: used.id,
        label: "Miếng 1"
    })
    .await
    .expect("slice");

    let response = action(
        &app,
        &admin,
        "bulk_force_delete",
        json!({ "ids": [free.id.to_string(), used.id.to_string()] }),
    )
    .await;
    response.assert_status(409);
    assert_eq!(
        response.json()["message"],
        "Không xóa vĩnh viễn được vì dữ liệu khác vẫn đang liên kết tới bản ghi này."
    );
    assert_eq!(is_trashed(free.id).await, Some(true));
    assert_eq!(is_trashed(used.id).await, Some(true));
}

/// A resource without soft deletes, or a table without the action, has no trash action.
#[laravel::test(app = app)]
async fn trash_actions_need_soft_deletes(app: Application) {
    let admin = user("admin").await;
    app.post("/admin/_action/slices/restore")
        .acting_as(&admin)
        .json(json!({ "key": "1" }))
        .await
        .assert_status(404);
}
