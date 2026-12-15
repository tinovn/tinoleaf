//! `GET {path}/_search`: only resources the user may list, through `query(user)`; every `href` leads to a
//! page the user may open; a long `q` is `422`, an empty one finds nothing; the bar shows on `_schema`
//! only when at least one searched resource is listed.

mod common;

use common::{
    Category, CategoryResource, EditProduct, NameInput, NewProduct, Product, ProductResource, User, assert_schema,
    category, product, user,
};
use laravel::db::Builder;
use laravel::model::Column;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

/// The shared products, searched by name and SKU.
struct SearchedProducts;

impl Resource for SearchedProducts {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "products";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        ProductResource::label()
    }
    fn plural_label() -> &'static str {
        ProductResource::plural_label()
    }
    fn table(table: Table<Product>) -> Table<Product> {
        ProductResource::table(table)
    }
    fn form(form: Form<Product>) -> Form<Product> {
        ProductResource::form(form)
    }
    fn infolist(infolist: Infolist<Product>) -> Infolist<Product> {
        ProductResource::infolist(infolist)
    }
    fn globally_searchable_columns() -> &'static [Column<Product, String>] {
        &[Product::name, Product::sku]
    }
    fn global_search_subtitle(record: &Product) -> Option<String> {
        Some(format!("Mã {}", record.sku))
    }
    fn query(user: &User) -> Builder<Product> {
        ProductResource::query(user)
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

/// The shared categories, searched by name; no infolist, so a hit opens the edit page.
struct SearchedCategories;

impl Resource for SearchedCategories {
    type Model = Category;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "categories";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        CategoryResource::label()
    }
    fn plural_label() -> &'static str {
        CategoryResource::plural_label()
    }
    fn table(table: Table<Category>) -> Table<Category> {
        CategoryResource::table(table)
    }
    fn form(form: Form<Category>) -> Form<Category> {
        CategoryResource::form(form)
    }
    fn globally_searchable_columns() -> &'static [Column<Category, String>] {
        &[Category::name]
    }
    fn query(user: &User) -> Builder<Category> {
        CategoryResource::query(user)
    }
    fn can_view_any(user: &User) -> bool {
        CategoryResource::can_view_any(user)
    }
    fn can_view(user: &User, record: &Category) -> bool {
        CategoryResource::can_view(user, record)
    }
    fn can_create(user: &User) -> bool {
        CategoryResource::can_create(user)
    }
    fn can_update(user: &User, record: &Category) -> bool {
        CategoryResource::can_update(user, record)
    }
    fn can_delete(user: &User, record: &Category) -> bool {
        CategoryResource::can_delete(user, record)
    }
    async fn create(input: NameInput) -> laravel::Result<Category> {
        CategoryResource::create(input).await
    }
    async fn update(record: Category, input: NameInput) -> laravel::Result<Category> {
        CategoryResource::update(record, input).await
    }
    async fn delete(record: Category) -> laravel::Result<()> {
        CategoryResource::delete(record).await
    }
}

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .access(common::can_use_panel)
            .global_search_placeholder("Tìm sản phẩm, danh mục")
            .resource::<SearchedProducts>()
            .resource::<SearchedCategories>()
    });
    common::configure_with(provider).create()
}

/// Products are listed by everyone but not searched; only categories are, which `viewer` may not list.
fn categories_only() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .access(common::can_use_panel)
            .resource::<ProductResource>()
            .resource::<SearchedCategories>()
    });
    common::configure_with(provider).create()
}

/// `q` is already encoded for the query string.
async fn search(app: &Application, user: &User, q: &str) -> Value {
    let response = app
        .get(format!("/admin/_search?q={q}"))
        .header("accept", "application/json")
        .acting_as(user)
        .await;
    response.assert_ok();
    let body = response.json();
    assert_schema("GlobalSearchResponse", &body);
    body
}

/// `(resource, title, href)` of each hit, in order.
fn hits(body: &Value) -> Vec<(String, String, String)> {
    body["hits"]
        .as_array()
        .unwrap()
        .iter()
        .map(|hit| {
            (
                hit["resource"].as_str().unwrap().to_owned(),
                hit["title"].as_str().unwrap().to_owned(),
                hit["href"].as_str().unwrap().to_owned(),
            )
        })
        .collect()
}

fn hit(resource: &str, title: &str, href: String) -> (String, String, String) {
    (resource.to_owned(), title.to_owned(), href)
}

#[laravel::test(app = app)]
async fn a_search_finds_only_what_the_user_may_list_and_links_to_a_page_they_may_open(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let viewer = user("viewer").await;
    let cakes = category("Bánh kem").await;
    let internal = category("Nội bộ").await;
    let strawberry = product("Bánh kem dâu", "BK-0142", &cakes, Some(&staff), true).await;
    let chocolate = product("Bánh kem socola", "BK-0023", &cakes, None, false).await;
    product("Bánh mì que", "BM-0001", &cakes, None, true).await;

    // Without accents and in lower case, as typed; the admin sees all, the view page for products (they
    // declare an infolist) and the edit page for categories (they do not).
    let body = search(&app, &admin, "banh%20kem").await;
    assert_eq!(
        hits(&body),
        vec![
            hit("products", "Bánh kem dâu", format!("/admin/products/{}", strawberry.id)),
            hit(
                "products",
                "Bánh kem socola",
                format!("/admin/products/{}", chocolate.id)
            ),
            hit("categories", "Bánh kem", format!("/admin/categories/{}/edit", cakes.id)),
        ]
    );
    assert_eq!(
        hits(&search(&app, &admin, "noi%20bo").await),
        vec![hit(
            "categories",
            "Nội bộ",
            format!("/admin/categories/{}/edit", internal.id)
        )]
    );
    assert_eq!(body["hits"][0]["subtitle"], "Mã BK-0142");
    assert_eq!(body["hits"][0]["resource_label"], "Sản phẩm");
    assert_eq!(body["hits"][0]["icon"], "cube");

    // `query(user)`: staff see their own product, and not the category the panel hides from them.
    let body = search(&app, &staff, "B%C3%A1nh%20kem").await;
    assert_eq!(
        hits(&body),
        vec![
            hit("products", "Bánh kem dâu", format!("/admin/products/{}", strawberry.id)),
            // Staff may list categories but not edit them: the hit opens the filtered list.
            hit(
                "categories",
                "Bánh kem",
                "/admin/categories?q=B%C3%A1nh%20kem".to_owned()
            ),
        ]
    );
    assert_eq!(search(&app, &staff, "noi%20bo").await, json!({ "hits": [] }));

    // The viewer may list products but not view a hidden one, nor edit: that hit opens the filtered
    // list. Categories, which the viewer may not list, are not searched.
    let body = search(&app, &viewer, "BK-0").await;
    assert_eq!(
        hits(&body),
        vec![
            hit("products", "Bánh kem dâu", format!("/admin/products/{}", strawberry.id)),
            hit("products", "Bánh kem socola", "/admin/products?q=BK-0".to_owned()),
        ]
    );
}

#[laravel::test(app = app)]
async fn a_long_query_is_refused_and_a_blank_one_finds_nothing(app: Application) {
    let admin = user("admin").await;
    let long = "a".repeat(101);
    let refused = app
        .get(format!("/admin/_search?q={long}"))
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    refused.assert_status(422);
    assert_schema("ValidationError", &refused.json());
    assert!(refused.json()["errors"]["q"].is_array(), "{}", refused.json());

    assert_eq!(search(&app, &admin, "%20%20%20").await, json!({ "hits": [] }));

    app.get("/admin/_search?q=b")
        .header("accept", "application/json")
        .await
        .assert_status(401);
    let customer = user("customer").await;
    app.get("/admin/_search?q=b")
        .header("accept", "application/json")
        .acting_as(&customer)
        .await
        .assert_status(403);
}

#[laravel::test(app = app)]
async fn one_user_gets_sixty_searches_a_minute(app: Application) {
    let admin = user("admin").await;
    for _ in 0..60 {
        search(&app, &admin, "b").await;
    }
    // The bucket refills as time passes (60 a minute), so a slow run may get one more in.
    let mut refused = None;
    for _ in 0..5 {
        let response = app
            .get("/admin/_search?q=b")
            .header("accept", "application/json")
            .acting_as(&admin)
            .await;
        if response.status().as_u16() == 429 {
            refused = Some(response);
            break;
        }
    }
    let refused = refused.expect("a 429 after 60 searches");
    refused.assert_header_present("retry-after");
    assert_schema("Error", &refused.json());
    // Another user keeps their own count.
    search(&app, &user("admin").await, "b").await;
}

#[laravel::test(app = app)]
async fn the_bar_shows_with_its_placeholder_when_a_searched_resource_is_listed(app: Application) {
    let viewer = user("viewer").await;
    let page = app.get("/admin/_schema?page=").acting_as(&viewer).await;
    page.assert_ok();
    assert_eq!(
        page.json()["global_search"],
        json!({ "placeholder": "Tìm sản phẩm, danh mục" })
    );
}

#[laravel::test(app = categories_only)]
async fn the_bar_is_left_out_when_no_searched_resource_is_listed(app: Application) {
    let viewer = user("viewer").await;
    let page = app.get("/admin/_schema?page=").acting_as(&viewer).await;
    page.assert_ok();
    assert!(page.json().get("global_search").is_none(), "{}", page.json());
    let admin = user("admin").await;
    let page = app.get("/admin/_schema?page=").acting_as(&admin).await;
    assert_eq!(page.json()["global_search"], json!({}));
}
