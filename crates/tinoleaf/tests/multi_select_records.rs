//! A relationship `multi_select` on a JSON list column: every key it sends must name a record the user
//! may list in the related resource (`422` otherwise, nothing written), and reading the record gives
//! each chosen key's title through the related resource (`multi_labels`).

mod common;

use common::{Category, CategoryResource, User, assert_schema, category, user};
use laravel::db::{Builder, Json};
use laravel::model::{create, model};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

#[model]
pub struct Bundle {
    pub id: u64,
    pub name: String,
    pub category_ids: Json<Vec<String>>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input(fills = Bundle)]
#[validate(authenticated)]
pub struct NewBundle {
    #[validate(required)]
    pub name: String,
    #[fill(skip)]
    #[serde(default)]
    pub category_ids: Vec<String>,
}

#[laravel::input(fills = Bundle)]
#[validate(authenticated)]
pub struct EditBundle {
    pub name: Sometimes<String>,
    #[fill(skip)]
    pub category_ids: Sometimes<Vec<String>>,
}

struct BundleResource;

impl Resource for BundleResource {
    type Model = Bundle;
    type User = User;
    type CreateInput = NewBundle;
    type UpdateInput = EditBundle;
    const SLUG: &'static str = "bundles";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "combo"
    }
    fn plural_label() -> &'static str {
        "Combo"
    }
    fn table(table: Table<Bundle>) -> Table<Bundle> {
        table.column(TextColumn::make(Bundle::name).label("Tên"))
    }
    fn form(form: Form<Bundle>) -> Form<Bundle> {
        form.field(TextInput::make(Bundle::name).label("Tên").required()).field(
            MultiSelect::make(Bundle::category_ids)
                .relationship(Category::name)
                .label("Danh mục"),
        )
    }
    fn query(_user: &User) -> Builder<Bundle> {
        Bundle::query()
    }
    fn can_view_any(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_view(user: &User, _record: &Bundle) -> bool {
        Self::can_view_any(user)
    }
    fn can_create(user: &User) -> bool {
        Self::can_view_any(user)
    }
    fn can_update(user: &User, _record: &Bundle) -> bool {
        Self::can_view_any(user)
    }
    fn can_delete(_user: &User, _record: &Bundle) -> bool {
        false
    }
    async fn create(input: NewBundle) -> laravel::Result<Bundle> {
        let category_ids = Json(input.category_ids.clone());
        create!(Bundle {
            category_ids: category_ids,
            ..input
        })
        .await
    }
    async fn update(mut record: Bundle, input: EditBundle) -> laravel::Result<Bundle> {
        if let Some(ids) = input.category_ids.present().cloned() {
            laravel::model::update!(record {
                category_ids: Json(ids)
            })
            .await?;
        }
        laravel::model::update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(_record: Bundle) -> laravel::Result<()> {
        Ok(())
    }
}

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .access(common::can_use_panel)
            .resource::<BundleResource>()
            .resource::<CategoryResource>()
    });
    common::configure_with(provider).create()
}

async fn store(app: &Application, user: &User, body: Value) -> laravel::testing::TestResponse {
    app.post("/admin/_records/bundles")
        .header("accept", "application/json")
        .acting_as(user)
        .json(body)
        .await
}

#[laravel::test(app = app)]
async fn every_key_must_be_a_record_the_user_may_list(app: Application) {
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let breads = category("Bánh mì").await;
    let internal = category("Nội bộ").await;
    let ids = |categories: &[&Category]| -> Vec<String> { categories.iter().map(|c| c.id.to_string()).collect() };

    for chosen in [ids(&[&cakes, &internal]), vec![cakes.id.to_string(), "999".to_owned()]] {
        let refused = store(&app, &staff, json!({ "name": "Combo", "category_ids": chosen })).await;
        refused.assert_status(422);
        assert_schema("ValidationError", &refused.json());
        assert_eq!(
            refused.json()["errors"]["category_ids"][0],
            "Lựa chọn này không có trong danh sách."
        );
    }
    assert_eq!(Bundle::query().count().await.unwrap(), 0);

    let created = store(
        &app,
        &staff,
        json!({ "name": "Combo", "category_ids": ids(&[&cakes, &breads]) }),
    )
    .await;
    created.assert_status(201);
    let key = created.json()["key"].as_str().unwrap().to_owned();
    let patched = app
        .patch(format!("/admin/_records/bundles/{key}"))
        .header("accept", "application/json")
        .acting_as(&staff)
        .json(json!({ "category_ids": ids(&[&internal]) }))
        .await;
    patched.assert_status(422);
}

#[laravel::test(app = app)]
async fn reading_the_record_gives_the_titles_the_user_may_see(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let internal = category("Nội bộ").await;
    let bundle = create!(Bundle {
        name: "Combo",
        category_ids: Json(vec![cakes.id.to_string(), internal.id.to_string()]),
    })
    .await
    .unwrap();
    let read = |user: &User| {
        app.get(format!("/admin/_records/bundles/{}", bundle.id))
            .header("accept", "application/json")
            .acting_as(user)
    };

    let record = read(&admin).await;
    record.assert_ok();
    assert_schema("Record", &record.json());
    assert_eq!(
        record.json()["data"]["category_ids"],
        json!([cakes.id.to_string(), internal.id.to_string()])
    );
    assert_eq!(
        record.json()["multi_labels"]["category_ids"],
        json!({ cakes.id.to_string(): "Bánh kem", internal.id.to_string(): "Nội bộ" })
    );
    // A staff member does not see the internal category: its title stays out.
    assert_eq!(
        read(&staff).await.json()["multi_labels"]["category_ids"],
        json!({ cakes.id.to_string(): "Bánh kem" })
    );
}
