use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;

use crate::models::Category;

#[model]
pub struct Product {
    pub id: u64,
    pub category_id: u64,
    pub name: String,
    pub sku: String,
    pub price: i64,
    pub compare_price: Option<i64>,
    #[default]
    pub stock: i32,
    #[default]
    pub is_visible: bool,
    pub description: Option<String>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub category: BelongsTo<Category>,
}
