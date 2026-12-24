//! React components of the host application (schema v1.21): `CustomPage::app`, `CustomPage::full`, `AppEntry` and
//! `RelationManager::app` (v1.23), with their boot checks.

mod common;

use laravel::db::Builder;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

use common::{Category, NameInput, TestRenderer, User, assert_schema, can_use_panel, category};
use common::{configure_with, user};

fn is_admin(user: &User) -> bool {
    user.role == "admin"
}

fn is_staff(user: &User) -> bool {
    matches!(user.role.as_str(), "admin" | "staff")
}

/// Categories with an app entry; `CASE` picks the infolist, so that one type covers the refused ones too.
struct Documents<const CASE: u8>;

impl<const CASE: u8> Resource for Documents<CASE> {
    type Model = Category;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "documents";
    const ICON: Icon = Icon::Doc;

    fn label() -> &'static str {
        "hồ sơ"
    }
    fn plural_label() -> &'static str {
        "Hồ sơ"
    }
    fn table(table: Table<Category>) -> Table<Category> {
        let table = table.column(TextColumn::make(Category::name).label("Tên"));
        if CASE == 0 { table.quick_view() } else { table }
    }
    fn form(form: Form<Category>) -> Form<Category> {
        form.field(TextInput::make(Category::name).label("Tên").required())
    }
    fn infolist(infolist: Infolist<Category>) -> Infolist<Category> {
        let props = |_: &Category, _: &User| ();
        match CASE {
            0 => infolist
                .entry(TextEntry::make(Category::name).label("Tên"))
                .entry(
                    AppEntry::new(
                        "crm.record-files",
                        |record: &Category, user: &User| json!({ "record": record.id, "can_upload": is_admin(user) }),
                    )
                    .label("Tệp đính kèm"),
                )
                .entry(AppEntry::new("crm.record-files", props).name("second")),
            1 => infolist.entry(AppEntry::new("Bad Name", props)),
            2 => infolist
                .entry(AppEntry::new("crm.files", props))
                .entry(AppEntry::new("crm.files", props)),
            3 => infolist.entry(AppEntry::new("crm.files", props).label(" ")),
            4 => infolist.entry(AppEntry::new("crm.files", |_: &Category, _: &String| ())),
            5 => infolist.entry(AppEntry::new("crm.files", props).name("a b")),
            9 => infolist,
            _ => infolist.entry(TextEntry::make(Category::name).label("Tên")),
        }
    }
    fn relations() -> Vec<RelationManager<Category, User>> {
        let app = |name: &str, component: &str| {
            RelationManager::app(name, component, |record: &Category, user: &User| {
                assert!(is_staff(user), "props are built only for who may view the record");
                json!({ "record": record.id, "can_write": is_admin(user) })
            })
        };
        match CASE {
            0 => vec![
                app("audit", "crm.audit")
                    .title("Nhật ký")
                    .icon(Icon::Clock)
                    .visible(|record, user| is_admin(user) && record.name != "Kín")
                    .into(),
                RelationManager::siblings::<Self>("same-name", Category::name, Category::name)
                    .title("Cùng tên")
                    .into(),
                app("messages", "crm.messages").title("Trao đổi").into(),
            ],
            6 => vec![
                app("audit", "crm.audit").title("Nhật ký").into(),
                app("audit", "crm.audit").title("Nhật ký").into(),
            ],
            7 => vec![app("audit", "Crm.Audit").title("Nhật ký").into()],
            8 => vec![app("audit", "crm.audit").into()],
            9 => vec![app("audit", "crm.audit").title("Nhật ký").into()],
            _ => vec![],
        }
    }
    fn query(_user: &User) -> Builder<Category> {
        Category::query()
    }
    fn can_view_any(user: &User) -> bool {
        is_staff(user)
    }
    fn can_view(user: &User, _record: &Category) -> bool {
        is_staff(user)
    }
    fn can_create(_user: &User) -> bool {
        false
    }
    fn can_update(user: &User, _record: &Category) -> bool {
        is_admin(user)
    }
    fn can_delete(_user: &User, _record: &Category) -> bool {
        false
    }
    async fn create(_input: NameInput) -> laravel::Result<Category> {
        Err(laravel::abort(403))
    }
    async fn update(_record: Category, _input: NameInput) -> laravel::Result<Category> {
        Err(laravel::abort(403))
    }
    async fn delete(_record: Category) -> laravel::Result<()> {
        Err(laravel::abort(403))
    }
}

fn app_with_components() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .access(can_use_panel)
            .resource::<Documents<0>>()
            .custom_page(CustomPage::make("inbox", "Hộp thư").can_access(is_staff).full().app(
                "support.inbox",
                |user: &User| json!({ "agent": user.id, "can_assign": is_admin(user) }),
            ))
            .custom_page(
                CustomPage::make("mixed", "Lẫn lộn")
                    .can_access(can_use_panel)
                    .table(
                        PageTable::<Documents<0>>::make("cats", "Danh mục")
                            .table(|table| table.column(TextColumn::make(Category::name))),
                    )
                    .app("crm.empty", |_: &User| ())
                    .app_block("second", "crm.empty", |_: &User| ["not", "an", "object"]),
            )
    });
    configure_with(provider).create()
}

async fn get(app: &Application, who: &User, path: &str) -> laravel::testing::TestResponse {
    app.get(format!("/admin{path}"))
        .header("accept", "application/json")
        .acting_as(who)
        .await
}

#[laravel::test(app = app_with_components)]
async fn app_block_carries_props_of_the_current_user(app: Application) {
    for role in ["admin", "staff"] {
        let who = user(role).await;
        let body: Value = get(&app, &who, "/_schema?page=inbox").await.assert_ok().json();
        assert_schema("Page", &body);
        assert_eq!(
            body["blocks"],
            json!([{
                "type": "app",
                "id": "support-inbox",
                "component": "support.inbox",
                "props": { "agent": who.id, "can_assign": role == "admin" }
            }])
        );
        assert_eq!(body["page"]["layout"], json!("full"));
    }

    let viewer = user("viewer").await;
    let refused = get(&app, &viewer, "/_schema?page=inbox")
        .await
        .assert_status(403)
        .json();
    assert!(!refused.to_string().contains("can_assign"));
}

#[laravel::test(app = app_with_components)]
async fn app_blocks_mix_with_others_and_props_are_always_an_object(app: Application) {
    let admin = user("admin").await;
    let body: Value = get(&app, &admin, "/_schema?page=mixed").await.assert_ok().json();
    assert_schema("Page", &body);
    assert!(body["page"].get("layout").is_none());
    let blocks = body["blocks"].as_array().unwrap();
    let ids: Vec<_> = blocks.iter().map(|block| block["id"].as_str().unwrap()).collect();
    assert_eq!(ids, ["cats", "crm-empty", "second"]);
    assert_eq!(blocks[1]["props"], json!({}));
    assert_eq!(
        blocks[2]["props"],
        json!({}),
        "a mistake in the props must not break the page"
    );
}

#[laravel::test(app = app_with_components)]
async fn app_entry_gets_its_props_with_the_record(app: Application) {
    let record = category("Bánh mì").await;
    let admin = user("admin").await;
    let staff = user("staff").await;
    let viewer = user("viewer").await;

    let page: Value = get(&app, &admin, &format!("/_schema?page=documents/{}", record.id))
        .await
        .assert_ok()
        .json();
    assert_schema("Page", &page);
    assert_eq!(
        page["infolist"]["sections"][0]["entries"].as_array().unwrap()[1..],
        [
            json!({
                "type": "app",
                "name": "crm.record_files",
                "label": "Tệp đính kèm",
                "component": "crm.record-files"
            }),
            json!({ "type": "app", "name": "second", "component": "crm.record-files" }),
        ]
    );

    for (who, can_upload) in [(&admin, true), (&staff, false)] {
        let body: Value = get(&app, who, &format!("/_infolist/documents/{}", record.id))
            .await
            .assert_ok()
            .json();
        assert_schema("InfolistRecord", &body);
        assert_eq!(body["data"], json!({ "name": "Bánh mì" }), "an app entry has no value");
        assert_eq!(
            body["_props"],
            json!({
                "crm.record_files": { "record": record.id, "can_upload": can_upload },
                "second": {}
            })
        );
    }

    let refused = get(&app, &viewer, &format!("/_infolist/documents/{}", record.id)).await;
    refused.assert_status(403);
    assert!(!refused.json().to_string().contains("can_upload"));
}

#[laravel::test(app = app_with_components)]
async fn app_sections_stand_among_the_relations_for_who_may_see_them(app: Application) {
    let record = category("Bánh mì").await;
    let hidden = category("Kín").await;
    let admin = user("admin").await;
    let staff = user("staff").await;
    let viewer = user("viewer").await;
    let audit =
        json!({ "name": "audit", "title": "Nhật ký", "component": "crm.audit", "icon": "clock", "position": 0 });
    let messages = |position: u8| json!({ "name": "messages", "title": "Trao đổi", "component": "crm.messages", "position": position });

    for (who, record, sections, with_audit) in [
        (&admin, &record, json!([audit, messages(2)]), true),
        (&admin, &hidden, json!([messages(1)]), false),
        (&staff, &record, json!([messages(1)]), false),
    ] {
        let page: Value = get(&app, who, &format!("/_schema?page=documents/{}", record.id))
            .await
            .assert_ok()
            .json();
        assert_schema("Page", &page);
        assert_eq!(page["app_sections"], sections);
        assert_eq!(page["relations"][0]["name"], json!("same-name"));
        assert!(page["app_sections"].to_string().find("can_write").is_none());

        let body: Value = get(&app, who, &format!("/_infolist/documents/{}", record.id))
            .await
            .assert_ok()
            .json();
        assert_schema("InfolistRecord", &body);
        let props = json!({ "record": record.id, "can_write": is_admin(who) });
        assert_eq!(body["_app_sections"]["messages"], props);
        assert_eq!(body["_app_sections"].get("audit"), with_audit.then_some(&props));
    }

    let edit: Value = get(&app, &admin, &format!("/_schema?page=documents/{}/edit", record.id))
        .await
        .assert_ok()
        .json();
    assert!(edit.get("app_sections").is_none(), "the edit page leaves it out");
    assert_eq!(edit["relations"].as_array().unwrap().len(), 1);

    // It has no rows, and tells nothing to who may not view the record.
    get(
        &app,
        &admin,
        &format!("/_relations/documents/{}/messages/_rows", record.id),
    )
    .await
    .assert_status(404);
    let refused = get(&app, &viewer, &format!("/_infolist/documents/{}", record.id)).await;
    refused.assert_status(403);
    assert!(!refused.json().to_string().contains("can_write"));
}

#[test]
fn panel_check_refuses_bad_app_components() {
    let page = || CustomPage::<User>::make("inbox", "Hộp thư").can_access(is_staff);
    let check = |page: CustomPage<User>| {
        Panel::<User>::make("admin")
            .access(can_use_panel)
            .custom_page(page)
            .check()
    };
    check(page().app("support.inbox", |_| ()).app("support.board", |_| ())).expect("two components are fine");

    for name in ["", "Support", "support..inbox", "support inbox", "<script>"] {
        let error = check(page().app(name, |_| ())).expect_err(name).to_string();
        assert!(error.contains(&format!("component `{name}` must be")), "{error}");
    }
    let twice = check(page().app("support.inbox", |_| ()).app("support.inbox", |_| ())).expect_err("same id");
    assert!(
        twice.to_string().contains("two blocks use the id `support-inbox`"),
        "{twice}"
    );
    let bad_id = check(page().app_block("A b", "support.inbox", |_| ())).expect_err("bad id");
    assert!(bad_id.to_string().contains("app block id `A b`"), "{bad_id}");
    let open = check(CustomPage::make("inbox", "Hộp thư").app("support.inbox", |_| ())).expect_err("no policy");
    assert!(open.to_string().contains("has no `can_access(..)`"), "{open}");

    let entry_error = |panel: Panel<User>| panel.access(can_use_panel).check().expect_err("refused").to_string();
    let make = || Panel::<User>::make("admin");
    for (error, expected) in [
        (
            entry_error(make().resource::<Documents<1>>()),
            "component `Bad Name` must be",
        ),
        (
            entry_error(make().resource::<Documents<2>>()),
            "two entries use the name `crm.files`",
        ),
        (entry_error(make().resource::<Documents<3>>()), "empty label"),
        (
            entry_error(make().resource::<Documents<4>>()),
            "take the user `alloc::string::String`",
        ),
        (entry_error(make().resource::<Documents<5>>()), "app entry name `a b`"),
        (
            entry_error(make().resource::<Documents<6>>()),
            "two relation managers use the name `audit`",
        ),
        (
            entry_error(make().resource::<Documents<7>>()),
            "component `Crm.Audit` must be",
        ),
        (entry_error(make().resource::<Documents<8>>()), "title cannot be empty"),
        (
            entry_error(make().resource::<Documents<9>>()),
            "has no view page (`infolist`)",
        ),
    ] {
        assert!(error.contains(expected), "expected `{expected}` in `{error}`");
    }
}
