//! Resource Tinoleaf cho `Category`, sinh bởi `make:tinoleaf-resource --generate` rồi sửa tay: nhãn tiếng
//! Việt, và không xoá danh mục còn sản phẩm.
//!
//! Không đưa vào bảng, form và input (thêm tay nếu chắc chắn):
//! - `id`: app tự đặt
//! - `created_at`: app tự đặt
//! - `updated_at`: app tự đặt

use laravel::db::Builder;
use laravel::model::{create, update};
use laravel::validation::{Sometimes, invalid};
use tinoleaf::prelude::*;

use super::ProductResource;
use crate::models::{Category, Product, User};
use crate::policies::CategoryPolicy;

pub struct CategoryResource;

impl Resource for CategoryResource {
    type Model = Category;
    type User = User;
    type CreateInput = CategoryCreateInput;
    type UpdateInput = CategoryUpdateInput;

    const SLUG: &'static str = "categories";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "danh mục"
    }

    fn plural_label() -> &'static str {
        "Danh mục"
    }

    // docs:start category-reorderable
    fn table(table: Table<Category>) -> Table<Category> {
        table
            .column(TextColumn::make(Category::name).label("Tên").searchable().sortable())
            .column(TextColumn::make(Category::slug).label("Đường dẫn").mono().searchable())
            .reorderable(Category::position)
            .action(EditAction)
            .action(DeleteAction)
            .bulk_action(BulkDeleteAction)
    }
    // docs:end

    fn form(form: Form<Category>) -> Form<Category> {
        form.field(TextInput::make(Category::name).label("Tên").required())
            .field(
                TextInput::make(Category::slug)
                    .label("Đường dẫn")
                    .mono()
                    .hint("Chữ thường, số và dấu gạch ngang, ví dụ banh-kem.")
                    .required(),
            )
    }

    fn query(_user: &User) -> Builder<Category> {
        // Mọi danh mục, cho ai qua được CategoryPolicy.
        Category::query()
    }

    fn can_view_any(user: &User) -> bool {
        CategoryPolicy::view_any(user)
    }

    fn can_view(user: &User, record: &Category) -> bool {
        CategoryPolicy::view(user, record)
    }

    fn can_create(user: &User) -> bool {
        CategoryPolicy::create(user)
    }

    fn can_update(user: &User, record: &Category) -> bool {
        CategoryPolicy::update(user, record)
    }

    fn can_delete(user: &User, record: &Category) -> bool {
        CategoryPolicy::delete(user, record)
    }

    async fn create(input: CategoryCreateInput) -> laravel::Result<Category> {
        create!(Category { ..input }).await
    }

    async fn update(mut record: Category, input: CategoryUpdateInput) -> laravel::Result<Category> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    // docs:start category-delete
    async fn delete(record: Category) -> laravel::Result<()> {
        let products = Product::query()
            .filter(Product::category_id.eq(record.id))
            .count()
            .await?;
        if products > 0 {
            return Err(laravel::abort_with(
                409,
                format!(
                    "Danh mục {} còn {products} sản phẩm: chuyển sản phẩm sang danh mục khác trước khi xoá.",
                    record.name
                ),
            ));
        }
        record.delete().await?;
        Ok(())
    }
    // docs:end

    // docs:start category-products-reorder
    /// Sản phẩm của danh mục, kéo thả đổi thứ tự ngay trên trang danh mục.
    fn relations() -> Vec<RelationManager<Category, User>> {
        vec![
            RelationManager::has_many::<ProductResource>("products", Product::category_id)
                .title("Sản phẩm trong danh mục")
                .table(|t| {
                    t.column(ImageColumn::make(Product::image_path).label("Ảnh"))
                        .column(
                            TextColumn::make(Product::name)
                                .label("Sản phẩm")
                                .searchable()
                                .sortable(),
                        )
                        .column(TextColumn::make(Product::sku).label("SKU").mono().searchable())
                        .column(MoneyColumn::make(Product::price).label("Giá").sortable())
                        .column(ToggleColumn::make(Product::is_visible).label("Hiện"))
                        .reorderable(Product::position)
                        .before_reorder(|ctx: ActionContext<User>, products: Vec<Product>| async move {
                            let mut seen_hidden = false;
                            for product in &products {
                                if !product.is_visible {
                                    seen_hidden = true;
                                } else if seen_hidden {
                                    let msg = match ctx.locale {
                                        Locale::Vi => "Sản phẩm đang ẩn phải đứng sau sản phẩm đang hiện.",
                                        Locale::En => "Hidden products must come after visible ones.",
                                    };
                                    invalid!(keys => msg);
                                }
                            }
                            Ok(())
                        })
                        .action(ViewAction)
                        .action(EditAction)
                })
                .into(),
        ]
    }
    // docs:end
}

/// Trường khi tạo: chỉ những trường này được ghi.
#[laravel::input(fills = Category)]
#[validate(authenticated)]
pub struct CategoryCreateInput {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(required, max_length(255), alpha_dash, ascii, lowercase, unique(Category::slug))]
    pub slug: String,
}

/// Trường khi sửa: trường không gửi lên thì giữ nguyên.
#[laravel::input(fills = Category)]
#[validate(authenticated)]
pub struct CategoryUpdateInput {
    #[validate(required, max_length(255))]
    pub name: Sometimes<String>,
    #[validate(required, max_length(255), alpha_dash, ascii, lowercase, unique(Category::slug, ignore = route("key")))]
    pub slug: Sometimes<String>,
}
