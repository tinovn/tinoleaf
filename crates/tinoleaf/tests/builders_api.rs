//! Panel, Resource, Table and Form builders: their schema equals the schema v1 fixtures of the Shop, and a
//! panel that cannot work fails `check()` with a message saying how to fix it.

use laravel::db::Builder;
use laravel::model::model;
use laravel::time::Timestamp;
use serde_json::Value;
use tinoleaf::prelude::*;
use tinoleaf::schema;

#[model]
pub struct Category {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct Product {
    pub id: u64,
    pub name: String,
    pub sku: String,
    pub category_id: u64,
    pub price: i64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

pub struct Staff {
    pub is_admin: bool,
}

#[laravel::input]
#[validate(authenticated)]
pub struct NameInput {
    #[validate(required)]
    pub name: String,
}

fn not_called<T>() -> laravel::Result<T> {
    Err(laravel::abort_with(501, "not called in this test"))
}

macro_rules! resource {
    ($resource:ident, $model:ident, $slug:literal, $table:expr, $form:expr) => {
        pub struct $resource;

        impl Resource for $resource {
            type Model = $model;
            type User = Staff;
            type CreateInput = NameInput;
            type UpdateInput = NameInput;
            const SLUG: &'static str = $slug;
            const ICON: Icon = Icon::Cube;

            fn label() -> &'static str {
                "mục"
            }
            fn plural_label() -> &'static str {
                "Mục"
            }
            fn table(table: Table<$model>) -> Table<$model> {
                $table(table)
            }
            fn form(form: Form<$model>) -> Form<$model> {
                $form(form)
            }
            fn query(_user: &Staff) -> Builder<$model> {
                $model::query()
            }
            fn can_view_any(user: &Staff) -> bool {
                user.is_admin
            }
            fn can_view(user: &Staff, _record: &$model) -> bool {
                user.is_admin
            }
            fn can_create(user: &Staff) -> bool {
                user.is_admin
            }
            fn can_update(user: &Staff, _record: &$model) -> bool {
                user.is_admin
            }
            fn can_delete(user: &Staff, _record: &$model) -> bool {
                user.is_admin
            }
            async fn create(_input: NameInput) -> laravel::Result<$model> {
                not_called()
            }
            async fn update(_record: $model, _input: NameInput) -> laravel::Result<$model> {
                not_called()
            }
            async fn delete(_record: $model) -> laravel::Result<()> {
                not_called()
            }
        }
    };
}

fn product_table(table: Table<Product>) -> Table<Product> {
    table
        .column(
            TextColumn::make(Product::name)
                .label("Sản phẩm")
                .description(Product::sku)
                .sortable()
                .searchable(),
        )
        .column(
            TextColumn::make(Product::sku)
                .label("Mã sản phẩm")
                .mono()
                .copyable()
                .searchable()
                .hide_below(Breakpoint::Lg),
        )
        .column(
            TextColumn::make(Product::category_id)
                .relationship(Category::name)
                .label("Danh mục")
                .hide_below(Breakpoint::Md),
        )
}

fn product_form(form: Form<Product>) -> Form<Product> {
    form.columns(2).section(
        Section::make("Thông tin")
            .field(
                TextInput::make(Product::name)
                    .label("Tên sản phẩm")
                    .required()
                    .max_length(120)
                    .column_span_full(),
            )
            .field(
                TextInput::make(Product::sku)
                    .label("Mã sản phẩm")
                    .required()
                    .max_length(32)
                    .mono()
                    .hint("Không trùng với sản phẩm khác."),
            ),
    )
}

resource!(ProductResource, Product, "products", product_table, product_form);
resource!(CategoryResource, Category, "categories", |t| t, |f| f);
resource!(
    BadPageSize,
    Category,
    "bad-page-size",
    |t: Table<Category>| t.per_page(30),
    |f| f
);
resource!(
    SortedRelation,
    Product,
    "sorted-relation",
    |t: Table<Product>| t
        .column(
            TextColumn::make(Product::category_id)
                .belongs_to(Category::name)
                .sortable()
                .searchable()
        )
        .default_sort(Product::category_id, SortDirection::Asc),
    |f| f
);
resource!(
    NonTextSearchableRelation,
    Product,
    "non-text-searchable-relation",
    |t: Table<Product>| t.column(
        TextColumn::make(Product::category_id)
            .belongs_to(Category::id)
            .searchable()
    ),
    |f| f
);

fn fixture(name: &str) -> Value {
    let path = format!("{}/../../schema/v1/fixtures/{name}.json", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap()
}

fn json<T: serde::Serialize>(value: &T) -> Value {
    serde_json::to_value(value).unwrap()
}

#[test]
fn text_columns_equal_the_product_list_fixture() {
    let table = product_table(Table::new()).schema();
    let expected = fixture("page.shop-products-list");
    let expected_columns = &expected["table"]["columns"].as_array().unwrap()[..3];
    assert_eq!(json(&table.columns).as_array().unwrap().as_slice(), expected_columns);
}

#[test]
fn text_inputs_equal_the_product_form_fixture() {
    let form = product_form(Form::new()).schema();
    let expected = fixture("page.shop-products-create");
    assert_eq!(form.columns, Some(2));
    assert_eq!(form.sections[0].title.as_deref(), Some("Thông tin"));
    let expected_fields = &expected["form"]["sections"][0]["fields"].as_array().unwrap()[..2];
    assert_eq!(
        json(&form.sections[0].fields).as_array().unwrap().as_slice(),
        expected_fields
    );
}

#[test]
fn default_labels_come_from_the_column_name() {
    let table = Table::<Product>::new()
        .column(TextColumn::make(Product::category_id))
        .column(TextColumn::make(Product::category_id).relationship(Category::name))
        .schema();
    assert_eq!(table.columns[0].label, "Category");
    assert_eq!(table.columns[0].name, "category_id");
    assert_eq!(table.columns[1].label, "Category");
    assert_eq!(table.columns[1].name, "category.name");
}

#[test]
fn table_options_and_actions() {
    let table = Table::<Product>::new()
        .column(TextColumn::make(Product::name))
        .action(EditAction)
        .action(DeleteAction)
        .bulk_action(BulkDeleteAction)
        .default_sort(Product::name, SortDirection::Asc)
        .per_page(50)
        .empty_state("Chưa có sản phẩm", None)
        .schema();
    assert_eq!(table.actions, [schema::RowAction::Edit, schema::RowAction::Delete]);
    assert_eq!(table.bulk_actions, [schema::BulkAction::BulkDelete]);
    assert_eq!(
        json(&table.default_sort),
        serde_json::json!({"column": "name", "direction": "asc"})
    );
    assert_eq!(table.per_page, Some(50));
    assert_eq!(
        json(&table.empty_state),
        serde_json::json!({"title": "Chưa có sản phẩm"})
    );
}

#[test]
fn fields_outside_a_section_share_one_untitled_section() {
    let form = Form::<Product>::new()
        .field(TextInput::make(Product::name))
        .field(TextInput::make(Product::sku).default("SP-"))
        .section(Section::make("Khác").aside().field(TextInput::make(Product::name)))
        .field(TextInput::make(Product::sku))
        .schema();
    assert_eq!(form.sections.len(), 3);
    assert_eq!(form.sections[0].fields.len(), 2);
    assert_eq!(form.sections[0].fields[1].default, Some(Value::from("SP-")));
    assert!(form.sections[1].aside);
    assert_eq!(form.sections[2].title, None);
}

fn admin(user: &Staff) -> bool {
    user.is_admin
}

fn shop() -> Panel<Staff> {
    Panel::make("admin")
        .brand("Tiệm bánh Lá")
        .access(admin)
        .navigation_group("Hàng hoá")
        .resource::<ProductResource>()
        .resource::<CategoryResource>()
}

fn check_error(panel: Panel<Staff>) -> String {
    panel.check().expect_err("the panel must not boot").to_string()
}

#[test]
fn a_complete_panel_boots() {
    shop().check().unwrap();
    shop().clone().check().unwrap();
}

#[test]
fn a_panel_without_access_does_not_boot() {
    let panel = Panel::<Staff>::make("admin")
        .resource::<ProductResource>()
        .resource::<CategoryResource>();
    assert!(check_error(panel).contains("no `access(..)`"));
}

#[test]
fn a_relationship_needs_the_related_resource_in_the_panel() {
    let error = check_error(Panel::make("admin").access(admin).resource::<ProductResource>());
    assert!(error.contains("no resource for `Category`"), "{error}");
    assert!(error.contains("category_id"), "{error}");
}

#[test]
fn bad_slugs_paths_page_sizes_and_non_text_searchable_relationships_do_not_boot() {
    assert!(check_error(shop().resource::<ProductResource>()).contains("two resources use the slug `products`"));
    assert!(check_error(shop().path("/Admin")).contains("path `/Admin`"));
    assert!(check_error(shop().path("/admin/")).contains("path `/admin/`"));
    let alone = || Panel::make("admin").access(admin);
    assert!(check_error(alone().resource::<BadPageSize>()).contains("per_page(30)"));
    let sorted = alone().resource::<SortedRelation>().resource::<CategoryResource>();
    sorted
        .check()
        .expect("belongs_to string column may be sortable and searchable");
    let sorted_schema = SortedRelation::table(Table::new()).schema();
    assert_eq!(
        json(&sorted_schema.default_sort),
        serde_json::json!({"column": "category.name", "direction": "asc"})
    );
    let non_text = alone()
        .resource::<NonTextSearchableRelation>()
        .resource::<CategoryResource>();
    assert!(check_error(non_text).contains("must target a string column"));
    assert!(check_error(shop().resource::<SortedRelation>()).contains("two resources use the model `Product`"));
}
