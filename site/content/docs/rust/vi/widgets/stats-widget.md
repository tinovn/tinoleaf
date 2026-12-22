---
title: StatsWidget
navTitle: StatsWidget
groupTitle: Widget
description: Hàng thẻ số liệu KPI bất đồng bộ trên trang tổng quan Rust với StatsWidget, Stat::money/number/percent, múi giờ WidgetContext và chip xu hướng.
order: 71
---

`StatsWidget::make(id)` vẽ lưới thẻ số liệu KPI (`KpiGrid`) được tính bất đồng bộ mỗi khi trình duyệt gọi `GET {path}/_widgets/{id}`. Mỗi thẻ nhận closure nhận `WidgetContext<U>` (`user: Arc<U>` và `timezone: String`) trả về `laravel::Result<StatValue>`.

:::showcase widget-stats

## Cách dùng {#cach-dung}

{{snippet:dashboard-widgets}}

## Các tuỳ chọn {#tuy-chon}

### `StatsWidget::make` {#make}

Khởi tạo widget số liệu với `id` chuẩn slug (chữ thường, chữ số và `-`), kiểm trùng bởi `Panel::check`.

```rust check="StatsWidget,make"
StatsWidget::<User>::make("tong-quan")
```

### `title` và `span` {#title-and-span}

Đặt tiêu đề hiển thị phía trên lưới thẻ và độ rộng trên trang tổng quan: `WidgetSpan::Full` (trọn hàng), `WidgetSpan::Main` (2/3) hoặc `WidgetSpan::Side` (1/3).

```rust check="StatsWidget,WidgetSpan,make,title,span,Full"
StatsWidget::<User>::make("tong-quan")
    .title("Tổng quan tháng này")
    .span(WidgetSpan::Full)
```

### `can_view` {#can-view}

Giới hạn người dùng được xem widget ngoài quyền `Panel::access`. Widget bị từ chối sẽ không xuất hiện trong `_schema?page=` và trả `403` trên `GET _widgets/{id}`.

```rust check="StatsWidget,make,can_view"
StatsWidget::<User>::make("tong-quan").can_view(OrderResource::can_view_any)
```

### `stat` và `Stat::number`, `Stat::money`, `Stat::percent` {#stat-constructors}

Thêm từng thẻ số liệu theo đúng thứ tự khai báo: số lượng (`Stat::number`), tiền tệ đơn vị nhỏ nhất mặc định `"VND"` (`Stat::money`), hoặc phần trăm (`Stat::percent`, ví dụ `2.5` vẽ thành `2,5%`).

```rust check="StatsWidget,Stat,StatValue,make,stat,number,money,percent,new"
StatsWidget::<User>::make("tong-quan")
    .stat(Stat::money("Doanh thu", |_ctx| async { Ok(StatValue::new(128_400_000)) }))
    .stat(Stat::number("Đơn hàng", |_ctx| async { Ok(StatValue::new(342)) }))
    .stat(Stat::percent("Tỷ lệ huỷ", |_ctx| async { Ok(StatValue::new(1.8)) }))
```

### `Stat::currency` và `Stat::decimals` {#currency-and-decimals}

Đổi mã tiền tệ ISO 4217 trên `Stat::money` và đặt số chữ số thập phân hiển thị.

```rust check="Stat,StatValue,money,currency,decimals,new"
Stat::<User>::money("Xuất khẩu", |_ctx| async { Ok(StatValue::new(159_900)) })
    .currency("USD")
    .decimals(2)
```

### `Stat::icon`, `Stat::color`, `Stat::description` {#stat-appearance}

Gắn ô biểu tượng hai lớp `Icon`, sắc thái màu `Color` và dòng chú thích cố định dưới con số.

```rust check="Stat,StatValue,Icon,Color,money,icon,color,description,Coins,Success,new"
Stat::<User>::money("Doanh thu", |_ctx| async { Ok(StatValue::new(128_400_000)) })
    .icon(Icon::Coins)
    .color(Color::Success)
    .description("So với tháng trước")
```

### `StatValue::new`, `trend`, `badge`, `description`, `sparkline` {#stat-value}

`StatValue::new` nhận số hữu hạn (`NaN` hoặc vô cực sẽ khiến riêng widget đó trả `500` để không phát JSON lỗi). `.trend(f64)` gắn chip phần trăm tăng/giảm (`+12,1%` xanh, âm màu đỏ, `0,0%` trung tính; vô cực tự bỏ chip); `.badge(label, Color)` ưu tiên cao hơn `.trend(..)`; `.description(..)` ghi đè chú thích của `Stat`; `.sparkline(points)` gắn `2..=60` điểm xu hướng hữu hạn vẽ thành đường nhỏ ngay trong thẻ KPI (mảng `< 2` điểm tự lược bỏ, `> 60` điểm hoặc `NaN`/`Inf` trả lỗi `500` cô lập).

```rust check="StatValue,Color,new,trend,badge,description,sparkline,Warning"
let growing = StatValue::new(128_400_000)
    .trend(12.1)
    .sparkline([12_500_000_i64, 18_400_000, 15_200_000, 22_100_000]);
let alert = StatValue::new(3)
    .badge("Cần nhập", Color::Warning)
    .description("Mặt hàng dưới định mức");
```

> [!WARNING]
> `StatsWidget` chạy closure truy vấn tự do của bạn nên **không** tự động bọc qua `query(user)` của resource. Luôn gắn `.can_view(..)` và đếm qua `MyResource::query(&ctx.user)` để người dùng bị giới hạn phạm vi không thấy tổng số ngoài quyền.

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok,assert_status"
app.get("/admin/_widgets/tong-quan").acting_as(&admin).await.assert_ok();
app.get("/admin/_widgets/tong-quan").acting_as(&viewer).await.assert_status(403);
```

:::cards
- widgets/dashboard-period | Bộ chọn kỳ tổng quan | Đọc `ctx.period()` và dùng `StatValue::compare_previous(..)` để hiển thị dòng Kỳ trước.
- widgets/table-widget | TableWidget | Kết hợp hàng thẻ số liệu với bảng bản ghi mới nhất `TableWidget`.
- resources/scoping | Giới hạn phạm vi dòng | Quy tắc đếm dữ liệu qua `R::query(&ctx.user)`.
:::
