//! Resource Tinoleaf cho `Tag`: nhãn gắn cho sản phẩm qua bảng nối `product_tag`.
//!
//! Không đưa vào bảng, form và input (thêm tay nếu chắc chắn):
//! - `id`: app tự đặt
//! - `created_at`: app tự đặt
//! - `updated_at`: app tự đặt

use laravel::db::Builder;
use laravel::model::{create, update};
use laravel::validation::Sometimes;
use tinoleaf::prelude::*;

use crate::models::{Tag, User};
use crate::policies::TagPolicy;

pub struct TagResource;

impl Resource for TagResource {
    type Model = Tag;
    type User = User;
    type CreateInput = TagCreateInput;
    type UpdateInput = TagUpdateInput;

    // docs:start tag-hidden-in-navigation
    const SLUG: &'static str = "tags";
    const ICON: Icon = Icon::Tag;
    const HIDDEN_IN_NAVIGATION: bool = true;
    // docs:end

    fn label() -> &'static str {
        "nhãn"
    }

    fn plural_label() -> &'static str {
        "Nhãn"
    }

    fn table(table: Table<Tag>) -> Table<Tag> {
        table
            .column(TextColumn::make(Tag::name).label("Tên").searchable().sortable())
            .default_sort(Tag::name, SortDirection::Asc)
            .action(EditAction)
            .action(DeleteAction)
            .bulk_action(BulkDeleteAction)
    }

    fn form(form: Form<Tag>) -> Form<Tag> {
        form.field(TextInput::make(Tag::name).label("Tên").required())
    }

    fn query(_user: &User) -> Builder<Tag> {
        // Mọi nhãn, cho ai qua được TagPolicy.
        Tag::query()
    }

    fn can_view_any(user: &User) -> bool {
        TagPolicy::view_any(user)
    }

    fn can_view(user: &User, record: &Tag) -> bool {
        TagPolicy::view(user, record)
    }

    fn can_create(user: &User) -> bool {
        TagPolicy::create(user)
    }

    fn can_update(user: &User, record: &Tag) -> bool {
        TagPolicy::update(user, record)
    }

    fn can_delete(user: &User, record: &Tag) -> bool {
        TagPolicy::delete(user, record)
    }

    async fn create(input: TagCreateInput) -> laravel::Result<Tag> {
        create!(Tag { ..input }).await
    }

    async fn update(mut record: Tag, input: TagUpdateInput) -> laravel::Result<Tag> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    /// Xoá nhãn thì các dòng nối với sản phẩm đi theo (khoá ngoại `cascade_on_delete`).
    async fn delete(record: Tag) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

/// Trường khi tạo: chỉ những trường này được ghi.
#[laravel::input(fills = Tag)]
#[validate(authenticated)]
pub struct TagCreateInput {
    #[validate(required, max_length(64), unique(Tag::name))]
    pub name: String,
}

/// Trường khi sửa: trường không gửi lên thì giữ nguyên.
#[laravel::input(fills = Tag)]
#[validate(authenticated)]
pub struct TagUpdateInput {
    #[validate(required, max_length(64), unique(Tag::name, ignore = route("key")))]
    pub name: Sometimes<String>,
}
