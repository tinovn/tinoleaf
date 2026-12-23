//! Links to other sites (`TextColumn::external_url`, `TextEntry::external_url`, `schema/v1` 1.23).

mod common;

use common::{
    CategoryResource, EditProduct, NewProduct, Product, ProductResource, User, assert_schema, category, product, user,
};
use laravel::db::Builder;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

struct Posts<const BROKEN: bool>;

impl<const BROKEN: bool> Resource for Posts<BROKEN> {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "posts";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "bài viết"
    }
    fn plural_label() -> &'static str {
        "Bài viết"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        let address = TextColumn::make(Product::sku).label("Địa chỉ").external_url();
        table
            .column(match BROKEN {
                true => address,
                false => address.url(|post: &Product| Some(post.sku.clone())),
            })
            // Without `.external_url()` an address of another site is dropped, as before.
            .column(TextColumn::make(Product::name).url(|post: &Product| Some(post.sku.clone())))
            .action(ViewAction)
            .export_csv(CsvExport::make().can_export(|_: &User| true))
    }
    fn form(form: Form<Product>) -> Form<Product> {
        ProductResource::form(form)
    }
    fn infolist(infolist: Infolist<Product>) -> Infolist<Product> {
        infolist.entry(
            TextEntry::make(Product::name)
                .url(|post: &Product| Some(post.sku.clone()))
                .external_url_with_http(),
        )
    }
    fn query(_: &User) -> Builder<Product> {
        Product::query()
    }
    fn can_view_any(user: &User) -> bool {
        ProductResource::can_view_any(user)
    }
    fn can_view(user: &User, record: &Product) -> bool {
        ProductResource::can_view(user, record)
    }
    fn can_create(user: &User) -> bool {
        ProductResource::can_create(user)
    }
    fn can_update(user: &User, record: &Product) -> bool {
        ProductResource::can_update(user, record)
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

fn panel<const BROKEN: bool>() -> Panel<User> {
    Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<Posts<BROKEN>>()
        .resource::<CategoryResource>()
}

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(panel::<false>);
    common::configure_with(provider).create()
}

#[laravel::test(app = app)]
async fn only_complete_https_addresses_reach_the_browser(app: Application) {
    let admin = user("admin").await;
    let get = async |path: &str| {
        let response = app.get(path).acting_as(&admin).await;
        response.assert_ok();
        response.json()
    };
    let kind = category("Tin").await;
    let good = "https://example.com/bai-viet?id=1";
    let post = product("Bài tốt", good, &kind, None, true).await;
    let plain = product("Bài http", "http://example.com/a", &kind, None, true).await;
    let secret = product("Bài lộ", "https://user:pass@example.com", &kind, None, true).await;
    for bad in ["javascript:alert(1)", "/admin", "https://", "bài"] {
        product(bad, bad, &kind, None, true).await;
    }

    let page = get("/admin/_schema?page=posts").await;
    assert_schema("Page", &page);
    assert_eq!(page["table"]["columns"][0]["link"], "external");
    let rows = get("/admin/_rows/posts").await;
    assert_schema("Rows", &rows);
    for row in rows["data"].as_array().unwrap() {
        let expected = match row["sku"].as_str().unwrap() {
            "/admin" => json!({ "name": "/admin" }),
            sku if sku == good => json!({ "sku": good }),
            _ => Value::Null,
        };
        assert_eq!(row["_urls"], expected, "{row}");
    }

    for (record, expected) in [
        (&post, json!({ "name": good })),
        (&plain, json!({ "name": "http://example.com/a" })),
        (&secret, Value::Null),
    ] {
        let info = get(&format!("/admin/_infolist/posts/{}", record.id)).await;
        assert_schema("InfolistRecord", &info);
        assert_eq!(info["_urls"], expected);
    }

    let csv = app.get("/admin/_export/posts").acting_as(&admin).await;
    csv.assert_ok();
    assert!(csv.text().contains(good), "the file keeps the whole address");
}

#[test]
fn an_external_link_needs_an_address() {
    let error = panel::<true>().check().unwrap_err().to_string();
    assert!(error.contains(".external_url()"), "{error}");
}
