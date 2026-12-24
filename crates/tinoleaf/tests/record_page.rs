//! The view page above and around the entries (`schema/v1` 1.23): icon tile, status, second line and facts of the
//! record, relations as short lists or tabs, and records of the same group.

mod common;

use common::{
    CategoryResource, EditProduct, NewProduct, Product, ProductResource, User, assert_schema, category, product, user,
};
use laravel::db::Builder;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

/// `Panel::check` refuses `BROKEN` 1 (two facts), 2 (a JSON fact), 3 (a compact list that writes), 4 (a preview of no
/// rows) and 5 (a preview without tabs).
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
        ProductResource::table(table)
    }
    fn form(form: Form<Product>) -> Form<Product> {
        ProductResource::form(form)
    }
    fn infolist(infolist: Infolist<Product>) -> Infolist<Product> {
        let price = Fact::make(MoneyEntry::make(Product::price).label("Giá")).note(|product: &Product, _| {
            (product.price == 0).then(|| CellNote::new("chưa có giá").color(Color::Danger))
        });
        let shown =
            Fact::make(BooleanEntry::make(Product::visible).label("Hiện")).note(|_, _| Some(CellNote::new(" ")));
        let made = Fact::make(DateEntry::make(Product::created_at).label("Tạo"));
        let infolist = infolist
            .entry(TextEntry::make(Product::sku).label("Mã"))
            .tile(|product: &Product, _| product.visible.then_some((Icon::Cube, Hue::Blue)))
            .badge(BadgeEntry::make(Product::sku).option("A", "Loại A", Color::Success))
            .subtitle(|product: &Product| product.visible.then(|| format!("mã {}", product.sku)))
            .facts(match BROKEN {
                1 => vec![price, shown],
                2 => vec![price, shown, Fact::make(JsonEntry::make(Product::name))],
                _ => vec![price, shown, made],
            })
            .hide_empty();
        if BROKEN == 5 {
            infolist
        } else {
            infolist.relation_tabs()
        }
    }
    fn relations() -> Vec<RelationManager<Product, User>> {
        let mut relations: Vec<RelationManager<Product, User>> = vec![
            RelationManager::siblings::<Self>("same-category", Product::category_id, Product::category_id)
                .title("Cùng danh mục")
                .compact_aside()
                .into(),
            RelationManager::siblings::<Self>("same-owner", Product::owner_id, Product::owner_id)
                .table(|table| {
                    table
                        .column(TextColumn::make(Product::name).label("Tên"))
                        .filter(TernaryFilter::make(Product::visible).label("Hiện").default(true))
                })
                .preview(if BROKEN == 4 { 0 } else { 2 })
                .into(),
            // The other side is of another model, so no record is the open one: ids do not mix.
            RelationManager::siblings::<CategoryResource>("categories", Product::category_id, common::Category::id)
                .compact()
                .into(),
        ];
        if BROKEN == 3 {
            relations.push(
                RelationManager::has_many::<Self>("writes", Product::owner_id)
                    .compact()
                    .allow_on_view()
                    .into(),
            );
        }
        relations
    }
    fn query(user: &User) -> Builder<Product> {
        ProductResource::query(user)
    }
    fn can_view_any(user: &User) -> bool {
        ProductResource::can_view_any(user)
    }
    fn can_view(_: &User, _: &Product) -> bool {
        true
    }
    fn can_create(user: &User) -> bool {
        ProductResource::can_create(user)
    }
    fn can_update(_: &User, _: &Product) -> bool {
        true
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

fn panel<const BROKEN: u8>() -> Panel<User> {
    Panel::make("admin")
        .access(common::can_use_panel)
        .empty_entry_text("Chưa có")
        .flush_tabs()
        .resource::<Goods<BROKEN>>()
        .resource::<CategoryResource>()
}

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(panel::<0>);
    common::configure_with(provider).create()
}

async fn json(app: &Application, user: &User, path: &str) -> Value {
    let response = app.get(path).acting_as(user).await;
    response.assert_ok();
    response.json()
}

/// The names in the relation `name` of `open`, sorted.
async fn related(app: &Application, user: &User, open: &Product, name: &str) -> Vec<String> {
    let rows = json(app, user, &format!("/admin/_relations/goods/{}/{name}/_rows", open.id)).await;
    assert_schema("Rows", &rows);
    let mut names: Vec<String> = rows["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["name"].as_str().unwrap().to_owned())
        .collect();
    names.sort();
    names
}

#[laravel::test(app = app)]
async fn the_record_carries_its_tile_second_line_and_notes(app: Application) {
    let admin = user("admin").await;
    let kind = category("Bánh kem").await;
    let shown = product("Bánh", "A", &kind, None, true).await;
    let mut hidden = product("Bánh ẩn", "B", &kind, None, false).await;
    laravel::model::update!(hidden { price: 0 }).await.unwrap();

    let page = json(&app, &admin, &format!("/admin/_schema?page=goods/{}", shown.id)).await;
    assert_schema("Page", &page);
    assert_eq!(page["panel"]["empty_entry_text"], "Chưa có");
    assert_eq!(page["panel"]["flush_tabs"], true);
    let infolist = &page["infolist"];
    assert_eq!(infolist["badge"]["options"][0]["label"], "Loại A");
    assert_eq!(infolist["facts"].as_array().unwrap().len(), 3);
    assert_eq!(
        (&infolist["hide_empty"], &infolist["relation_tabs"]),
        (&json!(true), &json!(true))
    );

    let record = json(&app, &admin, &format!("/admin/_infolist/goods/{}", shown.id)).await;
    assert_schema("InfolistRecord", &record);
    assert_eq!(record["_tile"], json!({ "icon": "cube", "hue": "blue" }));
    assert_eq!(record["_subtitle"], "mã A");
    assert_eq!(record["data"]["price"], 100_000);
    assert!(record.get("_notes").is_none(), "a blank note is no note: {record}");

    let record = json(&app, &admin, &format!("/admin/_infolist/goods/{}", hidden.id)).await;
    assert_schema("InfolistRecord", &record);
    assert!(record.get("_tile").is_none() && record.get("_subtitle").is_none());
    assert_eq!(
        record["_notes"],
        json!({ "price": { "text": "chưa có giá", "color": "danger" } })
    );
}

#[laravel::test(app = app)]
async fn siblings_share_a_column_without_the_open_record_and_are_view_only(app: Application) {
    let (admin, staff) = (user("admin").await, user("staff").await);
    let (cakes, bread) = (category("Bánh kem").await, category("Bánh mì").await);
    let open = product("Dâu", "1", &cakes, None, true).await;
    product("Dừa", "2", &cakes, None, true).await;
    let mine = product("Sô cô la", "3", &cakes, Some(&staff), true).await;
    product("Kem", "4", &cakes, Some(&staff), true).await;
    product("Phô mai", "5", &bread, Some(&staff), true).await;

    let same = related(&app, &admin, &open, "same-category").await;
    assert_eq!(same, ["Dừa", "Kem", "Sô cô la"]);
    // The query of the listed resource still decides: staff see their own products only.
    assert_eq!(related(&app, &staff, &mine, "same-category").await, ["Kem"]);
    // Records without an owner are not a group.
    assert!(related(&app, &admin, &open, "same-owner").await.is_empty());
    assert_eq!(related(&app, &admin, &mine, "same-owner").await, ["Kem", "Phô mai"]);
    assert_eq!(related(&app, &admin, &open, "categories").await, ["Bánh kem"]);

    let page = json(&app, &admin, &format!("/admin/_schema?page=goods/{}", open.id)).await;
    let relations = page["relations"].as_array().unwrap();
    assert_eq!(
        (&relations[0]["compact"], &relations[2]["compact"]),
        (&json!("aside"), &json!("main"))
    );
    assert!(relations[1].get("compact").is_none() && relations[0].get("preview").is_none());
    assert_eq!(
        (&relations[1]["preview"], &page["relation_counts"]),
        (&json!(2), &json!(true))
    );
    assert_eq!(
        relations[0]["can"],
        json!({ "create": false, "attach": false, "detach": false })
    );
    assert!(
        relations[0]["table"].get("actions").is_none(),
        "{}",
        relations[0]["table"]
    );

    let base = format!("/admin/_relations/goods/{}/same-category/_records", open.id);
    let create = app.post(&base).header("accept", "application/json").acting_as(&admin);
    create.json(json!({ "name": "Mới" })).await.assert_status(404);
    let delete = app
        .delete(format!("{base}/{}", mine.id))
        .header("accept", "application/json");
    delete.acting_as(&admin).await.assert_status(404);
}

#[laravel::test(app = app)]
async fn one_request_counts_what_each_tab_opens_with(app: Application) {
    let (admin, staff) = (user("admin").await, user("staff").await);
    let cakes = category("Bánh kem").await;
    let open = product("Dâu", "1", &cakes, Some(&staff), true).await;
    product("Dừa", "2", &cakes, None, true).await;
    product("Kem", "3", &cakes, Some(&staff), true).await;
    // Out of the default filter of `same-owner`, and still in the category.
    product("Ẩn", "4", &cakes, Some(&staff), false).await;

    let path = format!("/admin/_relation-counts/goods/{}", open.id);
    let all = json(&app, &admin, &path).await;
    assert_schema("TabCountsResponse", &all);
    assert_eq!(
        all["counts"],
        json!({ "same-category": 3, "same-owner": 1, "categories": 1 })
    );
    // Within the user's own query, and only the relations asked for; unknown names are left out.
    let some = json(&app, &staff, &format!("{path}?relations=same-category,nope")).await;
    assert_eq!(some["counts"], json!({ "same-category": 2 }));
}

#[test]
fn wrong_record_pages_do_not_boot() {
    for (error, words) in [
        (panel::<1>().check(), "3 to 5"),
        (panel::<2>().check(), "fact `name`"),
        (panel::<3>().check(), "`.allow_on_view()`"),
        (panel::<4>().check(), "preview(0)"),
        (panel::<5>().check(), "`.relation_tabs()`"),
        (panel::<0>().empty_entry_text(" ").check(), "empty_entry_text"),
    ] {
        let error = error.unwrap_err().to_string();
        assert!(error.contains(words), "{error}");
    }
    panel::<0>().check().unwrap();
}
