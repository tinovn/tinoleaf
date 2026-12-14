//! Column, filter and field builders: default labels come from the column name, every option adds only its
//! own key, and whole tables and forms equal the schema v1 fixtures.

use laravel::model::{Model, model};
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use serde_json::{Value, json};
use tinoleaf::TableColumn;
use tinoleaf::prelude::*;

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

fn to_value<T: serde::Serialize>(value: &T) -> Value {
    serde_json::to_value(value).unwrap()
}

fn column<M: Model>(column: impl Into<TableColumn<M>>) -> Value {
    to_value(&Table::new().column(column).schema().columns[0])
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
