//! Resource Tinoleaf cho `Order`, sinh bởi `make:tinoleaf-resource --generate` rồi sửa tay: nhãn tiếng
//! Việt, và trạng thái (enum, lệnh sinh mã để ngoài) thêm tay thành nhãn màu, bộ lọc và ô chọn.
//!
//! Không đưa vào bảng, form và input: `id`, `created_at`, `updated_at` (app tự đặt).

use laravel::db::Builder;
use laravel::model::{Column, create, update};
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use tinoleaf::notifications::PanelNotification;
use tinoleaf::prelude::*;

use crate::config::admin::Admin;
use crate::models::{Customer, Order, OrderStatus, User};
use crate::policies::{CustomerPolicy, OrderPolicy};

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

// docs:start order-custom-actions
/// Dữ liệu hộp thoại của thao tác "Huỷ đơn".
#[laravel::input]
#[validate(authenticated)]
pub struct CancelOrderInput {
    #[validate(required, min_length(10), max_length(500))]
    pub reason: String,
    #[serde(default)]
    pub restock: bool,
}

fn order_view_href(id: u64) -> String {
    let base = laravel::config().section::<Admin>().normalized_path();
    format!("{base}/orders/{id}")
}

/// Gửi thông báo panel `admin` tới mọi quản trị viên; lỗi ghi log và không làm hỏng thao tác.
async fn notify_admins(notification: PanelNotification) {
    let admins = match User::query().filter(User::is_admin.eq(true)).get().await {
        Ok(admins) => admins,
        Err(error) => {
            tracing::warn!(%error, "shop: không tải được danh sách quản trị viên để gửi thông báo");
            return;
        }
    };
    for admin in &admins {
        if let Err(error) = notification.clone().send("admin", admin).await {
            tracing::warn!(user_id = admin.id, %error, "shop: không gửi được thông báo đơn hàng");
        }
    }
}

fn confirm_order_action() -> Action<Order, User> {
    Action::make("confirm-order", "Xác nhận & giao")
        .icon(Icon::Check)
        .color(Color::Success)
        .confirm("Xác nhận đơn hàng?", "Đơn sẽ chuyển sang trạng thái Đang giao.")
        .can_run(|user, order: &Order| OrderPolicy::update(user, order) && order.status == OrderStatus::New)
        .handle(|_ctx, mut order: Order| async move {
            update!(order {
                status: OrderStatus::Ship
            })
            .await?;
            notify_admins(
                PanelNotification::success(format!("Đơn #{} đã chuyển sang Đang giao", order.code))
                    .href(order_view_href(order.id)),
            )
            .await;
            Ok(ActionOutcome::success(format!("Đã xác nhận đơn #{}", order.code)))
        })
}

fn cancel_order_action() -> Action<Order, User, TypedInput<CancelOrderInput>> {
    Action::with_input::<CancelOrderInput>("cancel-order", "Huỷ đơn")
        .icon(Icon::Warning)
        .color(Color::Danger)
        .confirm(
            "Huỷ đơn hàng",
            "Nhập lý do huỷ đơn tối thiểu 10 ký tự để lưu lịch sử xử lý.",
        )
        .confirm_label("Huỷ đơn")
        .field(
            Textarea::make_untyped("reason")
                .label("Lý do huỷ")
                .required()
                .max_length(500)
                .rows(3),
        )
        .field(Toggle::make_untyped("restock").label("Hoàn tồn kho").default(true))
        .can_run(|user, order: &Order| {
            OrderPolicy::update(user, order) && !matches!(order.status, OrderStatus::Cancel | OrderStatus::Refund)
        })
        .handle(|_ctx, mut order: Order, input: CancelOrderInput| async move {
            update!(order {
                status: OrderStatus::Cancel
            })
            .await?;
            notify_admins(
                PanelNotification::warning(format!("Đơn #{} đã huỷ", order.code))
                    .body(input.reason.trim())
                    .href(order_view_href(order.id)),
            )
            .await;
            let outcome = ActionOutcome::warning(format!("Đã huỷ đơn #{}", order.code));
            Ok(if input.restock {
                outcome.body("Đã ghi nhận hoàn tồn kho cho đơn hàng.")
            } else {
                outcome
            })
        })
}

fn mark_paid_action() -> BulkCustomAction<Order, User> {
    BulkCustomAction::make("mark-paid", "Đánh dấu đã thanh toán")
        .icon(Icon::Check)
        .color(Color::Success)
        .confirm(
            "Đánh dấu đã thanh toán?",
            "Các đơn đang Chờ xử lý hoặc Đang giao sẽ chuyển sang Đã thanh toán.",
        )
        .can_run(|user, order: &Order| {
            OrderPolicy::update(user, order) && matches!(order.status, OrderStatus::New | OrderStatus::Ship)
        })
        .handle_batch(|_ctx, orders: Vec<Order>| async move {
            let mut updated = 0usize;
            for mut order in orders {
                update!(order {
                    status: OrderStatus::Paid
                })
                .await?;
                updated += 1;
            }
            Ok(ActionOutcome::success(format!(
                "Đã đánh dấu {updated} đơn hàng đã thanh toán"
            )))
        })
}
// docs:end

// docs:start order-row-link-action
fn view_customer_action() -> Action<Order, User> {
    Action::make("view-customer", "Xem khách hàng")
        .icon(Icon::User)
        .can_run(|user, _order: &Order| CustomerPolicy::view_any(user))
        .url(|order: &Order| {
            let customer_id = order.customer_id?;
            let base = laravel::config().section::<Admin>().normalized_path();
            Some(format!("{base}/customers/{customer_id}"))
        })
        .new_tab()
}
// docs:end

/// Đơn của một khách, sửa ngay dưới trang khách: khách do máy chủ gán, nên form không có ô chọn khách.
pub fn customer_order_form(form: Form<Order>) -> Form<Order> {
    form.field(TextInput::make(Order::code).label("Mã đơn").mono().required())
        .field(
            Select::make(Order::status)
                .label("Trạng thái")
                .options(status_choices())
                .required(),
        )
        .field(DateTimePicker::make(Order::placed_at).label("Đặt lúc").required())
        .field(NumberInput::make(Order::items_count).label("Số món").min(1).required())
        .field(MoneyInput::make(Order::total).label("Tổng").required())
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
        // docs:start order-table-customizable
        table
            .customizable()
            // docs:start order-shortcuts-tabs
            .saved_views()
            .tab(TableTab::all("Tất cả").badge())
            .tab(
                TableTab::<Order, User>::make("pending", "Chờ xử lý")
                    .query(|q, _user| q.filter(Order::status.eq(OrderStatus::New)))
                    .badge()
                    .badge_color(Color::Warning),
            )
            .tab(
                TableTab::<Order, User>::make("shipping", "Đang giao")
                    .query(|q, _user| q.filter(Order::status.eq(OrderStatus::Ship)))
                    .badge()
                    .badge_color(Color::Info),
            )
            .tab(
                TableTab::<Order, User>::make("cancelled", "Đã huỷ")
                    .query(|q, _user| q.filter(Order::status.eq(OrderStatus::Cancel))),
            )
            // docs:end
            // docs:start order-table-columns
            // docs:start order-code-link
            .column(
                TextColumn::make(Order::code)
                    .label("Đơn")
                    .mono()
                    .searchable()
                    .sortable()
                    .url(|order: &Order| Some(order_view_href(order.id))),
            )
            // docs:end
            .column(
                TextColumn::make(Order::customer_id)
                    .label("Khách hàng")
                    .belongs_to(Customer::name)
                    .sortable()
                    .searchable(),
            )
            .column(
                NumberColumn::make(Order::items_count)
                    .label("Số món")
                    .suffix("món")
                    .hide_below(Breakpoint::Md),
            )
            // docs:start order-column-summaries
            .column(
                MoneyColumn::make(Order::total)
                    .label("Tổng")
                    .sortable()
                    .editable()
                    .sum()
                    .avg(),
            )
            // docs:end
            .column(status_badge().editable())
            .column(DateColumn::make(Order::placed_at).label("Lúc đặt").sortable())
            .column(TextColumn::make(Order::note).label("Ghi chú").limit(40))
            // docs:end
            .default_hidden(["note"])
            // docs:end
            // docs:start order-advanced-filters
            .filter(
                SelectFilter::make(Order::status)
                    .label("Trạng thái")
                    .options(status_choices()),
            )
            .filter(DateRangeFilter::make(Order::placed_at).label("Ngày đặt").presets())
            .advanced_filters()
            .advanced_filter_field(FilterField::text(Order::note).label("Ghi chú"))
            // docs:end
            .default_sort(Order::placed_at, SortDirection::Desc)
            .action(ViewAction)
            .action(view_customer_action())
            .action(confirm_order_action())
            .action(cancel_order_action())
            .action(EditAction)
            .action(DeleteAction)
            .bulk_action(mark_paid_action())
            .bulk_action(BulkDeleteAction)
            .export_csv(
                CsvExport::make()
                    .filename("don-hang.csv")
                    .can_export(OrderPolicy::view_any),
            )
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
                .field(
                    DateTimePicker::make(Order::placed_at)
                        .label("Đặt lúc")
                        .lunar()
                        .required(),
                )
                .field(Textarea::make(Order::note).label("Ghi chú").rows(3)),
        )
        .section(
            Section::make("Tiền")
                .aside()
                .field(NumberInput::make(Order::items_count).label("Số món").min(1).required())
                .field(
                    MoneyInput::make(Order::total)
                        .label("Tổng")
                        .in_words()
                        .required()
                        .disabled_when(When::is_in(Order::status, ["cancel", "refund"])),
                ),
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
                    .entry(DateEntry::make(Order::placed_at).label("Đặt lúc").lunar())
                    .entry(
                        TextEntry::make(Order::note)
                            .label("Ghi chú")
                            .placeholder("Không có")
                            .column_span_full(),
                    ),
            )
            .section(
                InfolistSection::make("Giá trị đơn")
                    .aside()
                    .entry(NumberEntry::make(Order::items_count).label("Số món").suffix("món"))
                    .entry(MoneyEntry::make(Order::total).label("Tổng cộng").in_words()),
            )
    }
    // docs:end

    fn globally_searchable_columns() -> &'static [Column<Order, String>] {
        &[Order::code]
    }

    fn global_search_subtitle(record: &Order) -> Option<String> {
        // Nhãn trạng thái, như cột Trạng thái của bảng.
        let value = serde_json::to_value(record.status).ok()?;
        STATUSES
            .iter()
            .find(|(stored, _, _)| value.as_str() == Some(*stored))
            .map(|(_, label, _)| (*label).to_owned())
    }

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

    fn header_actions() -> Vec<ResourceAction<Order, User>> {
        vec![confirm_order_action().into(), cancel_order_action().into()]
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
    #[validate(max_length(1_000))]
    pub note: Option<String>,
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
    #[validate(max_length(1_000))]
    pub note: Sometimes<Option<String>>,
    #[validate(required)]
    pub placed_at: Sometimes<Timestamp>,
}
