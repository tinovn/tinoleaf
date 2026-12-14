use laravel::model::{HasMany, model};
use laravel::time::Timestamp;

use crate::models::Order;

#[model]
pub struct Customer {
    pub id: u64,
    pub name: String,
    pub email: String,
    pub phone: Option<String>,
    pub tier: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[has_many]
    pub orders: HasMany<Order>,
}
