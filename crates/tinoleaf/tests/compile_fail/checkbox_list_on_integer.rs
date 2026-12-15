use laravel::model::model;
use laravel::time::Timestamp;
use tinoleaf::prelude::*;

#[model]
pub struct Product {
    pub id: u64,
    pub name: String,
    pub stock: i64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

fn main() {
    let _ = Form::<Product>::new().field(CheckboxList::make(Product::stock));
}
