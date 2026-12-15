//! A `MultiSelect::belongs_to_many` field reads and saves its join table within the related resource's
//! `query(user)`: the edit form shows only the joined records the user may list, a save adds and removes
//! only those, and a joined record the user may not see stays joined after their save.

mod common;

use common::{Category, CategoryResource, User, assert_schema, category, user};
use laravel::db::Builder;
use laravel::model::{BelongsToMany, create, model};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

#[model]
pub struct Combo {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to_many]
    pub categories: BelongsToMany<Category>,
}

#[laravel::input(fills = Combo)]
#[validate(authenticated)]
pub struct NewCombo {
    #[validate(required)]
    pub name: String,
    #[fill(skip)]
    #[serde(default)]
    pub category_ids: Vec<String>,
}

#[laravel::input(fills = Combo)]
#[validate(authenticated)]
pub struct EditCombo {
    pub name: Sometimes<String>,
    #[fill(skip)]
    pub category_ids: Sometimes<Vec<String>>,
}

struct ComboResource;

impl Resource for ComboResource {
    type Model = Combo;
    type User = User;
    type CreateInput = NewCombo;
    type UpdateInput = EditCombo;
    const SLUG: &'static str = "combos";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "combo"
    }
    fn plural_label() -> &'static str {
        "Combo"
    }
    fn table(table: Table<Combo>) -> Table<Combo> {
        table.column(TextColumn::make(Combo::name).label("Tên"))
    }
    fn form(form: Form<Combo>) -> Form<Combo> {
        form.field(TextInput::make(Combo::name).label("Tên").required())
            .field(MultiSelect::belongs_to_many("category_ids", Combo::categories, Category::name).label("Danh mục"))
    }
    fn query(_user: &User) -> Builder<Combo> {
        Combo::query()
    }
    fn can_view_any(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_view(user: &User, _record: &Combo) -> bool {
        Self::can_view_any(user)
    }
    fn can_create(user: &User) -> bool {
        Self::can_view_any(user)
    }
    fn can_update(user: &User, _record: &Combo) -> bool {
        Self::can_view_any(user)
    }
    fn can_delete(_user: &User, _record: &Combo) -> bool {
        false
    }
    async fn create(input: NewCombo) -> laravel::Result<Combo> {
        create!(Combo { ..input }).await
    }
    async fn update(mut record: Combo, input: EditCombo) -> laravel::Result<Combo> {
        laravel::model::update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(_record: Combo) -> laravel::Result<()> {
        Ok(())
    }
}

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .access(common::can_use_panel)
            .resource::<ComboResource>()
            .resource::<CategoryResource>()
    });
    common::configure_with(provider).create()
}

async fn joined(combo: &Combo) -> Vec<String> {
    let mut keys: Vec<String> = combo
        .categories()
        .query()
        .get()
        .await
        .unwrap()
        .iter()
        .map(|category| category.id.to_string())
        .collect();
    keys.sort();
    keys
}

fn sorted(mut keys: Vec<String>) -> Vec<String> {
    keys.sort();
    keys
}

async fn send(
    app: &Application,
    user: &User,
    method: &str,
    path: String,
    body: Value,
) -> laravel::testing::TestResponse {
    let request = match method {
        "POST" => app.post(path),
        _ => app.patch(path),
    };
    request
        .header("accept", "application/json")
        .acting_as(user)
        .json(body)
        .await
}

#[laravel::test(app = app)]
async fn create_joins_the_chosen_records_and_refuses_one_out_of_sight(app: Application) {
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let breads = category("Bánh mì").await;
    let internal = category("Nội bộ").await;

    let refused = send(
        &app,
        &staff,
        "POST",
        "/admin/_records/combos".to_owned(),
        json!({ "name": "Combo", "category_ids": [cakes.id.to_string(), internal.id.to_string()] }),
    )
    .await;
    refused.assert_status(422);
    assert_schema("ValidationError", &refused.json());
    assert_eq!(Combo::query().count().await.unwrap(), 0);

    let created = send(
        &app,
        &staff,
        "POST",
        "/admin/_records/combos".to_owned(),
        json!({ "name": "Combo", "category_ids": [cakes.id.to_string(), breads.id.to_string()] }),
    )
    .await;
    created.assert_status(201);
    let combo = Combo::query().first().await.unwrap().unwrap();
    assert_eq!(
        joined(&combo).await,
        sorted(vec![cakes.id.to_string(), breads.id.to_string()])
    );
}

#[laravel::test(app = app)]
async fn the_edit_form_shows_only_joined_records_the_user_may_list(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let internal = category("Nội bộ").await;
    let combo = create!(Combo { name: "Combo" }).await.unwrap();
    combo.categories().attach([cakes.id, internal.id]).await.unwrap();
    let read = |user: &User| {
        app.get(format!("/admin/_records/combos/{}", combo.id))
            .header("accept", "application/json")
            .acting_as(user)
    };

    let record = read(&admin).await;
    record.assert_ok();
    assert_schema("Record", &record.json());
    assert_eq!(
        sorted(serde_json::from_value(record.json()["data"]["category_ids"].clone()).unwrap()),
        sorted(vec![cakes.id.to_string(), internal.id.to_string()])
    );
    assert_eq!(
        record.json()["multi_labels"]["category_ids"],
        json!({ cakes.id.to_string(): "Bánh kem", internal.id.to_string(): "Nội bộ" })
    );

    let record = read(&staff).await.json();
    assert_eq!(record["data"]["category_ids"], json!([cakes.id.to_string()]));
    assert_eq!(
        record["multi_labels"]["category_ids"],
        json!({ cakes.id.to_string(): "Bánh kem" })
    );
}

#[laravel::test(app = app)]
async fn a_save_keeps_joined_records_the_user_may_not_see(app: Application) {
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let breads = category("Bánh mì").await;
    let internal = category("Nội bộ").await;
    let combo = create!(Combo { name: "Combo" }).await.unwrap();
    combo.categories().attach([cakes.id, internal.id]).await.unwrap();
    let path = format!("/admin/_records/combos/{}", combo.id);

    // The staff member swaps the cakes for the breads: the internal category, out of their sight, stays.
    let saved = send(
        &app,
        &staff,
        "PATCH",
        path.clone(),
        json!({ "category_ids": [breads.id.to_string()] }),
    )
    .await;
    saved.assert_ok();
    assert_eq!(
        joined(&combo).await,
        sorted(vec![breads.id.to_string(), internal.id.to_string()])
    );

    // Clearing the list removes only what they may see.
    send(&app, &staff, "PATCH", path.clone(), json!({ "category_ids": [] }))
        .await
        .assert_ok();
    assert_eq!(joined(&combo).await, vec![internal.id.to_string()]);

    // A body without the field leaves the join table alone.
    send(&app, &staff, "PATCH", path.clone(), json!({ "name": "Combo mới" }))
        .await
        .assert_ok();
    assert_eq!(joined(&combo).await, vec![internal.id.to_string()]);

    // A key out of their sight is refused, and nothing changes.
    let refused = send(
        &app,
        &staff,
        "PATCH",
        path,
        json!({ "category_ids": [internal.id.to_string()] }),
    )
    .await;
    refused.assert_status(422);
    assert_eq!(joined(&combo).await, vec![internal.id.to_string()]);
}

#[laravel::input]
#[validate(authenticated)]
pub struct RegroupInput {
    #[serde(default)]
    pub category_ids: Vec<String>,
}

struct DialogJoinResource;

impl Resource for DialogJoinResource {
    type Model = Combo;
    type User = User;
    type CreateInput = NewCombo;
    type UpdateInput = EditCombo;
    const SLUG: &'static str = "dialog-join";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "combo"
    }
    fn plural_label() -> &'static str {
        "Combo"
    }
    fn table(table: Table<Combo>) -> Table<Combo> {
        table.column(TextColumn::make(Combo::name)).action(
            Action::with_input::<RegroupInput>("regroup", "Đổi danh mục")
                .field(tinoleaf::FormField::from(MultiSelect::belongs_to_many(
                    "category_ids",
                    Combo::categories,
                    Category::name,
                )))
                .can_run(|user: &User, _combo: &Combo| user.role == "admin")
                .handle(|_ctx, _combo: Combo, _input: RegroupInput| async move { Ok(ActionOutcome::success("ok")) }),
        )
    }
    fn form(form: Form<Combo>) -> Form<Combo> {
        ComboResource::form(form)
    }
    fn query(user: &User) -> Builder<Combo> {
        ComboResource::query(user)
    }
    fn can_view_any(user: &User) -> bool {
        ComboResource::can_view_any(user)
    }
    fn can_view(user: &User, record: &Combo) -> bool {
        ComboResource::can_view(user, record)
    }
    fn can_create(user: &User) -> bool {
        ComboResource::can_create(user)
    }
    fn can_update(user: &User, record: &Combo) -> bool {
        ComboResource::can_update(user, record)
    }
    fn can_delete(user: &User, record: &Combo) -> bool {
        ComboResource::can_delete(user, record)
    }
    async fn create(input: NewCombo) -> laravel::Result<Combo> {
        ComboResource::create(input).await
    }
    async fn update(record: Combo, input: EditCombo) -> laravel::Result<Combo> {
        ComboResource::update(record, input).await
    }
    async fn delete(record: Combo) -> laravel::Result<()> {
        ComboResource::delete(record).await
    }
}

#[test]
fn a_join_table_field_boots_in_a_form_but_not_in_an_action_dialog() {
    let panel = |dialog: bool| {
        let panel = Panel::<User>::make("admin")
            .access(common::can_use_panel)
            .resource::<CategoryResource>();
        match dialog {
            true => panel.resource::<DialogJoinResource>(),
            false => panel.resource::<ComboResource>(),
        }
    };
    panel(false).check().expect("a join table field boots in a form");
    let refused = panel(true).check().unwrap_err().to_string();
    assert!(
        refused.contains("dialog field `category_ids` uses `MultiSelect::belongs_to_many`"),
        "{refused}"
    );
}
