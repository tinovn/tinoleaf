//! Resource Tinoleaf cho `Product`, sinh bởi `make:tinoleaf-resource --generate` rồi sửa tay: nhãn tiếng
//! Việt, cột và bộ lọc theo thiết kế, form chia hai khối.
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

// docs:start product-resource
pub struct ProductResource;

impl Resource for ProductResource {
    type Model = Product;
    type User = User;
    type CreateInput = ProductCreateInput;
    type UpdateInput = ProductUpdateInput;

    const SLUG: &'static str = "products";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "sản phẩm"
    }

    fn plural_label() -> &'static str {
        "Sản phẩm"
    }

    // docs:start product-table
    fn table(table: Table<Product>) -> Table<Product> {
        table
            .column(
                TextColumn::make(Product::name)
                    .label("Sản phẩm")
                    .searchable()
                    .sortable(),
            )
            .column(
                TextColumn::make(Product::sku)
                    .label("SKU")
                    .mono()
                    .searchable()
                    .sortable()
                    .hide_below(Breakpoint::Md),
            )
            .column(
                TextColumn::make(Product::category_id)
                    .label("Danh mục")
                    .relationship(Category::name)
                    .hide_below(Breakpoint::Md),
            )
            .column(MoneyColumn::make(Product::price).label("Giá").sortable())
            .column(
                NumberColumn::make(Product::stock)
                    .label("Tồn kho")
                    .suffix("cái")
                    .sortable(),
            )
            .column(ToggleColumn::make(Product::is_visible).label("Hiện"))
            .filter(
                SelectFilter::make(Product::category_id)
                    .label("Danh mục")
                    .relationship(Category::name),
            )
            .filter(
                TernaryFilter::make(Product::is_visible)
                    .label("Trên cửa hàng")
                    .true_label("Đang hiện")
                    .false_label("Đang ẩn"),
            )
            .default_sort(Product::name, SortDirection::Asc)
            .action(EditAction)
            .action(DeleteAction)
            .bulk_action(BulkDeleteAction)
    }
    // docs:end

    // docs:start product-form
    fn form(form: Form<Product>) -> Form<Product> {
        form.section(
            Section::make("Thông tin")
                .field(TextInput::make(Product::name).label("Tên").required())
                .field(TextInput::make(Product::sku).label("SKU").mono().required())
                .field(
                    Select::make(Product::category_id)
                        .label("Danh mục")
                        .relationship(Category::name)
                        .required(),
                )
                .field(Textarea::make(Product::description).label("Mô tả")),
        )
        .section(
            Section::make("Giá và kho")
                .aside()
                .field(MoneyInput::make(Product::price).label("Giá bán").required())
                .field(
                    MoneyInput::make(Product::compare_price)
                        .label("Giá so sánh")
                        .hint("Giá gạch ngang, để trống nếu không giảm giá."),
                )
                .field(NumberInput::make(Product::stock).label("Tồn kho").min(0).suffix("cái"))
                .field(Toggle::make(Product::is_visible).label("Hiện trên cửa hàng")),
        )
    }
    // docs:end

    // docs:start product-access
    fn query(_user: &User) -> Builder<Product> {
        // Mọi sản phẩm, cho ai qua được ProductPolicy.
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
    // docs:end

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

// docs:start product-input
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
    #[validate(min_value(0))]
    pub compare_price: Option<i64>,
    pub stock: Sometimes<i32>,
    pub is_visible: Sometimes<bool>,
    #[validate(max_length(10_000))]
    pub description: Option<String>,
}
// docs:end

// docs:start product-update-input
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
    #[validate(min_value(0))]
    pub compare_price: Sometimes<Option<i64>>,
    pub stock: Sometimes<i32>,
    pub is_visible: Sometimes<bool>,
    #[validate(max_length(10_000))]
    pub description: Sometimes<Option<String>>,
}
// docs:end
// docs:end
