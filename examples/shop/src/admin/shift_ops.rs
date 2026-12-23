//! Trang tuỳ biến Vận hành ca (`kind = "custom"`): gom KPI trong ca, bảng đơn chờ xác nhận kế thừa
//! `OrderResource::query(user)`, sổ bàn giao ca lưu cache và nút nhắc bếp trên cùng một màn hình.

use laravel::time::ToSpan;
use serde::Serialize;
use serde_json::json;
use tinoleaf::prelude::*;

use super::resources::{OrderResource, ProductResource};
use crate::models::{Customer, Order, OrderStatus, Product, User};
use crate::policies::{AdminPolicy, OrderPolicy};

const LOW_STOCK: i32 = 10;
const SHIFT_HANDOVER_KEY: &str = "shop:shift_handover";

#[derive(Clone, Serialize)]
#[laravel::input]
#[validate(authenticated)]
pub struct ShiftHandoverInput {
    #[validate(required, one_of(["morning", "evening"]))]
    pub shift: String,
    #[validate(required, max_length(500))]
    pub note: String,
}

// docs:start custom-page-shift-ops
pub fn shift_ops_page() -> CustomPage<User> {
    CustomPage::make("shift-ops", "Vận hành ca")
        .icon(Icon::Activity)
        .description("Đơn cần xử lý ngay trong ca và sổ bàn giao giữa các ca trực.")
        .can_access(AdminPolicy::view_panel)
        .navigation_badge(|user| {
            let allowed = OrderResource::can_view_any(user);
            let query = OrderResource::query(user).filter(Order::status.eq(OrderStatus::New));
            async move {
                if !allowed {
                    return Ok(None);
                }
                let pending = query.count().await?;
                Ok((pending > 0).then_some(pending))
            }
        })
        .header_action(
            HeaderAction::make("ping-kitchen", "Nhắc bếp nhận đơn")
                .icon(Icon::Bell)
                .color(Color::Info)
                .can_run(OrderPolicy::view_any)
                .handle(|_ctx| async move { Ok(ActionOutcome::success("Đã gửi nhắc nhở tới quầy bếp")) }),
        )
        .widgets("shift-kpis", [shift_summary_widget()])
        .table(
            PageTable::<OrderResource>::make("urgent-orders", "Đơn chờ xác nhận")
                .description("Chỉ hiện đơn ở trạng thái Chờ xử lý thuộc phạm vi của bạn.")
                .narrow(|query, _user| query.filter(Order::status.eq(OrderStatus::New)))
                .table(|table| {
                    table
                        .column(TextColumn::make(Order::code).label("Mã đơn").mono())
                        .column(
                            TextColumn::make(Order::customer_id)
                                .label("Khách hàng")
                                .belongs_to(Customer::name),
                        )
                        .column(MoneyColumn::make(Order::total).label("Tổng").vnd())
                        .view_action()
                        .per_page(10)
                }),
        )
        .form(
            PageForm::<ShiftHandoverInput, User>::make("handover-note", "Sổ bàn giao ca")
                .submit_label("Lưu bàn giao")
                .can_save(OrderPolicy::view_any)
                .form(|form| {
                    form.section(
                        Section::make("Ghi chú ca hiện tại")
                            .columns(2)
                            .field(
                                Select::make_untyped("shift")
                                    .label("Ca trực")
                                    .options([("morning", "Ca sáng"), ("evening", "Ca tối")])
                                    .required(),
                            )
                            .field(
                                Textarea::make_untyped("note")
                                    .label("Nội dung bàn giao")
                                    .rows(3)
                                    .max_length(500)
                                    .required(),
                            ),
                    )
                })
                .fill(|_ctx| async move {
                    if let Some(saved) = laravel::cache::get::<ShiftHandoverInput>(SHIFT_HANDOVER_KEY).await? {
                        return Ok(json!({
                            "shift": saved.shift,
                            "note": saved.note,
                        }));
                    }
                    Ok(json!({
                        "shift": "morning",
                        "note": "",
                    }))
                })
                .save(|_ctx, input: ShiftHandoverInput| async move {
                    laravel::cache::put(SHIFT_HANDOVER_KEY, &input, 24.hours()).await?;
                    Ok(ActionOutcome::success("Đã lưu sổ bàn giao ca"))
                }),
        )
}
// docs:end

pub fn shift_summary_widget() -> StatsWidget<User> {
    StatsWidget::make("shift-summary")
        .span(WidgetSpan::Full)
        .can_view(|user| OrderResource::can_view_any(user) && ProductResource::can_view_any(user))
        .stat(
            Stat::number("Đơn mới trong ca", waiting_orders)
                .icon(Icon::Clipboard)
                .color(Color::Info),
        )
        .stat(
            Stat::number("Tồn kho sắp hết", running_low_products)
                .icon(Icon::Cube)
                .color(Color::Warning),
        )
        .stat(
            Stat::money("Doanh thu hôm nay", today_revenue)
                .icon(Icon::Coins)
                .color(Color::Success),
        )
}

async fn waiting_orders(context: WidgetContext<User>) -> laravel::Result<StatValue> {
    let count = OrderResource::query(&context.user)
        .filter(Order::status.eq(OrderStatus::New))
        .count()
        .await?;
    Ok(StatValue::new(count))
}

async fn running_low_products(context: WidgetContext<User>) -> laravel::Result<StatValue> {
    let low = ProductResource::query(&context.user)
        .filter(Product::stock.lt(LOW_STOCK))
        .count()
        .await?;
    Ok(StatValue::new(low))
}

async fn today_revenue(context: WidgetContext<User>) -> laravel::Result<StatValue> {
    let now = laravel::now().in_tz(context.timezone())?;
    let today_start = now.start_of_day()?;
    let tomorrow_start = today_start.checked_add(1.day())?.start_of_day()?;
    let totals = OrderResource::query(&context.user)
        .filter(Order::placed_at.ge(today_start.timestamp()))
        .filter(Order::placed_at.lt(tomorrow_start.timestamp()))
        .filter(Order::status.is_in([OrderStatus::New, OrderStatus::Ship, OrderStatus::Paid]))
        .pluck(Order::total)
        .await?;
    let sum: i64 = totals.iter().sum();
    Ok(StatValue::new(sum))
}
