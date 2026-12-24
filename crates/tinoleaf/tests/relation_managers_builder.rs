//! Unit and boot-check tests for `RelationManager` builders (`has_many` and `belongs_to_many`),
//! schema v1 emission, `Resource::relations()` default, and `Panel::check()` rules.

use std::fs;
use std::path::PathBuf;

use laravel::db::Builder;
use laravel::model::{BelongsToMany, model};
use laravel::time::Timestamp;
use serde_json::Value;
use tinoleaf::prelude::*;

#[model]
pub struct Customer {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct Order {
    pub id: u64,
    pub code: String,
    pub customer_id: Option<u64>,
    pub total: i64,
    pub status: String,
    pub placed_at: Timestamp,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct Product {
    pub id: u64,
    pub category_id: u64,
    pub name: String,
    pub sku: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to_many]
    pub tags: BelongsToMany<Tag>,
}

#[model]
pub struct Tag {
    pub id: u64,
    pub name: String,
    pub slug: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct Category {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

pub struct Staff {
    pub is_admin: bool,
}

#[laravel::input]
#[validate(authenticated)]
pub struct DummyInput {
    #[validate(required)]
    pub name: String,
}

fn admin(user: &Staff) -> bool {
    user.is_admin
}

fn not_called<T>() -> laravel::Result<T> {
    Err(laravel::abort_with(501, "not called in this test"))
}

fn schema_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../schema/v1")
}

fn fixture(name: &str) -> Value {
    let text = fs::read_to_string(schema_dir().join(format!("fixtures/{name}.json"))).unwrap();
    serde_json::from_str(&text).unwrap()
}

fn assert_json_schema(def: &str, value: &Value) {
    let text = fs::read_to_string(schema_dir().join("tinoleaf.schema.json")).unwrap();
    let mut root: Value = serde_json::from_str(&text).unwrap();
    root["$ref"] = Value::from(format!("#/$defs/{def}"));
    let validator = jsonschema::draft202012::new(&root).unwrap();
    let errs: Vec<String> = validator
        .iter_errors(value)
        .map(|err| format!("{err} at {}", err.instance_path()))
        .collect();
    assert!(errs.is_empty(), "{def} schema errors: {errs:#?}\nvalue: {value}");
}

struct OrderResource;

impl Resource for OrderResource {
    type Model = Order;
    type User = Staff;
    type CreateInput = DummyInput;
    type UpdateInput = DummyInput;

    const SLUG: &'static str = "orders";
    const ICON: Icon = Icon::Clipboard;

    fn label() -> &'static str {
        "đơn hàng"
    }
    fn plural_label() -> &'static str {
        "Đơn hàng"
    }
    fn table(table: Table<Order>) -> Table<Order> {
        table
            .column(
                TextColumn::make(Order::code)
                    .label("Mã đơn")
                    .mono()
                    .searchable()
                    .sortable(),
            )
            .column(MoneyColumn::make(Order::total).label("Tổng").sortable())
    }
    fn form(form: Form<Order>) -> Form<Order> {
        form.field(TextInput::make(Order::code).label("Mã đơn").required())
    }
    fn query(_user: &Staff) -> Builder<Order> {
        Order::query()
    }
    fn can_view_any(user: &Staff) -> bool {
        user.is_admin
    }
    fn can_view(user: &Staff, _record: &Order) -> bool {
        user.is_admin
    }
    fn can_create(user: &Staff) -> bool {
        user.is_admin
    }
    fn can_update(user: &Staff, _record: &Order) -> bool {
        user.is_admin
    }
    fn can_delete(user: &Staff, _record: &Order) -> bool {
        user.is_admin
    }
    async fn create(_input: DummyInput) -> laravel::Result<Order> {
        not_called()
    }
    async fn update(_record: Order, _input: DummyInput) -> laravel::Result<Order> {
        not_called()
    }
    async fn delete(_record: Order) -> laravel::Result<()> {
        not_called()
    }
}

struct TagResource;

impl Resource for TagResource {
    type Model = Tag;
    type User = Staff;
    type CreateInput = DummyInput;
    type UpdateInput = DummyInput;

    const SLUG: &'static str = "tags";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "nhãn"
    }
    fn plural_label() -> &'static str {
        "Nhãn"
    }
    fn table(table: Table<Tag>) -> Table<Tag> {
        table
            .column(TextColumn::make(Tag::name).label("Tên nhãn").searchable().sortable())
            .column(TextColumn::make(Tag::slug).label("Định danh").mono())
            .default_sort(Tag::name, SortDirection::Asc)
            .empty_state("Chưa gắn nhãn nào", Some("Bấm Thêm nhãn để gắn nhãn cho sản phẩm này."))
    }
    fn form(form: Form<Tag>) -> Form<Tag> {
        form.field(TextInput::make(Tag::name).label("Tên nhãn").required())
    }
    fn query(_user: &Staff) -> Builder<Tag> {
        Tag::query()
    }
    fn can_view_any(user: &Staff) -> bool {
        user.is_admin
    }
    fn can_view(user: &Staff, _record: &Tag) -> bool {
        user.is_admin
    }
    fn can_create(user: &Staff) -> bool {
        user.is_admin
    }
    fn can_update(user: &Staff, _record: &Tag) -> bool {
        user.is_admin
    }
    fn can_delete(user: &Staff, _record: &Tag) -> bool {
        user.is_admin
    }
    async fn create(_input: DummyInput) -> laravel::Result<Tag> {
        not_called()
    }
    async fn update(_record: Tag, _input: DummyInput) -> laravel::Result<Tag> {
        not_called()
    }
    async fn delete(_record: Tag) -> laravel::Result<()> {
        not_called()
    }
}

struct ProductResource;

impl Resource for ProductResource {
    type Model = Product;
    type User = Staff;
    type CreateInput = DummyInput;
    type UpdateInput = DummyInput;

    const SLUG: &'static str = "products";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "sản phẩm"
    }
    fn plural_label() -> &'static str {
        "Sản phẩm"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        table.column(TextColumn::make(Product::name).label("Tên sản phẩm").searchable())
    }
    fn form(form: Form<Product>) -> Form<Product> {
        form.field(TextInput::make(Product::name).label("Tên sản phẩm").required())
    }
    fn query(_user: &Staff) -> Builder<Product> {
        Product::query()
    }
    fn can_view_any(user: &Staff) -> bool {
        user.is_admin
    }
    fn can_view(user: &Staff, _record: &Product) -> bool {
        user.is_admin
    }
    fn can_create(user: &Staff) -> bool {
        user.is_admin
    }
    fn can_update(user: &Staff, _record: &Product) -> bool {
        user.is_admin
    }
    fn can_delete(user: &Staff, _record: &Product) -> bool {
        user.is_admin
    }
    async fn create(_input: DummyInput) -> laravel::Result<Product> {
        not_called()
    }
    async fn update(_record: Product, _input: DummyInput) -> laravel::Result<Product> {
        not_called()
    }
    async fn delete(_record: Product) -> laravel::Result<()> {
        not_called()
    }

    fn relations() -> Vec<RelationManager<Product, Staff>> {
        vec![
            RelationManager::belongs_to_many::<TagResource, _>("tags", Product::tags, Tag::name)
                .title("Nhãn sản phẩm")
                .into(),
        ]
    }
}

struct CustomerResource;

impl Resource for CustomerResource {
    type Model = Customer;
    type User = Staff;
    type CreateInput = DummyInput;
    type UpdateInput = DummyInput;

    const SLUG: &'static str = "customers";
    const ICON: Icon = Icon::Users;

    fn label() -> &'static str {
        "khách hàng"
    }
    fn plural_label() -> &'static str {
        "Khách hàng"
    }
    fn table(table: Table<Customer>) -> Table<Customer> {
        table.column(TextColumn::make(Customer::name).label("Họ và tên"))
    }
    fn form(form: Form<Customer>) -> Form<Customer> {
        form.field(TextInput::make(Customer::name).label("Họ và tên").required())
    }
    fn query(_user: &Staff) -> Builder<Customer> {
        Customer::query()
    }
    fn can_view_any(user: &Staff) -> bool {
        user.is_admin
    }
    fn can_view(user: &Staff, _record: &Customer) -> bool {
        user.is_admin
    }
    fn can_create(user: &Staff) -> bool {
        user.is_admin
    }
    fn can_update(user: &Staff, _record: &Customer) -> bool {
        user.is_admin
    }
    fn can_delete(user: &Staff, _record: &Customer) -> bool {
        user.is_admin
    }
    async fn create(_input: DummyInput) -> laravel::Result<Customer> {
        not_called()
    }
    async fn update(_record: Customer, _input: DummyInput) -> laravel::Result<Customer> {
        not_called()
    }
    async fn delete(_record: Customer) -> laravel::Result<()> {
        not_called()
    }

    fn relations() -> Vec<RelationManager<Customer, Staff>> {
        vec![
            RelationManager::has_many::<OrderResource>("orders", Order::customer_id)
                .title("Đơn hàng của khách")
                .icon(Icon::Clipboard)
                .table(|t| {
                    t.column(
                        TextColumn::make(Order::code)
                            .label("Mã đơn")
                            .mono()
                            .searchable()
                            .sortable(),
                    )
                    .column(MoneyColumn::make(Order::total).label("Tổng").sortable())
                    .column(
                        BadgeColumn::make(Order::status)
                            .label("Trạng thái")
                            .option("new", "Chờ xử lý", Color::Warning)
                            .option("paid", "Đã thanh toán", Color::Success)
                            .option("cancel", "Đã huỷ", Color::Danger),
                    )
                    .column(DateColumn::make(Order::placed_at).label("Đặt lúc").sortable())
                    .action(ViewAction)
                    .action(EditAction)
                    .action(DeleteAction)
                    .default_sort(Order::placed_at, SortDirection::Desc)
                })
                .form(|f| {
                    f.columns(2).section(
                        Section::make("Thông tin đơn hàng")
                            .field(TextInput::make(Order::code).label("Mã đơn").required().mono())
                            .field(MoneyInput::make(Order::total).label("Tổng").required().min(0)),
                    )
                })
                .into(),
        ]
    }
}

struct CategoryResource;

impl Resource for CategoryResource {
    type Model = Category;
    type User = Staff;
    type CreateInput = DummyInput;
    type UpdateInput = DummyInput;

    const SLUG: &'static str = "categories";
    const ICON: Icon = Icon::Layers;

    fn label() -> &'static str {
        "danh mục"
    }
    fn plural_label() -> &'static str {
        "Danh mục"
    }
    fn table(table: Table<Category>) -> Table<Category> {
        table.column(TextColumn::make(Category::name).label("Tên danh mục"))
    }
    fn form(form: Form<Category>) -> Form<Category> {
        form.field(TextInput::make(Category::name).label("Tên danh mục").required())
    }
    fn query(_user: &Staff) -> Builder<Category> {
        Category::query()
    }
    fn can_view_any(user: &Staff) -> bool {
        user.is_admin
    }
    fn can_view(user: &Staff, _record: &Category) -> bool {
        user.is_admin
    }
    fn can_create(user: &Staff) -> bool {
        user.is_admin
    }
    fn can_update(user: &Staff, _record: &Category) -> bool {
        user.is_admin
    }
    fn can_delete(user: &Staff, _record: &Category) -> bool {
        user.is_admin
    }
    async fn create(_input: DummyInput) -> laravel::Result<Category> {
        not_called()
    }
    async fn update(_record: Category, _input: DummyInput) -> laravel::Result<Category> {
        not_called()
    }
    async fn delete(_record: Category) -> laravel::Result<()> {
        not_called()
    }

    fn relations() -> Vec<RelationManager<Category, Staff>> {
        // Non-nullable foreign key (`Column<Product, u64>`) + allow_on_view().
        vec![
            RelationManager::has_many::<ProductResource>("products", Product::category_id)
                .title("Sản phẩm trong danh mục")
                .allow_on_view()
                .into(),
        ]
    }
}

macro_rules! bad_customer {
    ($name:ident, $slug:literal, $rels:expr) => {
        struct $name;

        impl Resource for $name {
            type Model = Customer;
            type User = Staff;
            type CreateInput = DummyInput;
            type UpdateInput = DummyInput;
            const SLUG: &'static str = $slug;
            const ICON: Icon = Icon::Users;

            fn label() -> &'static str {
                "khách hàng"
            }
            fn plural_label() -> &'static str {
                "Khách hàng"
            }
            fn table(table: Table<Customer>) -> Table<Customer> {
                table.column(TextColumn::make(Customer::name).label("Họ và tên"))
            }
            fn form(form: Form<Customer>) -> Form<Customer> {
                form.field(TextInput::make(Customer::name).label("Họ và tên").required())
            }
            fn query(_user: &Staff) -> Builder<Customer> {
                Customer::query()
            }
            fn can_view_any(user: &Staff) -> bool {
                user.is_admin
            }
            fn can_view(user: &Staff, _record: &Customer) -> bool {
                user.is_admin
            }
            fn can_create(user: &Staff) -> bool {
                user.is_admin
            }
            fn can_update(user: &Staff, _record: &Customer) -> bool {
                user.is_admin
            }
            fn can_delete(user: &Staff, _record: &Customer) -> bool {
                user.is_admin
            }
            async fn create(_input: DummyInput) -> laravel::Result<Customer> {
                not_called()
            }
            async fn update(_record: Customer, _input: DummyInput) -> laravel::Result<Customer> {
                not_called()
            }
            async fn delete(_record: Customer) -> laravel::Result<()> {
                not_called()
            }
            fn relations() -> Vec<RelationManager<Customer, Staff>> {
                $rels
            }
        }
    };
}

bad_customer!(
    CustomerBadSlug,
    "customers-bad-slug",
    vec![RelationManager::has_many::<OrderResource>("Customer_Orders", Order::customer_id).into()]
);

bad_customer!(
    CustomerDupName,
    "customers-dup-name",
    vec![
        RelationManager::has_many::<OrderResource>("orders", Order::customer_id).into(),
        RelationManager::has_many::<OrderResource>("orders", Order::customer_id).into(),
    ]
);

bad_customer!(
    CustomerEmptyTitle,
    "customers-empty-title",
    vec![
        RelationManager::has_many::<OrderResource>("orders", Order::customer_id)
            .title("   ")
            .into(),
    ]
);

bad_customer!(
    CustomerFormIncludesFk,
    "customers-fk-in-form",
    vec![
        RelationManager::has_many::<OrderResource>("orders", Order::customer_id)
            .form(|f| {
                f.field(TextInput::make(Order::code).required())
                    .field(Select::make(Order::customer_id).relationship(Customer::name))
            })
            .into(),
    ]
);

bad_customer!(
    CustomerEmptyTable,
    "customers-empty-table",
    vec![
        RelationManager::has_many::<OrderResource>("orders", Order::customer_id)
            .table(|t| t)
            .into(),
    ]
);

#[test]
fn has_many_schema_matches_customer_relations_fixture() {
    let relations = CustomerResource::relations();
    assert_eq!(relations.len(), 1);
    let rel = &relations[0];
    assert_eq!(rel.name(), "orders");
    assert_eq!(rel.kind(), Some(RelationKind::HasMany));
    assert_eq!(rel.title(), "Đơn hàng của khách");
    assert_eq!(rel.icon(), Some(Icon::Clipboard));
    assert!(!rel.allow_on_view());

    let emitted = serde_json::to_value(rel.schema(RelationCan {
        create: true,
        attach: false,
        detach: false,
    }))
    .unwrap();
    assert_json_schema("RelationManager", &emitted);
    assert_eq!(emitted, fixture("page.shop-customer-relations")["relations"][0]);
}

#[test]
fn belongs_to_many_schema_matches_product_tags_fixture() {
    let relations = ProductResource::relations();
    assert_eq!(relations.len(), 1);
    let rel = &relations[0];
    assert_eq!(rel.name(), "tags");
    assert_eq!(rel.kind(), Some(RelationKind::BelongsToMany));
    assert_eq!(rel.title(), "Nhãn sản phẩm");
    assert_eq!(rel.icon(), Some(Icon::Tag));
    assert!(!rel.allow_on_view());

    let emitted = serde_json::to_value(rel.schema(RelationCan {
        create: false,
        attach: true,
        detach: true,
    }))
    .unwrap();
    assert_json_schema("RelationManager", &emitted);
    assert_eq!(emitted, fixture("page.shop-product-tags")["relations"][0]);
}

#[test]
fn resource_relations_defaults_and_allow_on_view() {
    assert!(OrderResource::relations().is_empty());

    let cat_relations = CategoryResource::relations();
    assert_eq!(cat_relations.len(), 1);
    assert!(cat_relations[0].allow_on_view());
    assert_eq!(cat_relations[0].icon(), Some(Icon::Cube));
    let schema = cat_relations[0].schema(RelationCan::default()).unwrap();
    assert!(schema.form.is_none());
    assert_eq!(schema.table.columns.len(), 1);

    let default_title: RelationManager<Customer, Staff> =
        RelationManager::has_many::<OrderResource>("orders", Order::customer_id).into();
    assert_eq!(default_title.title(), "Đơn hàng");
    assert_eq!(default_title.icon(), Some(Icon::Clipboard));
}

#[test]
fn panel_check_accepts_valid_relations_and_rejects_invalid_ones() {
    Panel::make("admin")
        .access(admin)
        .resource::<CustomerResource>()
        .resource::<OrderResource>()
        .resource::<CategoryResource>()
        .resource::<ProductResource>()
        .resource::<TagResource>()
        .check()
        .expect("valid panel with has_many and belongs_to_many passes check");

    // Child resource missing from panel.
    let missing_child = Panel::make("admin")
        .access(admin)
        .resource::<CustomerResource>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        missing_child.contains("not registered in this panel") && missing_child.contains(".resource::<..>()"),
        "{missing_child}"
    );

    let missing_tag = Panel::make("admin")
        .access(admin)
        .resource::<ProductResource>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        missing_tag.contains("tags") && missing_tag.contains("not registered in this panel"),
        "{missing_tag}"
    );

    // Invalid relation slug.
    let bad_slug = Panel::make("admin")
        .access(admin)
        .resource::<CustomerBadSlug>()
        .resource::<OrderResource>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(bad_slug.contains("must be a slug"), "{bad_slug}");

    // Duplicate relation name on the same parent.
    let dup_name = Panel::make("admin")
        .access(admin)
        .resource::<CustomerDupName>()
        .resource::<OrderResource>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        dup_name.contains("two relation managers use the name `orders`"),
        "{dup_name}"
    );

    // Empty title.
    let empty_title = Panel::make("admin")
        .access(admin)
        .resource::<CustomerEmptyTitle>()
        .resource::<OrderResource>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(empty_title.contains("title cannot be empty"), "{empty_title}");

    // has_many form includes parent foreign-key column.
    let fk_in_form = Panel::make("admin")
        .access(admin)
        .resource::<CustomerFormIncludesFk>()
        .resource::<OrderResource>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(
        fk_in_form.contains("must not include the parent foreign-key column `customer_id`"),
        "{fk_in_form}"
    );

    // Relation table has 0 columns.
    let empty_table = Panel::make("admin")
        .access(admin)
        .resource::<CustomerEmptyTable>()
        .resource::<OrderResource>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(empty_table.contains("table has no column"), "{empty_table}");
}
