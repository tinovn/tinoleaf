//! Tổng quan của Shop: bốn con số theo kỳ đang chọn, biểu đồ doanh thu theo ngày và năm đơn mới nhất.
//! Số đếm qua `query(user)` của từng resource, nên người dùng chỉ thấy số của bản ghi mình được xem.

use laravel::time::{Timestamp, ToSpan};
use tinoleaf::prelude::*;

use super::resources::{CustomerResource, OrderResource, ProductResource, status_badge};
use crate::models::{Customer, Order, OrderStatus, Product, User};

/// Còn dưới số này là sắp hết hàng.
const LOW_STOCK: i32 = 10;

// docs:start dashboard-widgets
/// Doanh thu, đơn hàng, giá trị đơn trung bình theo kỳ đang chọn (có thể so với kỳ trước) và sản phẩm sắp hết.
pub fn numbers() -> StatsWidget<User> {
    StatsWidget::make("so-lieu")
        .span(WidgetSpan::Full)
        .can_view(sees_every_number)
        .stat(
            Stat::money("Doanh thu", revenue)
                .icon(Icon::Coins)
                .color(Color::Success),
        )
        .stat(
            Stat::number("Đơn hàng", orders)
                .icon(Icon::Clipboard)
                .color(Color::Info),
        )
        .stat(
            Stat::money("Giá trị đơn trung bình", average_order_value)
                .icon(Icon::Card)
                .color(Color::Neutral),
        )
        .stat(
            Stat::number("Sắp hết hàng", low_stock)
                .icon(Icon::Cube)
                .color(Color::Warning),
        )
}

/// Năm đơn mới nhất trong kỳ đang chọn, link "Tất cả" sang danh sách đơn.
pub fn latest_orders() -> TableWidget<OrderResource> {
    TableWidget::<OrderResource>::latest("don-moi", 5)
        .title("Đơn mới nhất")
        .span(WidgetSpan::Full)
        .query_with_context(|query, ctx| {
            if let Some(period) = ctx.period() {
                query
                    .filter(Order::placed_at.ge(period.start))
                    .filter(Order::placed_at.lt(period.end))
            } else {
                query
            }
        })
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

// docs:start pending-orders-widget
/// Năm đơn đang chờ xử lý mới nhất: thu hẹp thêm sau `OrderResource::query(user)`.
pub fn pending_orders() -> TableWidget<OrderResource> {
    TableWidget::<OrderResource>::latest("don-cho-xac-nhan", 5)
        .title("Đơn chờ xử lý")
        .span(WidgetSpan::Full)
        .query(|query, _user| query.filter(Order::status.eq(OrderStatus::New)))
        .column(TextColumn::make(Order::code).label("Đơn").mono())
        .column(
            TextColumn::make(Order::customer_id)
                .label("Khách")
                .relationship(Customer::name),
        )
        .column(TextColumn::make(Order::note).label("Ghi chú").limit(40))
        .column(MoneyColumn::make(Order::total).label("Tổng"))
        .column(DateColumn::make(Order::placed_at).label("Lúc đặt"))
}
// docs:end

/// The numbers count orders, customers and products: only for someone who may list all three.
fn sees_every_number(user: &User) -> bool {
    OrderResource::can_view_any(user) && CustomerResource::can_view_any(user) && ProductResource::can_view_any(user)
}

async fn revenue(context: WidgetContext<User>) -> laravel::Result<StatValue> {
    let (current, previous) = active_windows(&context)?;
    let rows = OrderResource::query(&context.user)
        .filter(Order::placed_at.ge(current.0))
        .filter(Order::placed_at.lt(current.1))
        .filter(Order::status.is_in([OrderStatus::New, OrderStatus::Ship, OrderStatus::Paid]))
        .get()
        .await?;
    let now: i64 = rows.iter().map(|item| item.total).sum();
    let spark = bucket_sparkline(
        current,
        context.timezone(),
        rows.iter().map(|item| (item.placed_at, item.total)),
    )?;
    let mut value = StatValue::new(now).sparkline(spark);
    if let Some((prev_start, prev_end)) = previous {
        let prev_totals = OrderResource::query(&context.user)
            .filter(Order::placed_at.ge(prev_start))
            .filter(Order::placed_at.lt(prev_end))
            .filter(Order::status.is_in([OrderStatus::New, OrderStatus::Ship, OrderStatus::Paid]))
            .pluck(Order::total)
            .await?;
        let before: i64 = prev_totals.iter().sum();
        value = value.compare_previous(now as f64, before as f64);
    }
    Ok(value)
}

async fn orders(context: WidgetContext<User>) -> laravel::Result<StatValue> {
    let (current, previous) = active_windows(&context)?;
    let count = async |from: Timestamp, to: Timestamp| -> laravel::Result<u64> {
        OrderResource::query(&context.user)
            .filter(Order::placed_at.ge(from))
            .filter(Order::placed_at.lt(to))
            .count()
            .await
    };
    let now = count(current.0, current.1).await?;
    let waiting = OrderResource::query(&context.user)
        .filter(Order::placed_at.ge(current.0))
        .filter(Order::placed_at.lt(current.1))
        .filter(Order::status.eq(OrderStatus::New))
        .count()
        .await?;
    let mut value = StatValue::new(now).description(format!("{waiting} chờ xử lý"));
    if let Some((prev_start, prev_end)) = previous {
        let before = count(prev_start, prev_end).await?;
        value = value.compare_previous(now as f64, before as f64);
    }
    Ok(value)
}

async fn average_order_value(context: WidgetContext<User>) -> laravel::Result<StatValue> {
    let (current, previous) = active_windows(&context)?;
    let rows = OrderResource::query(&context.user)
        .filter(Order::placed_at.ge(current.0))
        .filter(Order::placed_at.lt(current.1))
        .filter(Order::status.is_in([OrderStatus::New, OrderStatus::Ship, OrderStatus::Paid]))
        .get()
        .await?;
    let now = if rows.is_empty() {
        0
    } else {
        let sum: i64 = rows.iter().map(|item| item.total).sum();
        sum / rows.len() as i64
    };
    let spark = bucket_average_sparkline(
        current,
        context.timezone(),
        rows.iter().map(|item| (item.placed_at, item.total)),
    )?;
    let mut value = StatValue::new(now).sparkline(spark);
    if let Some((prev_start, prev_end)) = previous {
        let prev_totals = OrderResource::query(&context.user)
            .filter(Order::placed_at.ge(prev_start))
            .filter(Order::placed_at.lt(prev_end))
            .filter(Order::status.is_in([OrderStatus::New, OrderStatus::Ship, OrderStatus::Paid]))
            .pluck(Order::total)
            .await?;
        let before = if prev_totals.is_empty() {
            0
        } else {
            let sum: i64 = prev_totals.iter().sum();
            sum / prev_totals.len() as i64
        };
        value = value.compare_previous(now as f64, before as f64);
    }
    Ok(value)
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

// docs:start chart-widget
/// Biểu đồ doanh thu theo ngày: chỉ cộng đơn đã thanh toán (`paid`), gom theo ngày ở múi giờ panel theo kỳ của trang.
pub fn revenue_chart() -> ChartWidget<User> {
    ChartWidget::<User>::make("revenue-chart", "Doanh thu theo ngày")
        .subtitle("Đơn đã thanh toán theo múi giờ cửa hàng")
        .bar()
        .span(WidgetSpan::Main)
        .money("VND")
        .y_axis(true)
        .highlight_last(true)
        .every(2)
        .table_view(true)
        .csv_download(true)
        .can_view(OrderResource::can_view_any)
        .load(daily_revenue)
}

/// Cơ cấu đơn hàng theo trạng thái trong kỳ đang chọn (biểu đồ tròn Donut kèm bảng số và tải CSV).
pub fn orders_by_status() -> ChartWidget<User> {
    ChartWidget::<User>::make("orders-by-status", "Tỷ trọng đơn theo trạng thái")
        .donut()
        .span(WidgetSpan::Side)
        .number()
        .table_view(true)
        .csv_download(true)
        .can_view(OrderResource::can_view_any)
        .load(status_breakdown)
}

async fn status_breakdown(context: WidgetContext<User>) -> laravel::Result<ChartData> {
    let (current, _) = active_windows(&context)?;
    let statuses = OrderResource::query(&context.user)
        .filter(Order::placed_at.ge(current.0))
        .filter(Order::placed_at.lt(current.1))
        .pluck(Order::status)
        .await?;

    let order_statuses = [
        (OrderStatus::Paid, "Đã thanh toán"),
        (OrderStatus::Ship, "Đang giao"),
        (OrderStatus::New, "Chờ xử lý"),
        (OrderStatus::Cancel, "Đã huỷ"),
        (OrderStatus::Refund, "Hoàn tiền"),
    ];
    let mut counts = [0_i64; 5];
    for status in statuses {
        if let Some(idx) = order_statuses.iter().position(|(s, _)| *s == status) {
            counts[idx] += 1;
        }
    }
    let total: i64 = counts.iter().sum();
    let labels = order_statuses.iter().map(|(_, label)| *label);
    Ok(ChartData::new(labels)
        .summary(format_grouped(total))
        .series(ChartSeries::new("Số đơn", counts)))
}

async fn daily_revenue(context: WidgetContext<User>) -> laravel::Result<ChartData> {
    let tz = context.timezone();
    let (start_ts, end_ts, days, prev_window) = if let Some(period) = context.period() {
        (period.start, period.end, period.days as usize, period.previous)
    } else {
        let days = 14usize;
        let now = laravel::now().in_tz(tz)?;
        let today_start = now.start_of_day()?;
        let start = today_start.checked_sub(((days - 1) as i64).days())?.start_of_day()?;
        let end = today_start.checked_add(1.day())?.start_of_day()?;
        let prev_start = start.checked_sub((days as i64).days())?.start_of_day()?;
        (
            start.timestamp(),
            end.timestamp(),
            days,
            Some((prev_start.timestamp(), start.timestamp())),
        )
    };

    let start_local = start_ts.in_tz(tz)?;
    let mut dates = Vec::with_capacity(days);
    let mut labels = Vec::with_capacity(days);
    for offset in 0..days {
        let day = start_local.checked_add((offset as i64).days())?;
        dates.push(day.date());
        labels.push(format!("{:02}/{:02}", day.day(), day.month()));
    }

    let paid_orders = OrderResource::query(&context.user)
        .filter(Order::status.eq(OrderStatus::Paid))
        .filter(Order::placed_at.ge(start_ts))
        .filter(Order::placed_at.lt(end_ts))
        .get()
        .await?;

    let mut totals = vec![0_i64; days];
    for item in paid_orders {
        let local_date = item.placed_at.in_tz(tz)?.date();
        if let Some(index) = dates.iter().position(|date| *date == local_date) {
            totals[index] += item.total;
        }
    }

    let total: i64 = totals.iter().sum();
    let mut data = ChartData::new(labels)
        .summary(format_vnd(total))
        .series(ChartSeries::new("Doanh thu", totals).color(Color::Success));

    if let Some((prev_start, prev_end)) = prev_window {
        let prev_totals = OrderResource::query(&context.user)
            .filter(Order::status.eq(OrderStatus::Paid))
            .filter(Order::placed_at.ge(prev_start))
            .filter(Order::placed_at.lt(prev_end))
            .pluck(Order::total)
            .await?;
        let previous: i64 = prev_totals.iter().sum();
        if let Some((delta, tone)) = format_delta(total, previous) {
            data = data.delta(delta).delta_tone(tone);
        }
    }
    Ok(data)
}
// docs:end

fn format_grouped(amount: i64) -> String {
    let negative = amount < 0;
    let digits = amount.unsigned_abs().to_string();
    let mut grouped = String::with_capacity(digits.len() + digits.len() / 3);
    for (idx, ch) in digits.chars().enumerate() {
        let remaining = digits.len() - idx;
        if idx > 0 && remaining.is_multiple_of(3) {
            grouped.push('.');
        }
        grouped.push(ch);
    }
    if negative { format!("-{grouped}") } else { grouped }
}

fn format_vnd(amount: i64) -> String {
    format!("{} đ", format_grouped(amount))
}

/// Gom dữ liệu theo ngày trong kỳ `[start, end)` thành tối đa 60 điểm cho `StatValue::sparkline`.
fn bucket_sparkline(
    window: Period,
    tz: &str,
    items: impl IntoIterator<Item = (Timestamp, i64)>,
) -> laravel::Result<Vec<i64>> {
    let start_local = window.0.in_tz(tz)?;
    let end_local = window.1.in_tz(tz)?;
    let mut dates = Vec::new();
    let mut cursor = start_local.start_of_day()?;
    let end_date = end_local.date();
    while cursor.date() < end_date && dates.len() < 732 {
        dates.push(cursor.date());
        cursor = cursor.checked_add(1.day())?;
    }
    let days = dates.len();
    if days < 2 {
        return Ok(Vec::new());
    }
    let bucket_size = days.div_ceil(60).max(1);
    let bucket_count = days.div_ceil(bucket_size);
    let mut buckets = vec![0_i64; bucket_count];
    for (ts, amount) in items {
        let local_date = ts.in_tz(tz)?.date();
        if let Some(day_idx) = dates.iter().position(|d| *d == local_date) {
            buckets[day_idx / bucket_size] += amount;
        }
    }
    Ok(buckets)
}

/// Tính giá trị đơn trung bình theo từng khoảng trong kỳ `[start, end)` cho `StatValue::sparkline`;
/// bỏ qua khoảng không có đơn để không vẽ thành 0.
fn bucket_average_sparkline(
    window: Period,
    tz: &str,
    items: impl IntoIterator<Item = (Timestamp, i64)>,
) -> laravel::Result<Vec<i64>> {
    let start_local = window.0.in_tz(tz)?;
    let end_local = window.1.in_tz(tz)?;
    let mut dates = Vec::new();
    let mut cursor = start_local.start_of_day()?;
    let end_date = end_local.date();
    while cursor.date() < end_date && dates.len() < 732 {
        dates.push(cursor.date());
        cursor = cursor.checked_add(1.day())?;
    }
    let days = dates.len();
    if days < 2 {
        return Ok(Vec::new());
    }
    let bucket_size = days.div_ceil(60).max(1);
    let bucket_count = days.div_ceil(bucket_size);
    let mut sums = vec![0_i64; bucket_count];
    let mut counts = vec![0_i64; bucket_count];
    for (ts, amount) in items {
        let local_date = ts.in_tz(tz)?.date();
        if let Some(day_idx) = dates.iter().position(|d| *d == local_date) {
            let bucket = day_idx / bucket_size;
            sums[bucket] += amount;
            counts[bucket] += 1;
        }
    }
    Ok(sums
        .into_iter()
        .zip(counts)
        .filter(|&(_, count)| count > 0)
        .map(|(sum, count)| sum / count)
        .collect())
}

fn format_delta(now: i64, before: i64) -> Option<(String, Color)> {
    if before <= 0 {
        return None;
    }
    let percent = (now - before) as f64 / (before as f64) * 100.0;
    let rounded = (percent * 10.0).round() / 10.0 + 0.0;
    let sign = if rounded > 0.0 { "+" } else { "" };
    let label = format!("{sign}{rounded:.1}%").replace('.', ",");
    let tone = if rounded > 0.0 {
        Color::Success
    } else if rounded < 0.0 {
        Color::Danger
    } else {
        Color::Neutral
    };
    Some((label, tone))
}

type Period = (Timestamp, Timestamp);

fn active_windows(context: &WidgetContext<User>) -> laravel::Result<(Period, Option<Period>)> {
    if let Some(period) = context.period() {
        return Ok(((period.start, period.end), period.previous));
    }
    let (this_month, last_month) = months(&context.timezone)?;
    Ok((this_month, Some(last_month)))
}

/// Tháng này `[đầu tháng này, đầu tháng sau)` và cùng kỳ tháng trước `[đầu tháng trước, giờ này một tháng
/// trước)`, theo múi giờ của panel — dùng khi widget được gọi trực tiếp không qua bộ chọn kỳ.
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
