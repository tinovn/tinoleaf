//! Resource Tinoleaf cho `Customer`, sinh bởi `make:tinoleaf-resource`.

use laravel::db::Builder;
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
            .action(EditAction)
            .action(DeleteAction)
            .bulk_action(BulkDeleteAction)
    }

    fn form(form: Form<Customer>) -> Form<Customer> {
        form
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

    async fn create(_input: CustomerCreateInput) -> laravel::Result<Customer> {
        // TODO(tinoleaf): chạy lại với --generate, hoặc thêm trường vào input rồi ghi bằng create!/update!.
        Err(laravel::abort(501))
    }

    async fn update(_record: Customer, _input: CustomerUpdateInput) -> laravel::Result<Customer> {
        // TODO(tinoleaf): chạy lại với --generate, hoặc thêm trường vào input rồi ghi bằng create!/update!.
        Err(laravel::abort(501))
    }

    async fn delete(record: Customer) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

/// Trường khi tạo: chỉ những trường này được ghi.
#[laravel::input]
#[validate(authenticated)]
pub struct CustomerCreateInput {}

/// Trường khi sửa: trường không gửi lên thì giữ nguyên.
#[laravel::input]
#[validate(authenticated)]
pub struct CustomerUpdateInput {}
