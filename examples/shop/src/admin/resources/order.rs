//! Resource Tinoleaf cho `Order`, sinh bởi `make:tinoleaf-resource --generate` rồi sửa tay: nhãn tiếng
//! Việt, và trạng thái (enum, lệnh sinh mã để ngoài) thêm tay thành nhãn màu, bộ lọc và ô chọn.
//!
//! Không đưa vào bảng, form và input: `id`, `created_at`, `updated_at` (app tự đặt).

use laravel::db::Builder;
use laravel::model::{create, update};
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use tinoleaf::prelude::*;

use crate::models::{Customer, Order, OrderStatus, User};
use crate::policies::OrderPolicy;

pub struct OrderResource;

// docs:start order-badge
/// Trạng thái đơn: giá trị lưu, nhãn, màu. Dùng cho bảng, bộ lọc, form và widget.
const STATUSES: [(&str, &str, Color); 5] = [
    ("new", "Chờ xử lý", Color::Warning),
    ("ship", "Đang giao", Color::Info),
    ("paid", "Đã thanh toán", Color::Success),
    ("cancel", "Đã huỷ", Color::Neutral),
    ("refund", "Hoàn tiền", Color::Danger),
];

/// Cột trạng thái dạng nhãn màu.
pub fn status_badge() -> BadgeColumn<Order> {
    STATUSES.iter().fold(
        BadgeColumn::make(Order::status).label("Trạng thái"),
        |column, (value, label, color)| column.option(*value, *label, *color),
    )
}
// docs:end

fn status_choices() -> impl Iterator<Item = (&'static str, &'static str)> {
    STATUSES.iter().map(|(value, label, _)| (*value, *label))
}

fn status_entry() -> BadgeEntry<Order> {
    STATUSES.iter().fold(
        BadgeEntry::make(Order::status).label("Trạng thái"),
        |entry, (value, label, color)| entry.option(*value, *label, *color),
    )
}

impl Resource for OrderResource {
    type Model = Order;
    type User = User;
    type CreateInput = OrderCreateInput;
    type UpdateInput = OrderUpdateInput;

    const SLUG: &'static str = "orders";
    const ICON: Icon = Icon::Clipboard;

    fn label() -> &'static str {
        "đơn hàng"
    }

    fn plural_label() -> &'static str {
        "Đơn hàng"
    }

    fn table(table: Table<Order>) -> Table<Order> {
        table
            .column(
                TextColumn::make(Order::code)
                    .label("Đơn")
                    .mono()
                    .searchable()
                    .sortable(),
            )
            .column(
                TextColumn::make(Order::customer_id)
                    .label("Khách")
                    .relationship(Customer::name),
            )
            .column(
                NumberColumn::make(Order::items_count)
                    .label("Số món")
                    .suffix("món")
                    .hide_below(Breakpoint::Md),
            )
            .column(MoneyColumn::make(Order::total).label("Tổng").sortable())
            .column(status_badge())
            .column(DateColumn::make(Order::placed_at).label("Lúc đặt").sortable())
            .filter(
                SelectFilter::make(Order::status)
                    .label("Trạng thái")
                    .options(status_choices())
                    .chips(),
            )
            .default_sort(Order::placed_at, SortDirection::Desc)
            .action(ViewAction)
            .action(EditAction)
            .action(DeleteAction)
            .bulk_action(BulkDeleteAction)
    }

    fn form(form: Form<Order>) -> Form<Order> {
        form.section(
            Section::make("Đơn hàng")
                .field(TextInput::make(Order::code).label("Mã đơn").mono().required())
                .field(
                    Select::make(Order::customer_id)
                        .label("Khách")
                        .relationship(Customer::name)
                        .searchable()
                        .hint("Để trống nếu là khách vãng lai."),
                )
                .field(
                    Select::make(Order::status)
                        .label("Trạng thái")
                        .options(status_choices())
                        .required(),
                )
                .field(DateTimePicker::make(Order::placed_at).label("Đặt lúc").required()),
        )
        .section(
            Section::make("Tiền")
                .aside()
                .field(NumberInput::make(Order::items_count).label("Số món").min(1).required())
                .field(MoneyInput::make(Order::total).label("Tổng").required()),
        )
    }

    // docs:start order-infolist
    fn infolist(infolist: Infolist<Order>) -> Infolist<Order> {
        infolist
            .columns(2)
            .section(
                InfolistSection::make("Thông tin đơn hàng")
                    .columns(2)
                    .entry(TextEntry::make(Order::code).label("Mã đơn").mono().copyable())
                    .entry(
                        TextEntry::make(Order::customer_id)
                            .label("Khách hàng")
                            .relationship(Customer::name)
                            .placeholder("Khách vãng lai"),
                    )
                    .entry(status_entry())
                    .entry(DateEntry::make(Order::placed_at).label("Đặt lúc")),
            )
            .section(
                InfolistSection::make("Giá trị đơn")
                    .aside()
                    .entry(NumberEntry::make(Order::items_count).label("Số món").suffix("món"))
                    .entry(MoneyEntry::make(Order::total).label("Tổng cộng")),
            )
    }
    // docs:end

    fn query(_user: &User) -> Builder<Order> {
        // Mọi đơn, cho ai qua được OrderPolicy.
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

    // docs:start order-navigation-badge
    /// Số đơn chờ xử lý cạnh mục "Đơn hàng" của menu.
    async fn navigation_badge(user: &User) -> laravel::Result<Option<u64>> {
        let waiting = Self::query(user)
            .filter(Order::status.eq(OrderStatus::New))
            .count()
            .await?;
        Ok(Some(waiting))
    }
    // docs:end
}

/// Trường khi tạo: chỉ những trường này được ghi.
#[laravel::input(fills = Order)]
#[validate(authenticated)]
pub struct OrderCreateInput {
    #[validate(required, max_length(255), unique(Order::code))]
    pub code: String,
    #[validate(exists(Customer::id))]
    pub customer_id: Option<u64>,
    #[validate(required, min_value(1))]
    pub items_count: u32,
    #[validate(required, min_value(0))]
    pub total: i64,
    #[validate(required)]
    pub status: OrderStatus,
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
    #[validate(required, min_value(1))]
    pub items_count: Sometimes<u32>,
    #[validate(required, min_value(0))]
    pub total: Sometimes<i64>,
    #[validate(required)]
    pub status: Sometimes<OrderStatus>,
    #[validate(required)]
    pub placed_at: Sometimes<Timestamp>,
}
