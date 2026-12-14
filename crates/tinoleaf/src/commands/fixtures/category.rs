use laravel::model::{HasMany, model};
use laravel::time::Timestamp;

use crate::models::Product;

#[model]
pub struct Category {
    pub id: u64,
    pub name: String,
    pub slug: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[has_many]
    pub products: HasMany<Product>,
}
