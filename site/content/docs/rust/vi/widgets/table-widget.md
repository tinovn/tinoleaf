---
title: TableWidget
navTitle: TableWidget
groupTitle: Widget
description: Bảng rút gọn hiển thị 1 đến 100 bản ghi mới nhất theo phạm vi dòng của một Resource Rust trên trang tổng quan với TableWidget::latest.
order: 72
---

`TableWidget::<R>::latest(id, limit)` hiển thị bảng rút gọn gồm `1` đến `100` bản ghi mới nhất (sắp theo khoá chính giảm dần) của resource `R` ngay trên trang tổng quan, tự động đi qua `R::query(user)` và kèm liên kết **Xem tất cả** sang trang danh sách đầy đủ.

:::showcase widget-table

## Cách dùng {#cach-dung}

```rust check="TableWidget,WidgetSpan,TextColumn,MoneyColumn,DateColumn,latest,title,span,column,make,label,mono,relationship"
TableWidget::<OrderResource>::latest("don-moi", 5)
    .title("Đơn mới nhất")
    .span(WidgetSpan::Main)
    .column(TextColumn::make(Order::code).label("Mã đơn").mono())
    .column(TextColumn::make(Order::customer_id).label("Khách hàng").relationship(Customer::name))
    .column(MoneyColumn::make(Order::total).label("Tổng tiền"))
    .column(DateColumn::make(Order::placed_at).label("Lúc đặt"))
```

## Các tuỳ chọn {#tuy-chon}

### `TableWidget::latest` {#latest}

Khởi tạo widget bảng cho resource `R` (phải được đăng ký trong cùng `Panel`), với `id` chuẩn slug duy nhất và `limit` từ `1` đến `100` (`Panel::check` từ chối số ngoài `1..=100`).

```rust check="TableWidget,latest"
TableWidget::<OrderResource>::latest("don-moi", 5)
```

### `column` {#column}

Thêm bất kỳ builder cột nào của bảng (`TextColumn`, `MoneyColumn`, `NumberColumn`, `BadgeColumn`, `ToggleColumn`, `DateColumn`), kể cả `.relationship(..)` và `.description(..)`.

```rust check="TableWidget,TextColumn,MoneyColumn,latest,column,make"
TableWidget::<OrderResource>::latest("don-moi", 5)
    .column(TextColumn::make(Order::code))
    .column(MoneyColumn::make(Order::total))
```

### `title` và `span` {#title-and-span}

Đặt tiêu đề đầu bảng và độ rộng trên trang tổng quan (`WidgetSpan::Full`, `WidgetSpan::Main` 2/3 hoặc `WidgetSpan::Side` 1/3).

```rust check="TableWidget,WidgetSpan,latest,title,span,Main"
TableWidget::<OrderResource>::latest("don-moi", 5)
    .title("Đơn mới nhất")
    .span(WidgetSpan::Main)
```

### `can_view` {#can-view}

Đặt thêm hàm kiểm quyền xem widget. `TableWidget::<R>` luôn yêu cầu đồng thời `R::can_view_any(user)` trả `true` mới hiển thị trong `_schema?page=` và cho phép đọc `GET _widgets/{id}`.

```rust check="TableWidget,latest,can_view"
TableWidget::<OrderResource>::latest("don-moi", 5).can_view(AdminPolicy::view_panel)
```

### `query` {#query}

Thu hẹp thêm tập dòng hiển thị trong widget (ví dụ chỉ lấy đơn chờ xử lý). Hàm này luôn chạy **sau** `R::query(user)` và sau bộ lọc bỏ bản ghi trong thùng rác nên không bao giờ thay thế hay mở rộng phạm vi của resource; nếu hàm trả lỗi, widget vẫn cô lập lỗi thành `500` riêng mà không làm hỏng phần còn lại của trang tổng quan.

{{snippet:pending-orders-widget}}

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok,assert_status"
app.get("/admin/_widgets/don-moi").acting_as(&admin).await.assert_ok();
app.get("/admin/_widgets/don-moi").acting_as(&viewer).await.assert_status(403);
```

:::cards
- widgets/stats-widget | StatsWidget | Tạo hàng thẻ chỉ số KPI bằng `StatsWidget` và `StatValue`.
- tables/text-column | TextColumn | Tra cứu các loại cột dùng được bên trong `TableWidget::column`.
:::
