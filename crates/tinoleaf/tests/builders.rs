//! Column, filter and field builders: default labels come from the column name, every option adds only its
//! own key, and whole tables and forms equal the schema v1 fixtures.

use laravel::db::Builder;
use laravel::model::{Model, model};
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use serde_json::{Value, json};
use tinoleaf::prelude::*;
use tinoleaf::{TableColumn, TableFilter};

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
    pub description: Option<String>,
    pub price: i64,
    pub compare_at_price: Option<i64>,
    pub stock: i64,
    pub visible: bool,
    pub published_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

/// One column of each kind, as `page.all-kinds.json` needs.
#[model]
pub struct Item {
    pub id: u64,
    pub title: String,
    pub subtitle: String,
    pub weight: f64,
    pub amount: i64,
    pub state: String,
    pub enabled: bool,
    pub due_on: Date,
    pub owner_id: u64,
    pub notes: String,
    pub starts_at: Timestamp,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct Owner {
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

resource!(
    FilterOptionsLast,
    Item,
    "filter-options-last",
    |t: Table<Item>| t.filter(
        SelectFilter::make(Item::owner_id)
            .relationship(Owner::name)
            .options([("1", "An")])
    ),
    |f| f
);
resource!(
    FilterRelationLast,
    Item,
    "filter-relation-last",
    |t: Table<Item>| t.filter(
        SelectFilter::make(Item::owner_id)
            .options([("1", "An")])
            .relationship(Owner::name)
    ),
    |f| f
);

fn admin(user: &Staff) -> bool {
    user.is_admin
}

/// `check()` of a panel holding only resource `R`: a relationship left in `R` fails, as `Owner` has no
/// resource there.
fn check_alone<R: Resource<User = Staff>>() -> Result<(), String> {
    Panel::make("admin")
        .access(admin)
        .resource::<R>()
        .check()
        .map_err(|error| error.to_string())
}

fn to_value<T: serde::Serialize>(value: &T) -> Value {
    serde_json::to_value(value).unwrap()
}

fn column<M: Model>(column: impl Into<TableColumn<M>>) -> Value {
    to_value(&Table::new().column(column).schema().columns[0])
}

fn filter<M: Model>(filter: impl Into<TableFilter<M>>) -> Value {
    to_value(&Table::new().filter(filter).schema().filters[0])
}

#[test]
fn new_columns_take_their_label_from_the_column_name() {
    assert_eq!(
        column(NumberColumn::make(Product::stock)),
        json!({"type": "number", "name": "stock", "label": "Stock"})
    );
    assert_eq!(
        column(MoneyColumn::make(Product::compare_at_price)),
        json!({"type": "money", "name": "compare_at_price", "label": "Compare at price", "currency": "VND"})
    );
    assert_eq!(
        column(BadgeColumn::make(Product::category_id)),
        json!({"type": "badge", "name": "category_id", "label": "Category", "options": []})
    );
    assert_eq!(
        column(ToggleColumn::make(Product::visible)),
        json!({"type": "toggle", "name": "visible", "label": "Visible"})
    );
    assert_eq!(
        column(DateColumn::make(Product::published_at)),
        json!({"type": "date", "name": "published_at", "label": "Published at", "format": "datetime"})
    );
    assert_eq!(
        column(DateColumn::make(Item::due_on)),
        json!({"type": "date", "name": "due_on", "label": "Due on", "format": "date"})
    );
}

#[test]
fn each_column_option_adds_only_its_own_key() {
    let stock = || NumberColumn::make(Product::stock);
    assert_eq!(
        column(stock().decimals(1)),
        json!({"type": "number", "name": "stock", "label": "Stock", "decimals": 1})
    );
    assert_eq!(
        column(stock().suffix("cái")),
        json!({"type": "number", "name": "stock", "label": "Stock", "suffix": "cái"})
    );
    let price = || MoneyColumn::make(Product::price);
    assert_eq!(
        column(price().currency("USD")),
        json!({"type": "money", "name": "price", "label": "Price", "currency": "USD"})
    );
    assert_eq!(
        column(price().decimals(2)),
        json!({"type": "money", "name": "price", "label": "Price", "currency": "VND", "decimals": 2})
    );
    assert_eq!(
        column(
            BadgeColumn::make(Item::state)
                .option("on", "Bật", Color::Success)
                .option("off", "Tắt", Color::Neutral)
        ),
        json!({"type": "badge", "name": "state", "label": "State", "options": [
            {"value": "on", "label": "Bật", "color": "success"},
            {"value": "off", "label": "Tắt", "color": "neutral"}
        ]})
    );
    assert_eq!(
        column(
            ToggleColumn::make(Product::visible)
                .label("Hiện")
                .sortable()
                .hide_below(Breakpoint::Md)
        ),
        json!({"type": "toggle", "name": "visible", "label": "Hiện", "sortable": true, "hide_below": "md"})
    );
}

#[test]
fn per_page_is_left_to_the_server_until_set() {
    assert_eq!(Table::<Product>::new().schema().per_page, None);
    assert_eq!(Table::<Product>::new().per_page(50).schema().per_page, Some(50));
}

#[test]
fn new_filters_take_their_label_from_the_column_name() {
    let category = json!({"type": "select", "name": "category_id", "label": "Category"});
    assert_eq!(filter(SelectFilter::make(Product::category_id)), category);
    assert_eq!(
        filter(SelectFilter::make(Product::category_id).relationship(Category::name)),
        category
    );
    assert_eq!(
        filter(TernaryFilter::make(Product::visible)),
        json!({"type": "ternary", "name": "visible", "label": "Visible"})
    );
}

#[test]
fn each_filter_option_adds_only_its_own_key() {
    let state = || SelectFilter::make(Item::state);
    assert_eq!(
        filter(state().label("Trạng thái")),
        json!({"type": "select", "name": "state", "label": "Trạng thái"})
    );
    assert_eq!(
        filter(state().options([("on", "Bật"), ("off", "Tắt")])),
        json!({"type": "select", "name": "state", "label": "State", "options": [
            {"value": "on", "label": "Bật"},
            {"value": "off", "label": "Tắt"}
        ]})
    );
    assert_eq!(
        filter(state().searchable()),
        json!({"type": "select", "name": "state", "label": "State", "searchable": true})
    );
    assert_eq!(
        filter(state().chips()),
        json!({"type": "select", "name": "state", "label": "State", "display": "chips"})
    );
    let visible = || TernaryFilter::make(Product::visible);
    assert_eq!(
        filter(visible().label("Hiện")),
        json!({"type": "ternary", "name": "visible", "label": "Hiện"})
    );
    assert_eq!(
        filter(visible().true_label("Đang hiện")),
        json!({"type": "ternary", "name": "visible", "label": "Visible", "true_label": "Đang hiện"})
    );
    assert_eq!(
        filter(visible().false_label("Đang ẩn")),
        json!({"type": "ternary", "name": "visible", "label": "Visible", "false_label": "Đang ẩn"})
    );
}

#[test]
fn the_later_of_options_and_relationship_wins_in_a_select_filter() {
    let owner = || SelectFilter::make(Item::owner_id);
    assert_eq!(
        filter(owner().options([("1", "An")]).relationship(Owner::name)),
        json!({"type": "select", "name": "owner_id", "label": "Owner"})
    );
    assert_eq!(
        filter(owner().relationship(Owner::name).options([("1", "An")])),
        json!({"type": "select", "name": "owner_id", "label": "Owner", "options": [{"value": "1", "label": "An"}]})
    );
    assert_eq!(check_alone::<FilterOptionsLast>(), Ok(()));
    let error = check_alone::<FilterRelationLast>().unwrap_err();
    assert!(error.contains("relationship to `Owner` through `owner_id`"), "{error}");
}
