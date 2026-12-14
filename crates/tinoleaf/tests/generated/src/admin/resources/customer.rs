//! Resource Tinoleaf cho `Customer`, sinh bởi `make:tinoleaf-resource`.
//!
//! Không đưa vào bảng, form và input (thêm tay nếu chắc chắn):
//! - `id`: app tự đặt
//! - `created_at`: app tự đặt
//! - `updated_at`: app tự đặt

use laravel::db::Builder;
use laravel::model::{create, update};
use laravel::validation::Sometimes;
use tinoleaf::prelude::*;

use crate::models::{Customer, User};
use crate::policies::CustomerPolicy;

pub struct CustomerResource;

impl Resource for CustomerResource {
    type Model = Customer;
    type User = User;
    type CreateInput = CustomerCreateInput;
    type UpdateInput = CustomerUpdateInput;

    const SLUG: &'static str = "customers";
    const ICON: Icon = Icon::Doc;

    // Nhãn người dùng thấy: đổi sang tiếng Việt, ví dụ "sản phẩm" và "Sản phẩm".
    fn label() -> &'static str {
        "customer"
    }

    fn plural_label() -> &'static str {
        "Customers"
    }

    fn table(table: Table<Customer>) -> Table<Customer> {
        table
            .column(TextColumn::make(Customer::name).searchable().sortable())
            .column(TextColumn::make(Customer::email).searchable().sortable())
            .column(TextColumn::make(Customer::phone))
            .column(TextColumn::make(Customer::tier))
            .action(EditAction)
            .action(DeleteAction)
            .bulk_action(BulkDeleteAction)
    }

    fn form(form: Form<Customer>) -> Form<Customer> {
        form.field(TextInput::make(Customer::name).required())
            .field(TextInput::make(Customer::email).required())
            .field(TextInput::make(Customer::phone))
            .field(TextInput::make(Customer::tier).required())
    }

    fn query(_user: &User) -> Builder<Customer> {
        // Mọi bản ghi, cho ai qua được policy. Lọc theo người dùng nếu cần, ví dụ:
        // .filter(Customer::user_id.eq(user.id))
        Customer::query()
    }

    fn can_view_any(user: &User) -> bool {
        CustomerPolicy::view_any(user)
    }

    fn can_view(user: &User, record: &Customer) -> bool {
        CustomerPolicy::view(user, record)
    }

    fn can_create(user: &User) -> bool {
        CustomerPolicy::create(user)
    }

    fn can_update(user: &User, record: &Customer) -> bool {
        CustomerPolicy::update(user, record)
    }

    fn can_delete(user: &User, record: &Customer) -> bool {
        CustomerPolicy::delete(user, record)
    }

    async fn create(input: CustomerCreateInput) -> laravel::Result<Customer> {
        create!(Customer { ..input }).await
    }

    async fn update(mut record: Customer, input: CustomerUpdateInput) -> laravel::Result<Customer> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: Customer) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

/// Trường khi tạo: chỉ những trường này được ghi.
#[laravel::input(fills = Customer)]
#[validate(authenticated)]
pub struct CustomerCreateInput {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(required, max_length(255), unique(Customer::email))]
    pub email: String,
    #[validate(max_length(255))]
    pub phone: Option<String>,
    #[validate(required, max_length(255))]
    pub tier: String,
}

/// Trường khi sửa: trường không gửi lên thì giữ nguyên.
#[laravel::input(fills = Customer)]
#[validate(authenticated)]
pub struct CustomerUpdateInput {
    #[validate(required, max_length(255))]
    pub name: Sometimes<String>,
    #[validate(required, max_length(255), unique(Customer::email, ignore = route("key")))]
    pub email: Sometimes<String>,
    #[validate(max_length(255))]
    pub phone: Sometimes<Option<String>>,
    #[validate(required, max_length(255))]
    pub tier: Sometimes<String>,
}
