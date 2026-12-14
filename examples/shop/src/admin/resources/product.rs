//! Resource Tinoleaf cho `Product`, sinh bởi `make:tinoleaf-resource`.
//!
//! Không đưa vào bảng, form và input (thêm tay nếu chắc chắn):
//! - `id`: app tự đặt
//! - `created_at`: app tự đặt
//! - `updated_at`: app tự đặt

use laravel::db::Builder;
use laravel::model::{create, update};
use laravel::validation::Sometimes;
use tinoleaf::prelude::*;

use crate::models::{Category, Product, User};
use crate::policies::ProductPolicy;

pub struct ProductResource;

impl Resource for ProductResource {
    type Model = Product;
    type User = User;
    type CreateInput = ProductCreateInput;
    type UpdateInput = ProductUpdateInput;

    const SLUG: &'static str = "products";
    const ICON: Icon = Icon::Doc;

    // Nhãn người dùng thấy: đổi sang tiếng Việt, ví dụ "sản phẩm" và "Sản phẩm".
    fn label() -> &'static str {
        "product"
    }

    fn plural_label() -> &'static str {
        "Products"
    }

    fn table(table: Table<Product>) -> Table<Product> {
        table
            .column(TextColumn::make(Product::category_id).relationship(Category::name))
            .column(TextColumn::make(Product::name).searchable().sortable())
            .column(TextColumn::make(Product::sku).searchable().sortable())
            .column(MoneyColumn::make(Product::price).sortable())
            .column(NumberColumn::make(Product::compare_price))
            .column(NumberColumn::make(Product::stock))
            .column(ToggleColumn::make(Product::is_visible))
            .column(TextColumn::make(Product::description))
            .action(EditAction)
            .action(DeleteAction)
            .bulk_action(BulkDeleteAction)
    }

    fn form(form: Form<Product>) -> Form<Product> {
        form.field(
            Select::make(Product::category_id)
                .relationship(Category::name)
                .required(),
        )
        .field(TextInput::make(Product::name).required())
        .field(TextInput::make(Product::sku).required())
        .field(MoneyInput::make(Product::price).required())
        .field(NumberInput::make(Product::compare_price))
        .field(NumberInput::make(Product::stock))
        .field(Toggle::make(Product::is_visible))
        .field(TextInput::make(Product::description))
    }

    fn query(_user: &User) -> Builder<Product> {
        // Mọi bản ghi, cho ai qua được policy. Lọc theo người dùng nếu cần, ví dụ:
        // .filter(Product::user_id.eq(user.id))
        Product::query()
    }

    fn can_view_any(user: &User) -> bool {
        ProductPolicy::view_any(user)
    }

    fn can_view(user: &User, record: &Product) -> bool {
        ProductPolicy::view(user, record)
    }

    fn can_create(user: &User) -> bool {
        ProductPolicy::create(user)
    }

    fn can_update(user: &User, record: &Product) -> bool {
        ProductPolicy::update(user, record)
    }

    fn can_delete(user: &User, record: &Product) -> bool {
        ProductPolicy::delete(user, record)
    }

    async fn create(input: ProductCreateInput) -> laravel::Result<Product> {
        create!(Product { ..input }).await
    }

    async fn update(mut record: Product, input: ProductUpdateInput) -> laravel::Result<Product> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: Product) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

/// Trường khi tạo: chỉ những trường này được ghi.
#[laravel::input(fills = Product)]
#[validate(authenticated)]
pub struct ProductCreateInput {
    #[validate(required, exists(Category::id))]
    pub category_id: u64,
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(required, max_length(255), unique(Product::sku))]
    pub sku: String,
    #[validate(required, min_value(0))]
    pub price: i64,
    pub compare_price: Option<i64>,
    #[serde(default)]
    pub stock: i32,
    #[serde(default)]
    pub is_visible: bool,
    #[validate(max_length(255))]
    pub description: Option<String>,
}

/// Trường khi sửa: trường không gửi lên thì giữ nguyên.
#[laravel::input(fills = Product)]
#[validate(authenticated)]
pub struct ProductUpdateInput {
    #[validate(required, exists(Category::id))]
    pub category_id: Sometimes<u64>,
    #[validate(required, max_length(255))]
    pub name: Sometimes<String>,
    #[validate(required, max_length(255), unique(Product::sku, ignore = route("key")))]
    pub sku: Sometimes<String>,
    #[validate(required, min_value(0))]
    pub price: Sometimes<i64>,
    pub compare_price: Sometimes<Option<i64>>,
    pub stock: Sometimes<i32>,
    pub is_visible: Sometimes<bool>,
    #[validate(max_length(255))]
    pub description: Sometimes<Option<String>>,
}
