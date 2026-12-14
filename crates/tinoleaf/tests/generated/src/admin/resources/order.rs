//! Resource Tinoleaf cho `Order`, sinh bởi `make:tinoleaf-resource`.
//!
//! Không đưa vào bảng, form và input (thêm tay nếu chắc chắn):
//! - `id`: app tự đặt
//! - `status`: kiểu OrderStatus chưa có ô nhập
//! - `created_at`: app tự đặt
//! - `updated_at`: app tự đặt

use laravel::db::Builder;
use laravel::model::{create, update};
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use tinoleaf::prelude::*;

use crate::models::{Customer, Order, User};
use crate::policies::OrderPolicy;

pub struct OrderResource;

impl Resource for OrderResource {
    type Model = Order;
    type User = User;
    type CreateInput = OrderCreateInput;
    type UpdateInput = OrderUpdateInput;

    const SLUG: &'static str = "orders";
    const ICON: Icon = Icon::Doc;

    // Nhãn người dùng thấy: đổi sang tiếng Việt, ví dụ "sản phẩm" và "Sản phẩm".
    fn label() -> &'static str {
        "order"
    }

    fn plural_label() -> &'static str {
        "Orders"
    }

    fn table(table: Table<Order>) -> Table<Order> {
        table
            .column(TextColumn::make(Order::code).searchable().sortable())
            .column(TextColumn::make(Order::customer_id).relationship(Customer::name))
            .column(NumberColumn::make(Order::items_count))
            .column(MoneyColumn::make(Order::total).sortable())
            .column(DateColumn::make(Order::placed_at).sortable())
            .action(EditAction)
            .action(DeleteAction)
            .bulk_action(BulkDeleteAction)
    }

    fn form(form: Form<Order>) -> Form<Order> {
        form.field(TextInput::make(Order::code).required())
            .field(Select::make(Order::customer_id).relationship(Customer::name))
            .field(NumberInput::make(Order::items_count).required())
            .field(MoneyInput::make(Order::total).required())
            .field(DateTimePicker::make(Order::placed_at).required())
    }

    fn query(_user: &User) -> Builder<Order> {
        // Mọi bản ghi, cho ai qua được policy. Lọc theo người dùng nếu cần, ví dụ:
        // .filter(Order::user_id.eq(user.id))
        Order::query()
    }

    fn can_view_any(user: &User) -> bool {
        OrderPolicy::view_any(user)
    }

    fn can_view(user: &User, record: &Order) -> bool {
        OrderPolicy::view(user, record)
    }

    fn can_create(user: &User) -> bool {
        OrderPolicy::create(user)
    }

    fn can_update(user: &User, record: &Order) -> bool {
        OrderPolicy::update(user, record)
    }

    fn can_delete(user: &User, record: &Order) -> bool {
        OrderPolicy::delete(user, record)
    }

    async fn create(input: OrderCreateInput) -> laravel::Result<Order> {
        // TODO(tinoleaf): status bắt buộc nhưng không có trong input; đặt giá trị ở đây, ví dụ create!(Order { status: .., ..input }).
        create!(Order { ..input }).await
    }

    async fn update(mut record: Order, input: OrderUpdateInput) -> laravel::Result<Order> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: Order) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

/// Trường khi tạo: chỉ những trường này được ghi.
#[laravel::input(fills = Order)]
#[validate(authenticated)]
pub struct OrderCreateInput {
    #[validate(required, max_length(255), unique(Order::code))]
    pub code: String,
    #[validate(exists(Customer::id))]
    pub customer_id: Option<u64>,
    #[validate(required)]
    pub items_count: u32,
    #[validate(required, min_value(0))]
    pub total: i64,
    #[validate(required)]
    pub placed_at: Timestamp,
}

/// Trường khi sửa: trường không gửi lên thì giữ nguyên.
#[laravel::input(fills = Order)]
#[validate(authenticated)]
pub struct OrderUpdateInput {
    #[validate(required, max_length(255), unique(Order::code, ignore = route("key")))]
    pub code: Sometimes<String>,
    #[validate(exists(Customer::id))]
    pub customer_id: Sometimes<Option<u64>>,
    #[validate(required)]
    pub items_count: Sometimes<u32>,
    #[validate(required, min_value(0))]
    pub total: Sometimes<i64>,
    #[validate(required)]
    pub placed_at: Sometimes<Timestamp>,
}
