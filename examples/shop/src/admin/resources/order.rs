//! Resource Tinoleaf cho `Order`, sinh bởi `make:tinoleaf-resource --generate` rồi sửa tay: nhãn tiếng
//! Việt, và trạng thái (enum, lệnh sinh mã để ngoài) thêm tay thành nhãn màu, bộ lọc và ô chọn.
//!
//! Không đưa vào bảng, form và input: `id`, `created_at`, `updated_at` (app tự đặt).

use laravel::db::{self, Builder, Expr, FromRow, Row as DbRow};
use laravel::model::{Column, create, update};
use laravel::numeric::Decimal;
use laravel::time::{Timestamp, ToSpan};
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

    // docs:start order-list-kpis
    /// Dải số liệu cố định đầu danh sách đơn hàng (1 câu SQL gộp trên `Self::query`) kèm biểu đồ 14 ngày đóng sẵn.
    fn list_kpis() -> Option<ListKpis<User>> {
        Some(
            ListKpis::new()
                .kpi(
                    ListKpi::number("pending", "Chờ xử lý")
                        .icon(Icon::Clock)
                        .color(Color::Warning)
                        .filter_tab("pending"),
                )
                .kpi(
                    ListKpi::number("shipping", "Đang giao")
                        .icon(Icon::Send)
                        .color(Color::Info)
                        .filter_tab("shipping"),
                )
                .kpi(
                    ListKpi::money("paid-revenue", "Doanh thu đã thanh toán", "VND")
                        .icon(Icon::Coins)
                        .color(Color::Success),
                )
                .kpi(
                    ListKpi::number("cancelled", "Đã huỷ")
                        .icon(Icon::Warning)
                        .color(Color::Neutral)
                        .filter_tab("cancelled"),
                )
                .load_batch(load_order_kpis)
                .chart(orders_list_trend_chart()),
        )
    }
    // docs:end
}

struct OrderKpiAggregateRow {
    pending: i64,
    shipping: i64,
    paid_revenue: i64,
    cancelled: i64,
}

impl FromRow for OrderKpiAggregateRow {
    fn from_row(row: &DbRow) -> laravel::Result<Self> {
        Ok(Self {
            pending: decode_kpi_i64(row, 0)?,
            shipping: decode_kpi_i64(row, 1)?,
            paid_revenue: decode_kpi_i64(row, 2)?,
            cancelled: decode_kpi_i64(row, 3)?,
        })
    }
}

fn decode_kpi_i64(row: &DbRow, idx: usize) -> laravel::Result<i64> {
    if let Ok(opt) = row.try_get::<Option<i64>>(idx) {
        return Ok(opt.unwrap_or(0));
    }
    if let Ok(opt) = row.try_get::<Option<u64>>(idx) {
        return match opt {
            None => Ok(0),
            Some(v) => i64::try_from(v).map_err(|_| laravel::abort_with(500, "KPI aggregate overflows i64")),
        };
    }
    match row.try_get::<Option<Decimal>>(idx)? {
        None => Ok(0),
        Some(dec) => {
            let text = dec.to_string();
            let (int_part, frac_part) = match text.split_once('.') {
                Some((whole, frac)) => (whole, Some(frac)),
                None => (text.as_str(), None),
            };
            if frac_part.is_some_and(|frac| frac.bytes().any(|b| b != b'0')) {
                return Err(laravel::abort_with(
                    500,
                    format!("KPI aggregate expected integer decimal, got `{text}`"),
                ));
            }
            int_part
                .parse::<i64>()
                .map_err(|_| laravel::abort_with(500, format!("KPI aggregate `{text}` overflows i64")))
        }
    }
}

async fn load_order_kpis(
    ctx: WidgetContext<User>,
) -> laravel::Result<Vec<(&'static str, laravel::Result<ListKpiValue>)>> {
    let base = OrderResource::query(&ctx.user).unordered();
    let on = base.on.clone();
    let source = db::sub(base, "_tl_kpi");
    let row = Builder::<()>::new(on, source)
        .select([
            Expr::from(db::raw!("COUNT(CASE WHEN _tl_kpi.status = 'new' THEN 1 END)")).alias("pending"),
            Expr::from(db::raw!("COUNT(CASE WHEN _tl_kpi.status = 'ship' THEN 1 END)")).alias("shipping"),
            Expr::from(db::raw!(
                "COALESCE(SUM(CASE WHEN _tl_kpi.status = 'paid' THEN _tl_kpi.total ELSE 0 END), 0)"
            ))
            .alias("paid_revenue"),
            Expr::from(db::raw!("COUNT(CASE WHEN _tl_kpi.status = 'cancel' THEN 1 END)")).alias("cancelled"),
        ])
        .first::<OrderKpiAggregateRow>()
        .await?
        .unwrap_or(OrderKpiAggregateRow {
            pending: 0,
            shipping: 0,
            paid_revenue: 0,
            cancelled: 0,
        });
    Ok(vec![
        ("pending", Ok(ListKpiValue::new(row.pending))),
        ("shipping", Ok(ListKpiValue::new(row.shipping))),
        ("paid-revenue", Ok(ListKpiValue::new(row.paid_revenue))),
        ("cancelled", Ok(ListKpiValue::new(row.cancelled))),
    ])
}

fn orders_list_trend_chart() -> ChartWidget<User> {
    ChartWidget::<User>::make("orders-list-trend", "Xu hướng đơn hàng 14 ngày")
        .subtitle("Số đơn theo ngày trong 14 ngày gần nhất")
        .line()
        .number()
        .y_axis(true)
        .every(2)
        .table_view(true)
        .csv_download(true)
        .can_view(OrderResource::can_view_any)
        .load(load_orders_list_trend)
}

async fn load_orders_list_trend(ctx: WidgetContext<User>) -> laravel::Result<ChartData> {
    let tz = ctx.timezone();
    let days = 14usize;
    let now = laravel::now().in_tz(tz)?;
    let today_start = now.start_of_day()?;
    let start = today_start.checked_sub(((days - 1) as i64).days())?.start_of_day()?;
    let end = today_start.checked_add(1.day())?.start_of_day()?;

    let mut dates = Vec::with_capacity(days);
    let mut labels = Vec::with_capacity(days);
    for offset in 0..days {
        let day = start.checked_add((offset as i64).days())?;
        dates.push(day.date());
        labels.push(format!("{:02}/{:02}", day.day(), day.month()));
    }

    let placed = OrderResource::query(&ctx.user)
        .filter(Order::placed_at.ge(start.timestamp()))
        .filter(Order::placed_at.lt(end.timestamp()))
        .pluck(Order::placed_at)
        .await?;

    let mut counts = vec![0_i64; days];
    for ts in placed {
        let local_date = ts.in_tz(tz)?.date();
        if let Some(idx) = dates.iter().position(|d| *d == local_date) {
            counts[idx] += 1;
        }
    }
    let total: i64 = counts.iter().sum();
    Ok(ChartData::new(labels)
        .summary(format!("{total} đơn"))
        .series(ChartSeries::new("Số đơn", counts).color(Color::Info)))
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
