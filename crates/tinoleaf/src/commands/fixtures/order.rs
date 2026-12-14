use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;

use crate::models::{Customer, OrderStatus};

#[model]
pub struct Order {
    pub id: u64,
    pub code: String,
    pub customer_id: Option<u64>,
    pub items_count: u32,
    pub total: i64,
    pub status: OrderStatus,
    pub placed_at: Timestamp,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub customer: BelongsTo<Option<Customer>>,
}
