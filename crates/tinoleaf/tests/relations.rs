//! `_relations`: parent first, then child. The parent resource, its `view_any`, the parent through its
//! `query(user)` and `view`, the relation and its kind, `view_any` of the child, then `update(parent)`
//! before any write (`403` before `422`). Children come from `Child::query(user)` narrowed to the parent,
//! so a child of another parent or out of sight is `404`; the server sets the foreign key itself.

mod common;

use common::{
    Category, CategoryResource, NameInput, Product, ProductResource, User, assert_schema, category, product, user,
};
use laravel::db::Builder;
use laravel::model::{BelongsToMany, create, model};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

/// Categories with their products; viewers read them, staff and admins change them, and nobody but an
/// admin opens the category "Ẩn".
struct Shelves;

impl Resource for Shelves {
    type Model = Category;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "categories";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "danh mục"
    }
    fn plural_label() -> &'static str {
        "Danh mục"
    }
    fn table(table: Table<Category>) -> Table<Category> {
        CategoryResource::table(table)
    }
    fn form(form: Form<Category>) -> Form<Category> {
        CategoryResource::form(form)
    }
    fn infolist(infolist: Infolist<Category>) -> Infolist<Category> {
        infolist.entry(TextEntry::make(Category::name).label("Tên"))
    }
    fn query(user: &User) -> Builder<Category> {
        CategoryResource::query(user)
    }
    fn can_view_any(user: &User) -> bool {
        common::can_use_panel(user)
    }
    fn can_view(user: &User, record: &Category) -> bool {
        user.role == "admin" || record.name != "Ẩn"
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(user: &User, _record: &Category) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_delete(_user: &User, _record: &Category) -> bool {
        false
    }
    async fn create(_input: NameInput) -> laravel::Result<Category> {
        Err(laravel::abort_with(501, "not used"))
    }
    async fn update(record: Category, _input: NameInput) -> laravel::Result<Category> {
        Ok(record)
    }
    async fn delete(_record: Category) -> laravel::Result<()> {
        Ok(())
    }
    fn relations() -> Vec<RelationManager<Category, User>> {
        vec![
            RelationManager::has_many::<ProductResource>("products", Product::category_id)
                .title("Sản phẩm trong danh mục")
                .form(|form| {
                    form.field(TextInput::make(Product::name).label("Tên sản phẩm").required())
                        .field(TextInput::make(Product::sku).label("Mã").required())
                        .field(MoneyInput::make(Product::price).label("Giá"))
                })
                .into(),
            RelationManager::has_many::<ProductResource>("read-only", Product::category_id)
                .title("Chỉ xem")
                .into(),
        ]
    }
}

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
}

#[laravel::input(fills = Combo)]
#[validate(authenticated)]
pub struct EditCombo {
    pub name: Sometimes<String>,
}

/// Combos and the categories joined to them, which staff and admins attach and detach.
struct Combos;

impl Resource for Combos {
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
    }
    fn query(_user: &User) -> Builder<Combo> {
        Combo::query()
    }
    fn can_view_any(user: &User) -> bool {
        common::can_use_panel(user)
    }
    fn can_view(_user: &User, _record: &Combo) -> bool {
        true
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(user: &User, _record: &Combo) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_delete(_user: &User, _record: &Combo) -> bool {
        false
    }
    async fn create(input: NewCombo) -> laravel::Result<Combo> {
        create!(Combo { ..input }).await
    }
    async fn update(record: Combo, _input: EditCombo) -> laravel::Result<Combo> {
        Ok(record)
    }
    async fn delete(_record: Combo) -> laravel::Result<()> {
        Ok(())
    }
    fn relations() -> Vec<RelationManager<Combo, User>> {
        vec![
            RelationManager::belongs_to_many::<CategoryResource, _>("categories", Combo::categories, Category::name)
                .into(),
        ]
    }
}

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .access(common::can_use_panel)
            .resource::<Shelves>()
            .resource::<ProductResource>()
            .resource::<Combos>()
    });
    common::configure_with(provider).create()
}

async fn send(
    app: &Application,
    user: Option<&User>,
    method: &str,
    path: &str,
    body: Value,
) -> laravel::testing::TestResponse {
    let request = match method {
        "GET" => app.get(path),
        "POST" => app.post(path),
        "PATCH" => app.patch(path),
        _ => app.delete(path),
    }
    .header("accept", "application/json");
    let request = match user {
        Some(user) => request.acting_as(user),
        None => request,
    };
    match method {
        "GET" | "DELETE" => request.await,
        _ => request.json(body).await,
    }
}

fn keys(body: &Value) -> Vec<String> {
    let mut keys: Vec<String> = body["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["_key"].as_str().unwrap().to_owned())
        .collect();
    keys.sort();
    keys
}

async fn joined(combo: &Combo) -> Vec<u64> {
    let mut keys: Vec<u64> = combo
        .categories()
        .query()
        .get()
        .await
        .unwrap()
        .iter()
        .map(|category| category.id)
        .collect();
    keys.sort();
    keys
}

#[laravel::test(app = app)]
async fn rows_are_the_parents_children_within_the_users_query(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let breads = category("Bánh mì").await;
    let own = product("Bánh dâu", "DAU", &cakes, Some(&staff), true).await;
    let other = product("Bánh sô-cô-la", "SCL", &cakes, None, true).await;
    product("Bánh mì que", "QUE", &breads, Some(&staff), true).await;

    let path = format!("/admin/_relations/categories/{}/products/_rows", cakes.id);
    let all = send(&app, Some(&admin), "GET", &path, Value::Null).await;
    all.assert_status(200);
    assert_eq!(keys(&all.json()), {
        let mut expected = vec![own.id.to_string(), other.id.to_string()];
        expected.sort();
        expected
    });

    // Staff see only their own products, as on the products page.
    let mine = send(&app, Some(&staff), "GET", &path, Value::Null).await;
    mine.assert_status(200);
    assert_eq!(keys(&mine.json()), vec![own.id.to_string()]);
}

#[laravel::test(app = app)]
async fn checks_run_parent_first_then_child(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let viewer = user("viewer").await;
    let cakes = category("Bánh kem").await;
    let internal = category("Nội bộ").await;
    let hidden = category("Ẩn").await;

    let rows = |key: u64, relation: &str| format!("/admin/_relations/categories/{key}/{relation}/_rows");

    send(&app, None, "GET", &rows(cakes.id, "products"), Value::Null)
        .await
        .assert_status(401);
    send(
        &app,
        Some(&admin),
        "GET",
        &format!("/admin/_relations/nope/{}/products/_rows", cakes.id),
        Value::Null,
    )
    .await
    .assert_status(404);
    // Out of the staff's `query(user)`: as if it did not exist.
    send(&app, Some(&staff), "GET", &rows(internal.id, "products"), Value::Null)
        .await
        .assert_status(404);
    send(&app, Some(&admin), "GET", &rows(999_999, "products"), Value::Null)
        .await
        .assert_status(404);
    // In sight but not viewable.
    send(&app, Some(&staff), "GET", &rows(hidden.id, "products"), Value::Null)
        .await
        .assert_status(403);
    send(&app, Some(&admin), "GET", &rows(cakes.id, "nope"), Value::Null)
        .await
        .assert_status(404);
    // A belongs_to_many operation on a has_many relation.
    send(
        &app,
        Some(&admin),
        "POST",
        &format!("/admin/_relations/categories/{}/products/_attach", cakes.id),
        json!({ "id": "1" }),
    )
    .await
    .assert_status(404);
    // Viewers read the children but may not change the parent: `403` before the body is checked.
    send(&app, Some(&viewer), "GET", &rows(cakes.id, "products"), Value::Null)
        .await
        .assert_status(200);
    let refused = send(
        &app,
        Some(&viewer),
        "POST",
        &format!("/admin/_relations/categories/{}/products/_records", cakes.id),
        json!({}),
    )
    .await;
    refused.assert_status(403);
    // A relation without a form creates nothing.
    send(
        &app,
        Some(&admin),
        "POST",
        &format!("/admin/_relations/categories/{}/read-only/_records", cakes.id),
        json!({ "name": "Bánh", "sku": "B1", "price": 1 }),
    )
    .await
    .assert_status(404);
}

#[laravel::test(app = app)]
async fn counts_follow_the_same_checks_as_the_rows(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let internal = category("Nội bộ").await;
    let hidden = category("Ẩn").await;
    product("Bánh dâu", "DAU", &cakes, Some(&staff), true).await;
    product("Bánh dừa", "DUA", &cakes, None, true).await;
    let combo = create!(Combo { name: "Combo sáng" }).await.unwrap();
    combo.categories().attach([cakes.id, internal.id]).await.unwrap();

    let path = |resource: &str, key: u64| format!("/admin/_relation-counts/{resource}/{key}");
    for (user, path, status) in [
        (None, path("categories", cakes.id), 401),
        (Some(&admin), path("nope", cakes.id), 404),
        (Some(&admin), path("categories", 999_999), 404),
        (Some(&staff), path("categories", internal.id), 404),
        (Some(&staff), path("categories", hidden.id), 403),
    ] {
        send(&app, user, "GET", &path, Value::Null).await.assert_status(status);
    }
    for (user, path, counts) in [
        (
            &admin,
            path("categories", cakes.id),
            json!({ "products": 2, "read-only": 2 }),
        ),
        (
            &staff,
            path("categories", cakes.id),
            json!({ "products": 1, "read-only": 1 }),
        ),
        (&admin, path("combos", combo.id), json!({ "categories": 2 })),
        // One of the joined categories is out of the staff's sight.
        (&staff, path("combos", combo.id), json!({ "categories": 1 })),
    ] {
        let response = send(&app, Some(user), "GET", &path, Value::Null).await;
        response.assert_status(200);
        assert_eq!(response.json()["counts"], counts, "{path}");
    }
}

#[laravel::test(app = app)]
async fn create_sets_the_parents_key_whatever_the_body_sends(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let breads = category("Bánh mì").await;
    let path = format!("/admin/_relations/categories/{}/products/_records", cakes.id);

    let invalid = send(&app, Some(&admin), "POST", &path, json!({ "sku": "B1" })).await;
    invalid.assert_status(422);
    assert_schema("ValidationError", &invalid.json());
    assert_eq!(invalid.json()["errors"]["name"][0], "Nhập tên sản phẩm.");

    let created = send(
        &app,
        Some(&admin),
        "POST",
        &path,
        json!({ "name": "Bánh dâu", "sku": "DAU", "price": 50_000, "category_id": breads.id }),
    )
    .await;
    created.assert_status(201);
    assert_schema("Saved", &created.json());
    let saved = Product::query().first().await.unwrap().unwrap();
    assert_eq!(created.json()["key"], saved.id.to_string());
    assert_eq!(saved.category_id, cakes.id);
    assert_eq!(saved.name, "Bánh dâu");
}

#[laravel::test(app = app)]
async fn a_child_of_another_parent_is_not_found(app: Application) {
    let admin = user("admin").await;
    let cakes = category("Bánh kem").await;
    let breads = category("Bánh mì").await;
    let bread = product("Bánh mì que", "QUE", &breads, None, false).await;
    let cake = product("Bánh dâu", "DAU", &cakes, None, false).await;

    let foreign = format!(
        "/admin/_relations/categories/{}/products/_records/{}",
        cakes.id, bread.id
    );
    send(&app, Some(&admin), "PATCH", &foreign, json!({ "name": "Đổi" }))
        .await
        .assert_status(404);
    send(&app, Some(&admin), "DELETE", &foreign, Value::Null)
        .await
        .assert_status(404);
    assert_eq!(
        Product::query().find(bread.id).await.unwrap().unwrap().name,
        "Bánh mì que"
    );

    // An update keeps the child under its parent, whatever the body sends; its own SKU is not taken.
    let own = format!(
        "/admin/_relations/categories/{}/products/_records/{}",
        cakes.id, cake.id
    );
    let updated = send(
        &app,
        Some(&admin),
        "PATCH",
        &own,
        json!({ "name": "Bánh dâu tây", "sku": "DAU", "category_id": breads.id }),
    )
    .await;
    updated.assert_status(200);
    let saved = Product::query().find(cake.id).await.unwrap().unwrap();
    assert_eq!(saved.name, "Bánh dâu tây");
    assert_eq!(saved.category_id, cakes.id);

    send(&app, Some(&admin), "DELETE", &own, Value::Null)
        .await
        .assert_status(204);
    assert!(Product::query().find(cake.id).await.unwrap().is_none());
}

#[laravel::test(app = app)]
async fn writes_on_a_child_follow_the_childs_policy(app: Application) {
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let shown = product("Bánh dâu", "DAU", &cakes, Some(&staff), true).await;
    let others = product("Bánh sô-cô-la", "SCL", &cakes, None, false).await;

    // Staff may not delete a visible product, and do not see one they do not own.
    let path = |id: u64| format!("/admin/_relations/categories/{}/products/_records/{id}", cakes.id);
    send(&app, Some(&staff), "DELETE", &path(shown.id), Value::Null)
        .await
        .assert_status(403);
    send(&app, Some(&staff), "DELETE", &path(others.id), Value::Null)
        .await
        .assert_status(404);
    send(&app, Some(&staff), "PATCH", &path(others.id), json!({ "name": "Đổi" }))
        .await
        .assert_status(404);

    // A product staff create is not theirs, so it is out of their sight: the save rolls back.
    let created = send(
        &app,
        Some(&staff),
        "POST",
        &format!("/admin/_relations/categories/{}/products/_records", cakes.id),
        json!({ "name": "Bánh mới", "sku": "MOI", "price": 1 }),
    )
    .await;
    created.assert_status(403);
    assert_eq!(Product::query().count().await.unwrap(), 2);
}

#[laravel::test(app = app)]
async fn attach_options_leave_out_joined_and_hidden_records(app: Application) {
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let breads = category("Bánh mì").await;
    category("Nội bộ").await;
    let combo = create!(Combo { name: "Combo sáng" }).await.unwrap();
    combo.categories().attach([cakes.id]).await.unwrap();

    let options = send(
        &app,
        Some(&staff),
        "GET",
        &format!("/admin/_relations/combos/{}/categories/_attach-options", combo.id),
        Value::Null,
    )
    .await;
    options.assert_status(200);
    assert_schema("Options", &options.json());
    assert_eq!(
        options.json()["data"],
        json!([{ "value": breads.id.to_string(), "label": "Bánh mì" }])
    );

    let searched = send(
        &app,
        Some(&staff),
        "GET",
        &format!("/admin/_relations/combos/{}/categories/_attach-options?q=kem", combo.id),
        Value::Null,
    )
    .await;
    assert_eq!(searched.json()["data"], json!([]));

    let long = "a".repeat(101);
    send(
        &app,
        Some(&staff),
        "GET",
        &format!(
            "/admin/_relations/combos/{}/categories/_attach-options?q={long}",
            combo.id
        ),
        Value::Null,
    )
    .await
    .assert_status(422);

    // A viewer may not change the combo: `403` before any list.
    let viewer = user("viewer").await;
    send(
        &app,
        Some(&viewer),
        "GET",
        &format!("/admin/_relations/combos/{}/categories/_attach-options", combo.id),
        Value::Null,
    )
    .await
    .assert_status(403);
}

#[laravel::test(app = app)]
async fn attach_and_detach_change_only_records_in_sight(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cakes = category("Bánh kem").await;
    let breads = category("Bánh mì").await;
    let internal = category("Nội bộ").await;
    let combo = create!(Combo { name: "Combo sáng" }).await.unwrap();
    combo.categories().attach([internal.id]).await.unwrap();
    let attach = format!("/admin/_relations/combos/{}/categories/_attach", combo.id);
    let detach = format!("/admin/_relations/combos/{}/categories/_detach", combo.id);

    send(
        &app,
        Some(&staff),
        "POST",
        &attach,
        json!({ "id": internal.id.to_string() }),
    )
    .await
    .assert_status(404);
    send(&app, Some(&staff), "POST", &attach, json!({ "id": "999999" }))
        .await
        .assert_status(404);
    let attached = send(
        &app,
        Some(&staff),
        "POST",
        &attach,
        json!({ "id": cakes.id.to_string() }),
    )
    .await;
    attached.assert_status(200);
    assert_schema("ActionResult", &attached.json());
    assert_eq!(attached.json()["notification"]["title"], "Đã thêm danh mục");
    // Attaching twice keeps one row.
    send(
        &app,
        Some(&staff),
        "POST",
        &attach,
        json!({ "id": cakes.id.to_string() }),
    )
    .await
    .assert_status(200);
    send(
        &app,
        Some(&staff),
        "POST",
        &attach,
        json!({ "id": breads.id.to_string() }),
    )
    .await
    .assert_status(200);
    assert_eq!(joined(&combo).await, vec![cakes.id, breads.id, internal.id]);

    // Staff see only the joined categories in their sight.
    let rows = send(
        &app,
        Some(&staff),
        "GET",
        &format!("/admin/_relations/combos/{}/categories/_rows", combo.id),
        Value::Null,
    )
    .await;
    rows.assert_status(200);
    assert_eq!(keys(&rows.json()), {
        let mut expected = vec![cakes.id.to_string(), breads.id.to_string()];
        expected.sort();
        expected
    });

    for ids in [json!([]), json!((0..101).map(|id| id.to_string()).collect::<Vec<_>>())] {
        let refused = send(&app, Some(&staff), "POST", &detach, json!({ "ids": ids })).await;
        refused.assert_status(422);
        assert_eq!(refused.json()["errors"]["ids"][0], "Chọn từ 1 đến 100 bản ghi.");
    }
    // One out of sight fails the whole batch.
    send(
        &app,
        Some(&staff),
        "POST",
        &detach,
        json!({ "ids": [cakes.id.to_string(), internal.id.to_string()] }),
    )
    .await
    .assert_status(404);
    assert_eq!(joined(&combo).await, vec![cakes.id, breads.id, internal.id]);

    let detached = send(
        &app,
        Some(&staff),
        "POST",
        &detach,
        json!({ "ids": [cakes.id.to_string(), cakes.id.to_string()] }),
    )
    .await;
    detached.assert_status(200);
    assert_eq!(detached.json()["notification"]["title"], "Đã gỡ 1 danh mục");
    assert_eq!(joined(&combo).await, vec![breads.id, internal.id]);
    // Detaching leaves the record itself.
    assert!(Category::query().find(cakes.id).await.unwrap().is_some());

    send(
        &app,
        Some(&admin),
        "POST",
        &detach,
        json!({ "ids": [internal.id.to_string()] }),
    )
    .await
    .assert_status(200);
    assert_eq!(joined(&combo).await, vec![breads.id]);
}

#[laravel::test(app = app)]
async fn edit_and_view_pages_list_the_relations_the_user_may_use(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let viewer = user("viewer").await;
    let cakes = category("Bánh kem").await;
    let combo = create!(Combo { name: "Combo sáng" }).await.unwrap();

    let edit = page(&app, &admin, format!("categories/{}/edit", cakes.id)).await;
    let relations = edit["relations"].as_array().unwrap();
    assert_eq!(relations.len(), 2);
    assert_eq!(relations[0]["name"], "products");
    assert_eq!(relations[0]["kind"], "has_many");
    assert_eq!(
        relations[0]["can"],
        json!({ "create": true, "attach": false, "detach": false })
    );
    assert!(relations[0]["form"].is_object());
    // Without a form, nothing is created.
    assert_eq!(relations[1]["can"]["create"], false);

    // The view page is read-only for a relation that does not allow writes there.
    let view = page(&app, &admin, format!("categories/{}", cakes.id)).await;
    assert_eq!(view["relations"][0]["can"]["create"], false);

    // Viewers may not change the category, so they create nothing.
    let viewers = page(&app, &viewer, format!("categories/{}", cakes.id)).await;
    assert_eq!(viewers["relations"][0]["can"]["create"], false);

    let combos = page(&app, &staff, format!("combos/{}/edit", combo.id)).await;
    assert_eq!(combos["relations"][0]["kind"], "belongs_to_many");
    assert_eq!(
        combos["relations"][0]["can"],
        json!({ "create": false, "attach": true, "detach": true })
    );

    // Viewers may not change the combo: no edit page at all.
    send(
        &app,
        Some(&viewer),
        "GET",
        &format!("/admin/_schema?page=combos/{}/edit", combo.id),
        Value::Null,
    )
    .await
    .assert_status(403);
}

async fn page(app: &Application, user: &User, page: String) -> Value {
    let response = send(
        app,
        Some(user),
        "GET",
        &format!("/admin/_schema?page={page}"),
        Value::Null,
    )
    .await;
    response.assert_status(200);
    let body = response.json();
    assert_schema("Page", &body);
    body
}
