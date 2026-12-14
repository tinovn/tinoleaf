//! Resource Tinoleaf cho `User`, sinh bởi `make:tinoleaf-resource`.
//!
//! Không đưa vào bảng, form và input (thêm tay nếu chắc chắn):
//! - `id`: app tự đặt
//! - `email_verified_at`: cấp quyền
//! - `password`: #[serde(skip)]
//! - `is_admin`: cấp quyền
//! - `api_token`: thông tin đăng nhập hoặc bí mật
//! - `two_factor_secret`: #[serde(skip)]
//! - `remember_token`: #[serde(skip)]
//! - `created_at`: app tự đặt
//! - `updated_at`: app tự đặt

use laravel::db::Builder;
use laravel::model::{create, update};
use laravel::validation::Sometimes;
use tinoleaf::prelude::*;

use crate::models::User;
use crate::policies::UserPolicy;

pub struct UserResource;

impl Resource for UserResource {
    type Model = User;
    type User = User;
    type CreateInput = UserCreateInput;
    type UpdateInput = UserUpdateInput;

    const SLUG: &'static str = "users";
    const ICON: Icon = Icon::Doc;

    // Nhãn người dùng thấy: đổi sang tiếng Việt, ví dụ "sản phẩm" và "Sản phẩm".
    fn label() -> &'static str {
        "user"
    }

    fn plural_label() -> &'static str {
        "Users"
    }

    fn table(table: Table<User>) -> Table<User> {
        table
            .column(TextColumn::make(User::name).searchable().sortable())
            .column(TextColumn::make(User::email).searchable().sortable())
            .column(ToggleColumn::make(User::is_locked))
            .action(EditAction)
            .action(DeleteAction)
            .bulk_action(BulkDeleteAction)
    }

    fn form(form: Form<User>) -> Form<User> {
        form.field(TextInput::make(User::name).required())
            .field(TextInput::make(User::email).required())
            .field(Toggle::make(User::is_locked))
    }

    fn query(_user: &User) -> Builder<User> {
        // Mọi bản ghi, cho ai qua được policy. Lọc theo người dùng nếu cần, ví dụ:
        // .filter(User::user_id.eq(user.id))
        User::query()
    }

    fn can_view_any(user: &User) -> bool {
        UserPolicy::view_any(user)
    }

    fn can_view(user: &User, record: &User) -> bool {
        UserPolicy::view(user, record)
    }

    fn can_create(user: &User) -> bool {
        UserPolicy::create(user)
    }

    fn can_update(user: &User, record: &User) -> bool {
        UserPolicy::update(user, record)
    }

    fn can_delete(user: &User, record: &User) -> bool {
        UserPolicy::delete(user, record)
    }

    async fn create(input: UserCreateInput) -> laravel::Result<User> {
        create!(User { ..input }).await
    }

    async fn update(mut record: User, input: UserUpdateInput) -> laravel::Result<User> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: User) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

/// Trường khi tạo: chỉ những trường này được ghi.
#[laravel::input(fills = User)]
#[validate(authenticated)]
pub struct UserCreateInput {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(required, max_length(255), unique(User::email))]
    pub email: String,
    #[serde(default)]
    pub is_locked: bool,
}

/// Trường khi sửa: trường không gửi lên thì giữ nguyên.
#[laravel::input(fills = User)]
#[validate(authenticated)]
pub struct UserUpdateInput {
    #[validate(required, max_length(255))]
    pub name: Sometimes<String>,
    #[validate(required, max_length(255), unique(User::email, ignore = route("key")))]
    pub email: Sometimes<String>,
    pub is_locked: Sometimes<bool>,
}
