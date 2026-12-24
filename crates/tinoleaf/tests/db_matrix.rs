//! Multi-database search matrix across SQLite, PostgreSQL, and MySQL:
//! 1. Vietnamese NFC (`Bánh mì Đắk Lắk`, `Sữa đặc Ông Thọ`) and NFD (`Ba\u{0301}nh mi\u{0300}`)
//!    folding on `_rows`, `_options`, `_relations`, `_export`, and `_search`.
//! 2. `LIKE` wildcard escaping (`100%` vs `1000`, `SKU_01` vs `SKU901`, `a\b` vs `ab`) across all
//!    five search surfaces.

mod common;

use std::collections::BTreeSet;

use common::{
    Category, CategoryResource, EditProduct, NameInput, NewProduct, Product, ProductResource, User, assert_schema,
    category, product, user,
};
use laravel::db::Builder;
use laravel::model::{BelongsToMany, Column, create, model, update};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::time::civil::{self, Date};
use laravel::validation::Sometimes;
use serde_json::json;
use tinoleaf::prelude::*;

const NFC_BANH_MI: &str = "Bánh mì Đắk Lắk";
const NFC_SUA_DAC: &str = "Sữa đặc Ông Thọ";
const NFD_BANH_MI: &str = "Ba\u{0301}nh mi\u{0300}";
const DISTRACTOR: &str = "Trà xanh Thái Nguyên";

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

struct MatrixProducts;

impl Resource for MatrixProducts {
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
        ProductResource::table(table).export_csv(CsvExport::make().filename("products.csv").can_export(|_: &User| true))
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
        create!(Product { ..input }).await
    }
    async fn update(mut record: Product, input: EditProduct) -> laravel::Result<Product> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: Product) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

struct MatrixCategories;

impl Resource for MatrixCategories {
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
    fn relations() -> Vec<RelationManager<Category, User>> {
        vec![RelationManager::has_many::<MatrixProducts>("products", Product::category_id).into()]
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
    fn can_update(_user: &User, _record: &Category) -> bool {
        true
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

struct MatrixCombos;

impl Resource for MatrixCombos {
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
        table.column(TextColumn::make(Combo::name).label("Tên").searchable())
    }
    fn form(form: Form<Combo>) -> Form<Combo> {
        form.field(TextInput::make(Combo::name).label("Tên"))
    }
    fn relations() -> Vec<RelationManager<Combo, User>> {
        vec![
            RelationManager::belongs_to_many::<MatrixCategories, _>("categories", Combo::categories, Category::name)
                .into(),
        ]
    }
    fn query(_user: &User) -> Builder<Combo> {
        Combo::query()
    }
    fn can_view_any(_user: &User) -> bool {
        true
    }
    fn can_view(_user: &User, _record: &Combo) -> bool {
        true
    }
    fn can_create(_user: &User) -> bool {
        true
    }
    fn can_update(_user: &User, _record: &Combo) -> bool {
        true
    }
    fn can_delete(_user: &User, _record: &Combo) -> bool {
        true
    }
    async fn create(input: NewCombo) -> laravel::Result<Combo> {
        create!(Combo { ..input }).await
    }
    async fn update(mut record: Combo, input: EditCombo) -> laravel::Result<Combo> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: Combo) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

#[model]
pub struct RelCustomer {
    pub id: u64,
    pub name: String,
    pub branch: String,
    pub parent_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct RelOrder {
    pub id: u64,
    pub code: String,
    pub shop_id: Option<u64>,
    pub customer_id: Option<u64>,
    pub total: i64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

struct MatrixCustomers;

impl Resource for MatrixCustomers {
    type Model = RelCustomer;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "matrix-customers";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "khách hàng"
    }
    fn plural_label() -> &'static str {
        "Khách hàng"
    }
    fn table(table: Table<RelCustomer>) -> Table<RelCustomer> {
        table.column(TextColumn::make(RelCustomer::name).label("Tên"))
    }
    fn form(form: Form<RelCustomer>) -> Form<RelCustomer> {
        form.field(TextInput::make(RelCustomer::name).label("Tên"))
    }
    fn query(_user: &User) -> Builder<RelCustomer> {
        RelCustomer::query()
    }
    fn can_view_any(_user: &User) -> bool {
        true
    }
    fn can_view(_user: &User, _record: &RelCustomer) -> bool {
        true
    }
    fn can_create(_user: &User) -> bool {
        true
    }
    fn can_update(_user: &User, _record: &RelCustomer) -> bool {
        true
    }
    fn can_delete(_user: &User, _record: &RelCustomer) -> bool {
        true
    }
    async fn create(input: NameInput) -> laravel::Result<RelCustomer> {
        create!(RelCustomer {
            name: input.name,
            branch: "A",
        })
        .await
    }
    async fn update(record: RelCustomer, _input: NameInput) -> laravel::Result<RelCustomer> {
        Ok(record)
    }
    async fn delete(record: RelCustomer) -> laravel::Result<()> {
        record.delete().await
    }
}

struct MatrixOrders;

impl Resource for MatrixOrders {
    type Model = RelOrder;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "matrix-orders";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "đơn hàng"
    }
    fn plural_label() -> &'static str {
        "Đơn hàng"
    }
    fn table(table: Table<RelOrder>) -> Table<RelOrder> {
        table
            .column(TextColumn::make(RelOrder::code).label("Mã đơn").searchable().sortable())
            .column(
                TextColumn::make(RelOrder::customer_id)
                    .label("Khách hàng")
                    .belongs_to(RelCustomer::name)
                    .sortable()
                    .searchable(),
            )
            .export_csv(
                CsvExport::make()
                    .filename("matrix-orders.csv")
                    .can_export(|_: &User| true),
            )
    }
    fn form(form: Form<RelOrder>) -> Form<RelOrder> {
        form.field(TextInput::make(RelOrder::code).label("Mã đơn"))
    }
    fn query(_user: &User) -> Builder<RelOrder> {
        RelOrder::query()
    }
    fn can_view_any(_user: &User) -> bool {
        true
    }
    fn can_view(_user: &User, _record: &RelOrder) -> bool {
        true
    }
    fn can_create(_user: &User) -> bool {
        true
    }
    fn can_update(_user: &User, _record: &RelOrder) -> bool {
        true
    }
    fn can_delete(_user: &User, _record: &RelOrder) -> bool {
        true
    }
    async fn create(input: NameInput) -> laravel::Result<RelOrder> {
        create!(RelOrder {
            code: input.name,
            total: 0,
        })
        .await
    }
    async fn update(record: RelOrder, _input: NameInput) -> laravel::Result<RelOrder> {
        Ok(record)
    }
    async fn delete(record: RelOrder) -> laravel::Result<()> {
        record.delete().await
    }
}

#[model(table = "adv_orders")]
pub struct MatrixAdvOrder {
    pub id: u64,
    pub code: String,
    pub branch: String,
    pub customer_id: Option<u64>,
    pub status: String,
    pub total: Option<i64>,
    pub items_count: Option<i32>,
    pub is_priority: bool,
    pub placed_at: Timestamp,
    pub delivery_date: Option<Date>,
    pub note: Option<String>,
    pub internal_secret: Option<String>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

struct MatrixAdvOrders;

impl Resource for MatrixAdvOrders {
    type Model = MatrixAdvOrder;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "matrix-adv-orders";
    const ICON: Icon = Icon::Clipboard;

    fn label() -> &'static str {
        "đơn hàng"
    }
    fn plural_label() -> &'static str {
        "Đơn hàng"
    }
    fn soft_delete_column() -> Option<Column<MatrixAdvOrder, Option<Timestamp>>> {
        Some(MatrixAdvOrder::deleted_at)
    }
    fn table(table: Table<MatrixAdvOrder>) -> Table<MatrixAdvOrder> {
        table
            .column(TextColumn::make(MatrixAdvOrder::code).label("Mã đơn").sortable())
            .column(
                TextColumn::make(MatrixAdvOrder::customer_id)
                    .label("Khách hàng")
                    .belongs_to(RelCustomer::name),
            )
            .column(
                NumberColumn::make(MatrixAdvOrder::items_count)
                    .label("Số món")
                    .sortable(),
            )
            .column(MoneyColumn::make(MatrixAdvOrder::total).label("Tổng"))
            .column(
                BadgeColumn::make(MatrixAdvOrder::status)
                    .label("Trạng thái")
                    .option("new", "Mới", Color::Warning)
                    .option("paid", "Đã thanh toán", Color::Success),
            )
            .column(ToggleColumn::make(MatrixAdvOrder::is_priority).label("Ưu tiên"))
            .column(DateColumn::make(MatrixAdvOrder::placed_at).label("Lúc đặt"))
            .column(
                DateColumn::make(MatrixAdvOrder::delivery_date)
                    .label("Ngày giao")
                    .sortable(),
            )
            .saved_views()
            .tab(TableTab::all("Tất cả").badge())
            .tab(
                TableTab::<MatrixAdvOrder, User>::make("pending", "Chờ xử lý")
                    .query(|q, _user| q.filter(MatrixAdvOrder::status.eq("new")))
                    .badge()
                    .badge_color(Color::Warning),
            )
            .tab(
                TableTab::<MatrixAdvOrder, User>::make("paid", "Đã thanh toán")
                    .query(|q, _user| q.filter(MatrixAdvOrder::status.eq("paid"))),
            )
            .filter(
                DateRangeFilter::make(MatrixAdvOrder::placed_at)
                    .label("Ngày đặt")
                    .presets(),
            )
            .advanced_filters()
            .advanced_filter_field(FilterField::text(MatrixAdvOrder::note).label("Ghi chú"))
            .default_sort(MatrixAdvOrder::code, SortDirection::Asc)
            .export_csv(
                CsvExport::make()
                    .filename("matrix-adv-orders.csv")
                    .can_export(|_: &User| true),
            )
    }
    fn form(form: Form<MatrixAdvOrder>) -> Form<MatrixAdvOrder> {
        form.field(TextInput::make(MatrixAdvOrder::code).label("Mã đơn"))
    }
    fn query(user: &User) -> Builder<MatrixAdvOrder> {
        if user.role == "staff" {
            MatrixAdvOrder::query().filter(MatrixAdvOrder::branch.eq("HCM"))
        } else {
            MatrixAdvOrder::query()
        }
    }
    fn can_view_any(_user: &User) -> bool {
        true
    }
    fn can_view(_user: &User, _record: &MatrixAdvOrder) -> bool {
        true
    }
    fn can_create(_user: &User) -> bool {
        true
    }
    fn can_update(_user: &User, _record: &MatrixAdvOrder) -> bool {
        true
    }
    fn can_delete(_user: &User, _record: &MatrixAdvOrder) -> bool {
        true
    }
    async fn create(input: NameInput) -> laravel::Result<MatrixAdvOrder> {
        create!(MatrixAdvOrder {
            code: input.name,
            branch: "HCM",
            status: "new",
            is_priority: false,
            placed_at: Timestamp::now(),
        })
        .await
    }
    async fn update(record: MatrixAdvOrder, _input: NameInput) -> laravel::Result<MatrixAdvOrder> {
        Ok(record)
    }
    async fn delete(record: MatrixAdvOrder) -> laravel::Result<()> {
        record.delete().await
    }
}

fn matrix_app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .timezone("Asia/Ho_Chi_Minh")
            .access(common::can_use_panel)
            .saved_views(SavedViews::make().can_share(|u: &User| u.role == "admin"))
            .resource::<MatrixProducts>()
            .resource::<MatrixCategories>()
            .resource::<MatrixCombos>()
            .resource::<MatrixCustomers>()
            .resource::<MatrixOrders>()
            .resource::<MatrixAdvOrders>()
    });
    common::configure_with(provider).create()
}

fn encode(text: &str) -> String {
    text.bytes()
        .map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => (byte as char).to_string(),
            _ => format!("%{byte:02X}"),
        })
        .collect()
}

fn set_of(items: &[&str]) -> BTreeSet<String> {
    items.iter().map(|s| (*s).to_owned()).collect()
}

async fn row_names(app: &Application, admin: &User, path: &str, q: &str) -> BTreeSet<String> {
    let response = app
        .get(format!("{path}?q={}", encode(q)))
        .header("accept", "application/json")
        .acting_as(admin)
        .await;
    response.assert_ok();
    assert_schema("Rows", &response.json());
    response.json()["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["name"].as_str().unwrap().to_owned())
        .collect()
}

async fn option_labels(app: &Application, admin: &User, path: &str, q: &str) -> BTreeSet<String> {
    let response = app
        .get(format!("{path}?q={}", encode(q)))
        .header("accept", "application/json")
        .acting_as(admin)
        .await;
    response.assert_ok();
    assert_schema("Options", &response.json());
    response.json()["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| item["label"].as_str().unwrap().to_owned())
        .collect()
}

async fn global_hit_titles(app: &Application, admin: &User, q: &str, resource: &str) -> BTreeSet<String> {
    let response = app
        .get(format!("/admin/_search?q={}", encode(q)))
        .header("accept", "application/json")
        .acting_as(admin)
        .await;
    response.assert_ok();
    assert_schema("GlobalSearchResponse", &response.json());
    response.json()["hits"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|hit| hit["resource"].as_str() == Some(resource))
        .map(|hit| hit["title"].as_str().unwrap().to_owned())
        .collect()
}

async fn export_first_column(app: &Application, admin: &User, q: &str) -> BTreeSet<String> {
    let response = app
        .get(format!("/admin/_export/products?q={}", encode(q)))
        .header("accept", "application/json")
        .acting_as(admin)
        .await;
    response.assert_ok();
    let body = response.text();
    let body = body.strip_prefix('\u{FEFF}').unwrap_or(&body);
    body.lines()
        .skip(1)
        .filter(|line| !line.is_empty())
        .map(|line| line.split(',').next().unwrap().trim_matches('"').to_owned())
        .collect()
}

#[laravel::test(app = matrix_app)]
async fn vietnamese_nfc_and_nfd_matrix_matches_across_all_search_surfaces(app: Application) {
    let admin = user("admin").await;
    let shelf = category(NFC_BANH_MI).await;
    category(NFC_SUA_DAC).await;
    category(NFD_BANH_MI).await;
    category(DISTRACTOR).await;

    product(NFC_BANH_MI, "BM-DL-01", &shelf, None, true).await;
    product(NFC_SUA_DAC, "SD-OT-01", &shelf, None, true).await;
    product(NFD_BANH_MI, "BM-NFD-01", &shelf, None, true).await;
    product(DISTRACTOR, "TX-TN-01", &shelf, None, true).await;

    let combo = create!(Combo { name: "Combo sáng" }).await.unwrap();

    let cases: &[(&str, &[&str])] = &[
        ("banh mi", &[NFC_BANH_MI, NFD_BANH_MI]),
        ("dak lak", &[NFC_BANH_MI]),
        ("ĐẮK", &[NFC_BANH_MI]),
        ("sua dac", &[NFC_SUA_DAC]),
        ("ong tho", &[NFC_SUA_DAC]),
    ];

    let rel_rows = format!("/admin/_relations/categories/{}/products/_rows", shelf.id);
    let attach_opts = format!("/admin/_relations/combos/{}/categories/_attach-options", combo.id);

    for &(query, expected) in cases {
        let want = set_of(expected);
        assert_eq!(
            row_names(&app, &admin, "/admin/_rows/products", query).await,
            want,
            "_rows `{query}`"
        );
        assert_eq!(
            option_labels(&app, &admin, "/admin/_options/products/category_id", query).await,
            want,
            "_options `{query}`"
        );
        assert_eq!(
            row_names(&app, &admin, &rel_rows, query).await,
            want,
            "_relations/_rows `{query}`"
        );
        assert_eq!(
            option_labels(&app, &admin, &attach_opts, query).await,
            want,
            "_relations/_attach-options `{query}`"
        );
        assert_eq!(
            export_first_column(&app, &admin, query).await,
            want,
            "_export `{query}`"
        );
        assert_eq!(
            global_hit_titles(&app, &admin, query, "products").await,
            want,
            "_search products `{query}`"
        );
        assert_eq!(
            global_hit_titles(&app, &admin, query, "categories").await,
            want,
            "_search categories `{query}`"
        );
    }
}

#[laravel::test(app = matrix_app)]
async fn like_wildcards_do_not_bleed_across_all_search_surfaces(app: Application) {
    let admin = user("admin").await;
    let shelf = category("Giảm 100%").await;
    category("Giảm 1000").await;
    category("Mã SKU_01").await;
    category("Mã SKU901").await;
    category("Đường a\\b").await;
    category("Đường ab").await;

    product("Giảm 100%", "W-100-PCT", &shelf, None, true).await;
    product("Giảm 1000", "W-1000", &shelf, None, true).await;
    product("Mã SKU_01", "SKU_01", &shelf, None, true).await;
    product("Mã SKU901", "SKU901", &shelf, None, true).await;
    product("Đường a\\b", "W-SLASH", &shelf, None, true).await;
    product("Đường ab", "W-PLAIN", &shelf, None, true).await;

    let combo = create!(Combo { name: "Combo ký tự" }).await.unwrap();

    let cases: &[(&str, &str)] = &[("100%", "Giảm 100%"), ("SKU_01", "Mã SKU_01"), ("a\\b", "Đường a\\b")];

    let rel_rows = format!("/admin/_relations/categories/{}/products/_rows", shelf.id);
    let attach_opts = format!("/admin/_relations/combos/{}/categories/_attach-options", combo.id);

    for &(query, expected) in cases {
        let want = set_of(&[expected]);
        assert_eq!(
            row_names(&app, &admin, "/admin/_rows/products", query).await,
            want,
            "_rows `{query}`"
        );
        assert_eq!(
            option_labels(&app, &admin, "/admin/_options/products/category_id", query).await,
            want,
            "_options `{query}`"
        );
        assert_eq!(
            row_names(&app, &admin, &rel_rows, query).await,
            want,
            "_relations/_rows `{query}`"
        );
        assert_eq!(
            option_labels(&app, &admin, &attach_opts, query).await,
            want,
            "_relations/_attach-options `{query}`"
        );
        assert_eq!(
            export_first_column(&app, &admin, query).await,
            want,
            "_export `{query}`"
        );
        assert_eq!(
            global_hit_titles(&app, &admin, query, "products").await,
            want,
            "_search products `{query}`"
        );
        assert_eq!(
            global_hit_titles(&app, &admin, query, "categories").await,
            want,
            "_search categories `{query}`"
        );
    }
}

#[laravel::test(app = matrix_app)]
async fn belongs_to_relation_search_and_nulls_last_sort_across_databases(app: Application) {
    let admin = user("admin").await;
    let mai = create!(RelCustomer {
        name: "Đặng Thị Mai",
        branch: "A",
    })
    .await
    .unwrap();
    let nfd_an = create!(RelCustomer {
        name: "Nguye\u{0302}\u{0303}n Văn An",
        branch: "A",
    })
    .await
    .unwrap();
    let pct = create!(RelCustomer {
        name: "Ưu đãi 100%",
        branch: "A",
    })
    .await
    .unwrap();

    create!(RelOrder {
        code: "ORD-NULL",
        customer_id: None::<u64>,
        total: 0,
    })
    .await
    .unwrap();
    create!(RelOrder {
        code: "ORD-PCT",
        customer_id: Some(pct.id),
        total: 0,
    })
    .await
    .unwrap();
    create!(RelOrder {
        code: "ORD-MAI",
        customer_id: Some(mai.id),
        total: 0,
    })
    .await
    .unwrap();
    create!(RelOrder {
        code: "ORD-AN",
        customer_id: Some(nfd_an.id),
        total: 0,
    })
    .await
    .unwrap();

    for (q, want_code) in [
        ("dang thi", "ORD-MAI"),
        ("nguyen van an", "ORD-AN"),
        ("100%", "ORD-PCT"),
    ] {
        let res = app
            .get(format!("/admin/_rows/matrix-orders?q={}", encode(q)))
            .header("accept", "application/json")
            .acting_as(&admin)
            .await;
        res.assert_ok();
        let body = res.json();
        assert_schema("Rows", &body);
        let codes: Vec<&str> = body["data"]
            .as_array()
            .unwrap()
            .iter()
            .map(|r| r["code"].as_str().unwrap())
            .collect();
        assert_eq!(codes, [want_code], "belongs_to search `{q}`");
    }

    for dir in ["asc", "desc"] {
        let res = app
            .get(format!("/admin/_rows/matrix-orders?sort=customer.name&dir={dir}"))
            .header("accept", "application/json")
            .acting_as(&admin)
            .await;
        res.assert_ok();
        let body = res.json();
        let codes: Vec<&str> = body["data"]
            .as_array()
            .unwrap()
            .iter()
            .map(|r| r["code"].as_str().unwrap())
            .collect();
        assert_eq!(codes.len(), 4);
        assert_eq!(codes[3], "ORD-NULL", "`NULL` foreign key must stay last on `{dir}`");
    }
}

#[laravel::test(app = matrix_app)]
async fn advanced_filters_and_date_range_matrix_across_databases(app: Application) {
    let staff = user("staff").await;
    let mai = create!(RelCustomer {
        name: "Đặng Thị Mai",
        branch: "HCM",
    })
    .await
    .unwrap();

    let hcm_ts = |y: i16, m: i8, d: i8, h: i8, min: i8, s: i8| {
        civil::date(y, m, d)
            .at(h, min, s, 0)
            .in_tz("Asia/Ho_Chi_Minh")
            .unwrap()
            .timestamp()
    };

    create!(MatrixAdvOrder {
        code: "M-ORD-1",
        branch: "HCM",
        customer_id: Some(mai.id),
        status: "new",
        total: Some(350_000),
        items_count: Some(2),
        is_priority: true,
        placed_at: hcm_ts(2026, 12, 5, 0, 0, 0),
        delivery_date: Some(civil::date(2026, 12, 6)),
        note: Some("Giao gấp Đắk Lắk".to_owned()),
    })
    .await
    .unwrap();

    create!(MatrixAdvOrder {
        code: "M-ORD-2",
        branch: "HCM",
        customer_id: None::<u64>,
        status: "paid",
        total: None::<i64>,
        items_count: None::<i32>,
        is_priority: false,
        placed_at: hcm_ts(2026, 12, 6, 23, 59, 59),
        delivery_date: None::<Date>,
        note: Some(String::new()),
    })
    .await
    .unwrap();

    create!(MatrixAdvOrder {
        code: "M-ORD-HN",
        branch: "HN",
        customer_id: Some(mai.id),
        status: "new",
        total: Some(350_000),
        items_count: Some(2),
        is_priority: true,
        placed_at: hcm_ts(2026, 12, 5, 12, 0, 0),
    })
    .await
    .unwrap();

    create!(MatrixAdvOrder {
        code: "M-ORD-DEL",
        branch: "HCM",
        customer_id: Some(mai.id),
        status: "new",
        total: Some(350_000),
        items_count: Some(2),
        is_priority: true,
        placed_at: hcm_ts(2026, 12, 5, 12, 0, 0),
        deleted_at: Some(Timestamp::now()),
    })
    .await
    .unwrap();

    let codes = async |query: &str| -> Vec<String> {
        let res = app
            .get(format!("/admin/_rows/matrix-adv-orders?{query}"))
            .header("accept", "application/json")
            .acting_as(&staff)
            .await;
        res.assert_ok();
        res.json()["data"]
            .as_array()
            .unwrap()
            .iter()
            .map(|r| r["code"].as_str().unwrap().to_owned())
            .collect()
    };

    // DateRangeFilter midnight boundaries in `Asia/Ho_Chi_Minh`, scoped to `HCM` live rows.
    assert_eq!(
        codes("filter[placed_at]=2026-12-05..2026-12-06").await,
        ["M-ORD-1", "M-ORD-2"]
    );

    // Vietnamese accent-insensitive `contains` + money `between` + `belongs_to` `contains`.
    let rules_all = json!({
        "match": "all",
        "rules": [
            { "field": "note", "op": "contains", "value": "dak lak" },
            { "field": "customer_id", "op": "contains", "value": "dang thi" },
            { "field": "total", "op": "between", "value": 300_000, "value_to": 400_000 }
        ]
    })
    .to_string();
    assert_eq!(codes(&format!("rules={}", encode(&rules_all))).await, ["M-ORD-1"]);

    // PostgreSQL type-safety: `is_empty` on numeric, money, date, belongs_to, and text (`""` + `NULL`).
    let rules_empty = json!({
        "match": "all",
        "rules": [
            { "field": "total", "op": "is_empty" },
            { "field": "items_count", "op": "is_empty" },
            { "field": "delivery_date", "op": "is_empty" },
            { "field": "customer_id", "op": "is_empty" },
            { "field": "note", "op": "is_empty" }
        ]
    })
    .to_string();
    assert_eq!(codes(&format!("rules={}", encode(&rules_empty))).await, ["M-ORD-2"]);

    // Broad `match: "any"` (`OR`) NEVER leaks `HN` branch or soft-deleted rows!
    let rules_any = json!({
        "match": "any",
        "rules": [
            { "field": "status", "op": "eq", "value": "new" },
            { "field": "status", "op": "eq", "value": "paid" }
        ]
    })
    .to_string();
    assert_eq!(
        codes(&format!("rules={}", encode(&rules_any))).await,
        ["M-ORD-1", "M-ORD-2"]
    );
}

#[laravel::test(app = matrix_app)]
async fn saved_views_and_tab_counts_matrix_across_databases(app: Application) {
    let admin = user("admin").await;
    let hcm_staff = user("staff").await;

    let hcm_ts = |y: i16, m: i8, d: i8| {
        civil::date(y, m, d)
            .at(9, 0, 0, 0)
            .in_tz("Asia/Ho_Chi_Minh")
            .unwrap()
            .timestamp()
    };

    // HCM branch: 1 high-value new order (350k), 1 small paid order (50k), 1 trashed high-value order (500k).
    // HN branch (outside staff scope): 1 high-value new order (420k).
    create!(MatrixAdvOrder {
        code: "SV-HCM-BIG",
        branch: "HCM",
        status: "new",
        total: Some(350_000),
        is_priority: true,
        placed_at: hcm_ts(2026, 12, 10),
    })
    .await
    .unwrap();
    create!(MatrixAdvOrder {
        code: "SV-HCM-SMALL",
        branch: "HCM",
        status: "paid",
        total: Some(50_000),
        is_priority: false,
        placed_at: hcm_ts(2026, 12, 10),
    })
    .await
    .unwrap();
    create!(MatrixAdvOrder {
        code: "SV-HCM-TRASH",
        branch: "HCM",
        status: "new",
        total: Some(500_000),
        is_priority: true,
        placed_at: hcm_ts(2026, 12, 10),
        deleted_at: Some(Timestamp::now()),
    })
    .await
    .unwrap();
    create!(MatrixAdvOrder {
        code: "SV-HN-BIG",
        branch: "HN",
        status: "new",
        total: Some(420_000),
        is_priority: true,
        placed_at: hcm_ts(2026, 12, 10),
    })
    .await
    .unwrap();

    // 1. `_tab-counts`: admin sees all live rows (all=3, pending=2); HCM staff sees only HCM live rows (all=2, pending=1).
    let admin_counts = app
        .get("/admin/_tab-counts/matrix-adv-orders")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    admin_counts.assert_ok();
    assert_schema("TabCountsResponse", &admin_counts.json());
    assert_eq!(admin_counts.json()["counts"], json!({ "all": 3, "pending": 1 + 1 }));

    let staff_counts = app
        .get("/admin/_tab-counts/matrix-adv-orders")
        .header("accept", "application/json")
        .acting_as(&hcm_staff)
        .await;
    staff_counts.assert_ok();
    assert_schema("TabCountsResponse", &staff_counts.json());
    assert_eq!(staff_counts.json()["counts"], json!({ "all": 2, "pending": 1 }));

    // 2. Admin creates a team-shared shortcut (`Tổng >= 100.000 ₫`); HCM staff reads & applies it via `_rows`
    //    and ONLY receives HCM rows (`SV-HCM-BIG`), never HN (`SV-HN-BIG`) or trashed (`SV-HCM-TRASH`) rows.
    let created = app
        .post("/admin/_views/matrix-adv-orders")
        .header("accept", "application/json")
        .header("sec-fetch-site", "same-origin")
        .acting_as(&admin)
        .json(json!({
            "name": "Đơn từ 100k",
            "is_shared": true,
            "state": {
                "tab": "all",
                "rules": {
                    "match": "all",
                    "rules": [{ "field": "total", "op": "gte", "value": 100_000 }]
                }
            }
        }))
        .await;
    created.assert_created();
    assert_schema("SavedViewItem", &created.json());

    let listed = app
        .get("/admin/_views/matrix-adv-orders")
        .header("accept", "application/json")
        .acting_as(&hcm_staff)
        .await;
    listed.assert_ok();
    assert_schema("SavedViewsListResponse", &listed.json());
    let item = &listed.json()["items"][0];
    assert_eq!(item["name"], "Đơn từ 100k");
    assert_eq!(item["is_shared"], true);
    assert_eq!(item["can_manage"], false);

    let rules_param = encode(&item["state"]["rules"].to_string());
    let applied = app
        .get(format!("/admin/_rows/matrix-adv-orders?tab=all&rules={rules_param}"))
        .header("accept", "application/json")
        .acting_as(&hcm_staff)
        .await;
    applied.assert_ok();
    let applied_json = applied.json();
    let staff_codes: Vec<&str> = applied_json["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["code"].as_str().unwrap())
        .collect();
    assert_eq!(staff_codes, ["SV-HCM-BIG"]);
}

/// PostgreSQL counts NULL as the largest value, the others as the smallest: largest first, empty cells come last on
/// all of them, in the order of the key.
#[laravel::test(app = matrix_app)]
async fn empty_cells_come_last_in_descending_order_across_databases(app: Application) {
    let staff = user("staff").await;
    let noon = civil::date(2026, 12, 5)
        .at(12, 0, 0, 0)
        .in_tz("UTC")
        .unwrap()
        .timestamp();
    for (code, count) in [("A", None), ("B", Some(2)), ("C", Some(9)), ("D", None), ("E", Some(2))] {
        create!(MatrixAdvOrder {
            code: code,
            branch: "HCM",
            status: "new",
            is_priority: false,
            items_count: count,
            delivery_date: count.map(|day| civil::date(2026, 12, day as i8)),
            placed_at: noon,
        })
        .await
        .unwrap();
    }
    for column in ["items_count", "delivery_date"] {
        let rows = app
            .get(format!("/admin/_rows/matrix-adv-orders?sort={column}&dir=desc"))
            .acting_as(&staff)
            .await
            .assert_ok()
            .json();
        let codes: Vec<&str> = rows["data"]
            .as_array()
            .unwrap()
            .iter()
            .map(|r| r["code"].as_str().unwrap())
            .collect();
        assert_eq!(codes, ["C", "E", "B", "D", "A"], "{column}");
    }
    // A column that is never empty keeps the plain order.
    let rows = app
        .get("/admin/_rows/matrix-adv-orders?sort=code&dir=desc")
        .acting_as(&staff)
        .await
        .assert_ok()
        .json();
    assert_eq!(rows["data"][0]["code"], "E");
}
