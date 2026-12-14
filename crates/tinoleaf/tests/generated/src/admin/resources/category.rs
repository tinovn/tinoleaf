//! Resource Tinoleaf cho `Category`, sinh bởi `make:tinoleaf-resource`.
//!
//! Không đưa vào bảng, form và input (thêm tay nếu chắc chắn):
//! - `id`: app tự đặt
//! - `created_at`: app tự đặt
//! - `updated_at`: app tự đặt

use laravel::db::Builder;
use laravel::model::{create, update};
use laravel::validation::Sometimes;
use tinoleaf::prelude::*;

use crate::models::{Category, User};
use crate::policies::CategoryPolicy;

pub struct CategoryResource;

impl Resource for CategoryResource {
    type Model = Category;
    type User = User;
    type CreateInput = CategoryCreateInput;
    type UpdateInput = CategoryUpdateInput;

    const SLUG: &'static str = "categories";
    const ICON: Icon = Icon::Doc;

    // Nhãn người dùng thấy: đổi sang tiếng Việt, ví dụ "sản phẩm" và "Sản phẩm".
    fn label() -> &'static str {
        "category"
    }

    fn plural_label() -> &'static str {
        "Categories"
    }

    fn table(table: Table<Category>) -> Table<Category> {
        table
            .column(TextColumn::make(Category::name).searchable().sortable())
            .column(TextColumn::make(Category::slug).searchable().sortable())
            .action(EditAction)
            .action(DeleteAction)
            .bulk_action(BulkDeleteAction)
    }

    fn form(form: Form<Category>) -> Form<Category> {
        form.field(TextInput::make(Category::name).required())
            .field(TextInput::make(Category::slug).required())
    }

    fn query(_user: &User) -> Builder<Category> {
        // Mọi bản ghi, cho ai qua được policy. Lọc theo người dùng nếu cần, ví dụ:
        // .filter(Category::user_id.eq(user.id))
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

    async fn delete(record: Category) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

/// Trường khi tạo: chỉ những trường này được ghi.
#[laravel::input(fills = Category)]
#[validate(authenticated)]
pub struct CategoryCreateInput {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(required, max_length(255), unique(Category::slug))]
    pub slug: String,
}

/// Trường khi sửa: trường không gửi lên thì giữ nguyên.
#[laravel::input(fills = Category)]
#[validate(authenticated)]
pub struct CategoryUpdateInput {
    #[validate(required, max_length(255))]
    pub name: Sometimes<String>,
    #[validate(required, max_length(255), unique(Category::slug, ignore = route("key")))]
    pub slug: Sometimes<String>,
}
