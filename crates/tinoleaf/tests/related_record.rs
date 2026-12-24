//! What a view page reads from another record (`InfolistSection::related`, `Fact::related`), text built on the server and
//! colored values, and actions of a record that open another site (`schema/v1` 1.23).

mod common;

use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};

use common::{
    CategoryResource, EditProduct, NameInput, NewProduct, Product, ProductResource, User, assert_schema, category,
    product, user,
};
use laravel::db::Builder;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

/// The users of the panel. Staff do not reach locked ones, and may not open an admin.
struct People;

impl Resource for People {
    type Model = User;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "people";
    const ICON: Icon = Icon::Users;

    fn label() -> &'static str {
        "người"
    }
    fn plural_label() -> &'static str {
        "Người"
    }
    fn table(table: Table<User>) -> Table<User> {
        table
            .column(TextColumn::make(User::name).label("Tên"))
            .column(TextColumn::make(User::email).label("Email").mask(1, 0))
    }
    fn form(form: Form<User>) -> Form<User> {
        form.field(TextInput::make(User::name).label("Tên"))
    }
    fn query(user: &User) -> Builder<User> {
        match user.role.as_str() {
            "admin" => User::query(),
            _ => User::query().filter(User::is_locked.eq(false)),
        }
    }
    fn can_view_any(user: &User) -> bool {
        user.role != "viewer"
    }
    fn can_view(user: &User, record: &User) -> bool {
        user.role == "admin" || record.role != "admin"
    }
    fn can_create(_: &User) -> bool {
        false
    }
    fn can_update(_: &User, _: &User) -> bool {
        false
    }
    fn can_delete(_: &User, _: &User) -> bool {
        false
    }
    async fn create(_: NameInput) -> laravel::Result<User> {
        Err(laravel::abort_with(501, "read only"))
    }
    async fn update(_: User, _: NameInput) -> laravel::Result<User> {
        Err(laravel::abort_with(501, "read only"))
    }
    async fn delete(_: User) -> laravel::Result<()> {
        Err(laravel::abort_with(501, "read only"))
    }
}

/// `Panel::check` refuses every `BROKEN` but 0.
struct Goods<const BROKEN: u8>;

impl<const BROKEN: u8> Resource for Goods<BROKEN> {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "goods";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "sản phẩm"
    }
    fn plural_label() -> &'static str {
        "Sản phẩm"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        ProductResource::table(table).action(site("row-site"))
    }
    fn form(form: Form<Product>) -> Form<Product> {
        ProductResource::form(form)
    }
    fn infolist(infolist: Infolist<Product>) -> Infolist<Product> {
        let sku = TextEntry::make(Product::sku).label("Mã");
        let infolist = infolist
            .section(
                InfolistSection::make("Hàng")
                    .link("Xem kho", |product: &Product| Some(format!("/stock/{}", product.sku)))
                    .entry(sku.clone().display(|product| Some(format!("Mã {}", product.name))))
                    .entry(
                        MoneyEntry::make(Product::price)
                            .label("Giá")
                            .color(|product: &Product, _| (product.price > 0).then_some(Color::Danger)),
                    ),
            )
            .section(
                InfolistSection::related(Product::owner_id, User::name)
                    .title("Người bán")
                    .aside()
                    .lead(|owner: &User| Some(owner.role.clone()))
                    .link("Mở hồ sơ", |owner: &User| {
                        Some(format!("/admin/people/{}", owner.id))
                    })
                    .entry(
                        TextEntry::make(User::email)
                            .label("Email")
                            .display(|owner| Some(format!("{}…", owner.email.chars().next()?))),
                    )
                    .entry(BadgeEntry::make(User::role).option("staff", "Nhân viên", Color::Info))
                    .entry(DateEntry::make(User::created_at).label("Từ"))
                    .entry(
                        MoneyEntry::make(User::id)
                            .label("Còn nợ")
                            .color(|_, _| Some(Color::Danger)),
                    ),
            )
            .section(
                InfolistSection::related(Product::owner_id, User::name)
                    .title("Quyền của người bán")
                    .link("Sai", |_: &User| Some("https://example.com".to_owned()))
                    .entry(BooleanEntry::make(User::is_locked).label("Khoá")),
            )
            // The open record itself, read again through its resource: titles of its own links work there too.
            .section(
                InfolistSection::related(Product::id, Product::name)
                    .title("Bản sao")
                    .lead_related(Product::owner_id, User::name)
                    .entry(TextEntry::make(Product::category_id).relationship(common::Category::name)),
            )
            .section(
                InfolistSection::related(Product::id, Product::name)
                    .title("Cột bị che")
                    .lead_related(Product::owner_id, User::email)
                    .entry(NumberEntry::make(Product::price)),
            )
            .facts([
                Fact::make(BooleanEntry::make(Product::visible).label("Hiện")),
                Fact::make(DateEntry::make(Product::created_at).label("Tạo")),
                Fact::related(Product::owner_id, NumberEntry::make(User::id).label("Số của người bán"))
                    .note(|owner: &User, _| Some(CellNote::new(owner.name.clone()).color(Color::Warning))),
                Fact::related(Product::owner_id, TextEntry::make(User::name).label("Người bán")).into(),
            ]);
        match BROKEN {
            1 => infolist.entry(sku),
            2 => infolist.entry(
                TextEntry::make(Product::category_id)
                    .relationship(common::Category::name)
                    .display(|_| None),
            ),
            3 => infolist.section(
                InfolistSection::make("Sai")
                    .lead(|_| None)
                    .entry(NumberEntry::make(Product::id)),
            ),
            4 => infolist
                .section(InfolistSection::related(Product::owner_id, User::name).entry(ImageEntry::make(User::name))),
            _ => infolist,
        }
    }
    fn header_actions() -> Vec<ResourceAction<Product, User>> {
        let plain = Action::make("plain", "Không khai").can_run(|_: &User, _: &Product| true);
        vec![
            site("site"),
            match BROKEN {
                5 => plain.external_url().into(),
                // Without `.external_url()` an address of another site is dropped, as before.
                _ => plain.url(|product| Some(product.sku.clone())).into(),
            },
        ]
    }
    fn query(_: &User) -> Builder<Product> {
        Product::query()
    }
    fn can_view_any(_: &User) -> bool {
        true
    }
    fn can_view(_: &User, _: &Product) -> bool {
        true
    }
    fn can_create(_: &User) -> bool {
        false
    }
    fn can_update(_: &User, _: &Product) -> bool {
        false
    }
    fn can_delete(_: &User, _: &Product) -> bool {
        false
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

/// Opens the address in `sku`.
fn site(name: &str) -> ResourceAction<Product, User> {
    Action::make(name, "Mở trang ngoài")
        .can_run(|_: &User, _: &Product| true)
        .url(|product| Some(product.sku.clone()))
        .external_url()
        .into()
}

fn panel<const BROKEN: u8>() -> Panel<User> {
    Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<Goods<BROKEN>>()
        .resource::<CategoryResource>()
}

fn app() -> Application {
    let provider =
        tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| panel::<0>().resource::<People>());
    common::configure_with(provider).create()
}

async fn json(app: &Application, user: &User, path: &str) -> Value {
    let response = app.get(path).acting_as(user).await;
    response.assert_ok();
    response.json()
}

async fn record(app: &Application, user: &User, open: &Product) -> Value {
    let record = json(app, user, &format!("/admin/_infolist/goods/{}", open.id)).await;
    assert_schema("InfolistRecord", &record);
    record
}

fn keys(value: &Value) -> Vec<&str> {
    let mut keys: Vec<&str> = value.as_object().unwrap().keys().map(String::as_str).collect();
    keys.sort_unstable();
    keys
}

#[laravel::test(app = app)]
async fn a_section_and_a_fact_show_the_related_record(app: Application) {
    let (admin, seller) = (user("admin").await, user("staff").await);
    let kind = category("Bánh kem").await;
    let open = product("Bánh dâu", "RAW-SKU", &kind, Some(&seller), true).await;

    let page = json(&app, &admin, &format!("/admin/_schema?page=goods/{}", open.id)).await;
    assert_schema("Page", &page);
    let sections = &page["infolist"]["sections"];
    assert_eq!(
        (&sections[1]["name"], &sections[1]["link"]),
        (&json!("s2"), &json!("Mở hồ sơ"))
    );

    let found = record(&app, &admin, &open).await;
    let data = &found["data"];
    assert_eq!(data["owner_id.User.role"], "staff");
    assert_eq!(data["owner_id.User.is_locked"], false);
    assert_eq!(data["owner_id.User.id"], seller.id);
    assert_eq!(data["owner_id.User.name"], seller.name.as_str());
    assert!(data["owner_id.User.created_at"].is_string());
    assert_eq!(data["id.Product.category.name"], "Bánh kem");
    assert_eq!(
        found["_sections"]["s2"],
        json!({
            "lead": { "name": seller.name, "sub": "staff" },
            "url": format!("/admin/people/{}", seller.id),
        })
    );
    // The second line comes from the seller; never from a column that the table of that resource masks.
    assert_eq!(
        found["_sections"]["s4"],
        json!({ "lead": { "name": "Bánh dâu", "sub": seller.name } })
    );
    assert_eq!(found["_sections"]["s5"], json!({ "lead": { "name": "Bánh dâu" } }));
    // An address of another site is no link of a section.
    assert_eq!(found["_sections"]["s3"], json!({}));
    assert_eq!(found["_sections"]["s1"], json!({ "url": "/stock/RAW-SKU" }));
    assert_eq!(
        found["_notes"],
        json!({ "owner_id.User.id": { "text": seller.name, "color": "warning" } })
    );
    assert_eq!(
        found["_colors"],
        json!({ "price": "danger", "owner_id.User.id": "danger" })
    );
}

#[laravel::test(app = app)]
async fn display_sends_its_text_and_never_the_value(app: Application) {
    let (admin, seller) = (user("admin").await, user("staff").await);
    let open = product("Bánh dâu", "RAW-SKU", &category("Bánh kem").await, Some(&seller), true).await;
    let found = record(&app, &admin, &open).await;
    assert_eq!(found["data"]["sku"], "Mã Bánh dâu");
    let masked = format!("{}…", seller.email.chars().next().unwrap());
    assert_eq!(found["data"]["owner_id.User.email"], masked);
    assert!(!found.to_string().contains(&seller.email), "{found}");
}

#[laravel::test(app = app)]
async fn a_record_out_of_reach_looks_like_no_record(app: Application) {
    let (admin, staff, viewer) = (user("admin").await, user("staff").await, user("viewer").await);
    let mut locked = user("staff").await;
    laravel::model::update!(locked { is_locked: true }).await.unwrap();
    let kind = category("Bánh kem").await;
    let nobody = product("Không ai", "0", &kind, None, true).await;
    let of_staff = product("Của nhân viên", "1", &kind, Some(&staff), true).await;
    let of_locked = product("Của người bị khoá", "2", &kind, Some(&locked), true).await;
    let of_admin = product("Của quản trị", "3", &kind, Some(&admin), true).await;

    let without = record(&app, &staff, &nobody).await;
    assert_eq!(keys(&without["_sections"]), ["s1", "s4", "s5"]);
    assert_eq!(
        keys(&without["data"]),
        [
            "created_at",
            "id.Product.category.name",
            "id.Product.price",
            "price",
            "sku",
            "visible"
        ]
    );
    assert!(without.get("_notes").is_none());
    assert_eq!(without["_sections"]["s4"], json!({ "lead": { "name": "Không ai" } }));

    // `query(user)`, `can_view`, then `can_view_any` say no.
    for (reader, open, owner) in [
        (&staff, &of_locked, &locked),
        (&staff, &of_admin, &admin),
        (&viewer, &of_staff, &staff),
    ] {
        let hidden = record(&app, reader, open).await;
        assert_eq!(keys(&hidden), keys(&without));
        assert_eq!(keys(&hidden["_sections"]), ["s1", "s4", "s5"]);
        assert_eq!(keys(&hidden["data"]), keys(&without["data"]));
        assert_eq!(hidden["_colors"], without["_colors"]);
        assert_eq!(hidden["_sections"]["s4"], json!({ "lead": { "name": open.name } }));
        assert!(!hidden.to_string().contains(&owner.name), "{hidden}");
    }
    assert!(record(&app, &staff, &of_staff).await["_sections"]["s2"].is_object());
}

#[laravel::test(app = app)]
async fn one_related_record_is_loaded_once(app: Application) {
    let (admin, seller) = (user("admin").await, user("staff").await);
    let kind = category("Bánh kem").await;
    let owned = product("Có người bán", "1", &kind, Some(&seller), true).await;
    let nobody = product("Không ai", "2", &kind, None, true).await;
    let count = Arc::new(AtomicUsize::new(0));
    let counter = count.clone();
    laravel::db::listen(move |query| {
        if query.sql.contains("users") {
            counter.fetch_add(1, Ordering::SeqCst);
        }
    });
    record(&app, &admin, &nobody).await;
    let signing_in = count.swap(0, Ordering::SeqCst);
    record(&app, &admin, &owned).await;
    // Two sections and two facts read the seller together; the second line of "Bản sao" reads it as its own link.
    assert_eq!(count.load(Ordering::SeqCst), signing_in + 2);
}

#[laravel::test(app = app)]
async fn an_action_opens_another_site_only_over_https(app: Application) {
    let admin = user("admin").await;
    let kind = category("Bánh kem").await;
    let outside = product("Trang ngoài", "https://example.com/a?b=1", &kind, None, true).await;
    let page = json(&app, &admin, &format!("/admin/_schema?page=goods/{}", outside.id)).await;
    assert_schema("Page", &page);
    assert_eq!(
        page["actions"],
        json!([{
            "type": "custom", "name": "site", "label": "Mở trang ngoài", "link": true,
            "url": "https://example.com/a?b=1", "new_tab": true, "external": true,
        }])
    );

    let mut opened = Vec::new();
    for (index, address) in [
        "http://example.com",
        "javascript:alert(1)",
        "https://a:b@example.com",
        "/admin",
    ]
    .into_iter()
    .enumerate()
    {
        let refused = product(&format!("Sai {index}"), address, &kind, None, true).await;
        let page = json(&app, &admin, &format!("/admin/_schema?page=goods/{}", refused.id)).await;
        let names = page["actions"].as_array().into_iter().flatten();
        opened.extend(names.map(|action| format!("{address} {}", action["name"].as_str().unwrap())));
    }
    // A path of this site is for the action that does not declare `.external_url()`.
    assert_eq!(opened, ["/admin plain"]);

    let rows = json(&app, &admin, "/admin/_rows/goods").await;
    assert_schema("Rows", &rows);
    for row in rows["data"].as_array().unwrap() {
        let outside = row["name"] == "Trang ngoài";
        assert_eq!(row["_can"]["actions"]["row-site"], outside, "{row}");
        let url = row.get("_action_urls").map(|urls| &urls["row-site"]);
        assert_eq!(url, outside.then_some(&json!("https://example.com/a?b=1")));
    }
}

#[test]
fn wrong_related_reads_do_not_boot() {
    for (error, words) in [
        (panel::<1>().resource::<People>().check(), "`.display(..)`, so no other"),
        (
            panel::<2>().resource::<People>().check(),
            "both `.display(..)` and `.relationship(..)`",
        ),
        (
            panel::<3>().resource::<People>().check(),
            "without `InfolistSection::related(..)`",
        ),
        (panel::<4>().resource::<People>().check(), "every entry but an image"),
        (
            panel::<5>().resource::<People>().check(),
            "`.external_url()` require `.url(..)`",
        ),
        (panel::<0>().check(), "no resource for `User`"),
    ] {
        let error = error.unwrap_err().to_string();
        assert!(error.contains(words), "{error}");
    }
    panel::<0>().resource::<People>().check().unwrap();
}
