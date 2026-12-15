use laravel::model::model;
use laravel::time::Timestamp;
use laravel::time::civil::Date;

#[model]
pub struct Promotion {
    pub id: u64,
    pub name: String,
    pub discount_amount: i64,
    pub starts_on: Date,
    pub ends_on: Option<Date>,
    pub notes: Option<String>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}
