use laravel::db::Json;
use laravel::model::{BelongsTo, BelongsToMany, Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::{Category, Tag};

#[model]
pub struct Product {
    pub id: u64,
    pub category_id: u64,
    pub name: String,
    pub sku: String,
    /// Đồng, không có phần lẻ.
    pub price: i64,
    pub compare_price: Option<i64>,
    #[default]
    pub on_sale: bool,
    pub sale_price: Option<i64>,
    #[default]
    pub stock: i32,
    #[default]
    pub is_visible: bool,
    pub hidden_reason: Option<String>,
    pub image_path: Option<String>,
    pub description: Option<String>,
    pub specs: Option<serde_json::Value>,
    pub option_groups: Option<serde_json::Value>,
    #[default]
    pub position: i32,
    #[default]
    pub options: Json<Vec<String>>,
    #[default]
    pub allergens: Json<Vec<String>>,
    #[default]
    pub channels: Json<Vec<String>>,
    /// Trong thùng rác từ lúc này; trống là đang bán.
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub category: BelongsTo<Category>,
    #[belongs_to_many]
    pub tags: BelongsToMany<Tag>,
}

#[factory(Product)]
pub struct ProductFactory;

impl ProductFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Product> {
        create!(Product {
            category: Category::factory(),
            name: fake.words(3),
            sku: fake.unique().alphanumeric(8),
            price: fake.number(10..=2_000) * 1_000,
        })
    }

    /// Hết hàng.
    pub fn out_of_stock(self) -> Self {
        self.state(|product, _| product.stock(0))
    }
}
