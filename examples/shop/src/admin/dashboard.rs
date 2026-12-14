//! Tổng quan của Shop: bốn con số của tháng này và năm đơn mới nhất. Số đếm qua `query(user)` của từng
//! resource, nên người dùng chỉ thấy số của bản ghi mình được xem.

use laravel::time::{Timestamp, ToSpan};
use tinoleaf::prelude::*;

use super::resources::{CustomerResource, OrderResource, ProductResource, status_badge};
use crate::models::{Customer, Order, OrderStatus, Product, User};

/// Còn dưới số này là sắp hết hàng.
const LOW_STOCK: i32 = 10;

// docs:start dashboard-widgets
/// Doanh thu, đơn, khách mới của tháng này so với cùng kỳ tháng trước, và sản phẩm sắp hết.
pub fn numbers() -> StatsWidget<User> {
    StatsWidget::make("so-lieu")
        .can_view(sees_every_number)
        .stat(
            Stat::money("Doanh thu tháng", revenue)
                .icon(Icon::Coins)
                .color(Color::Success),
        )
        .stat(
            Stat::number("Đơn hàng", orders)
                .icon(Icon::Clipboard)
                .color(Color::Info),
        )
        .stat(
            Stat::number("Khách mới", new_customers)
                .icon(Icon::Users)
                .color(Color::Neutral),
        )
        .stat(
            Stat::number("Sắp hết hàng", low_stock)
                .icon(Icon::Cube)
                .color(Color::Warning),
        )
}

/// Năm đơn mới nhất, link "Tất cả" sang danh sách đơn.
pub fn latest_orders() -> TableWidget<OrderResource> {
    TableWidget::<OrderResource>::latest("don-moi", 5)
        .title("Đơn mới nhất")
        .span(WidgetSpan::Main)
        .column(TextColumn::make(Order::code).label("Đơn").mono())
        .column(
            TextColumn::make(Order::customer_id)
                .label("Khách")
                .relationship(Customer::name),
        )
        .column(MoneyColumn::make(Order::total).label("Tổng"))
        .column(status_badge())
        .column(DateColumn::make(Order::placed_at).label("Lúc đặt"))
}

/// The numbers count orders, customers and products: only for someone who may list all three.
fn sees_every_number(user: &User) -> bool {
    OrderResource::can_view_any(user) && CustomerResource::can_view_any(user) && ProductResource::can_view_any(user)
}

async fn revenue(context: WidgetContext<User>) -> laravel::Result<StatValue> {
    let (this_month, last_month) = months(&context.timezone)?;
    let sum = async |from: Timestamp, to: Timestamp| -> laravel::Result<i64> {
        let totals = OrderResource::query(&context.user)
            .filter(Order::placed_at.ge(from))
            .filter(Order::placed_at.lt(to))
            .filter(Order::status.is_in([OrderStatus::New, OrderStatus::Ship, OrderStatus::Paid]))
            .pluck(Order::total)
            .await?;
        Ok(totals.iter().sum())
    };
    let now = sum(this_month.0, this_month.1).await?;
    let before = sum(last_month.0, last_month.1).await?;
    Ok(with_trend(StatValue::new(now), now as f64, before as f64).description("so với cùng kỳ tháng trước"))
}

async fn orders(context: WidgetContext<User>) -> laravel::Result<StatValue> {
    let (this_month, last_month) = months(&context.timezone)?;
    let count = async |from: Timestamp, to: Timestamp| -> laravel::Result<u64> {
        OrderResource::query(&context.user)
            .filter(Order::placed_at.ge(from))
            .filter(Order::placed_at.lt(to))
            .count()
            .await
    };
    let now = count(this_month.0, this_month.1).await?;
    let before = count(last_month.0, last_month.1).await?;
    let waiting = OrderResource::query(&context.user)
        .filter(Order::status.eq(OrderStatus::New))
        .count()
        .await?;
    Ok(with_trend(StatValue::new(now), now as f64, before as f64).description(format!("{waiting} chờ xử lý")))
}

async fn new_customers(context: WidgetContext<User>) -> laravel::Result<StatValue> {
    let (this_month, last_month) = months(&context.timezone)?;
    let count = async |from: Timestamp, to: Timestamp| -> laravel::Result<u64> {
        CustomerResource::query(&context.user)
            .filter(Customer::created_at.ge(from))
            .filter(Customer::created_at.lt(to))
            .count()
            .await
    };
    let now = count(this_month.0, this_month.1).await?;
    let before = count(last_month.0, last_month.1).await?;
    Ok(with_trend(StatValue::new(now), now as f64, before as f64))
}

async fn low_stock(context: WidgetContext<User>) -> laravel::Result<StatValue> {
    let low = ProductResource::query(&context.user)
        .filter(Product::stock.lt(LOW_STOCK))
        .count()
        .await?;
    let out = ProductResource::query(&context.user)
        .filter(Product::stock.le(0))
        .count()
        .await?;
    let value = StatValue::new(low).description(format!("{out} hết hẳn"));
    Ok(if low > 0 {
        value.badge("Cần nhập", Color::Warning)
    } else {
        value
    })
}
// docs:end

/// Tháng này `[đầu tháng này, đầu tháng sau)` và cùng kỳ tháng trước `[đầu tháng trước, giờ này một tháng
/// trước)`, theo múi giờ của panel: ngày 14 so với 14 ngày đầu tháng trước, không so với cả tháng.
type Period = (Timestamp, Timestamp);

fn months(timezone: &str) -> laravel::Result<(Period, Period)> {
    let now = laravel::now().in_tz(timezone)?;
    let start = now.first_of_month()?.start_of_day()?;
    let next = start.checked_add(1.month())?;
    let previous = start.checked_sub(1.month())?;
    let a_month_ago = now.checked_sub(1.month())?;
    Ok((
        (start.timestamp(), next.timestamp()),
        (previous.timestamp(), a_month_ago.timestamp()),
    ))
}

/// Phần trăm thay đổi so với cùng kỳ tháng trước; kỳ trước bằng 0 thì không có chip.
fn with_trend(value: StatValue, now: f64, before: f64) -> StatValue {
    if before > 0.0 {
        value.trend((now - before) / before * 100.0)
    } else {
        value
    }
}
