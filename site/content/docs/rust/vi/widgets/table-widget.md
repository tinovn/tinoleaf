---
title: Widget bảng
navTitle: Widget bảng
description: Hiển thị 1 đến 100 bản ghi mới nhất trong phạm vi quyền của một Resource Rust ngay trên trang tổng quan với TableWidget::latest.
order: 72
---

`TableWidget::<R>::latest(id, limit)` hiển thị bảng rút gọn gồm `1` đến `100` bản ghi mới nhất (sắp theo khoá chính giảm dần) của resource `R`, kèm liên kết chuyển thẳng sang trang danh sách đầy đủ.

## Khai báo `TableWidget` {#khai-bao-table-widget}

```rust check="TableWidget,WidgetSpan,TextColumn,MoneyColumn,DateColumn,latest,title,span,column"
TableWidget::<OrderResource>::latest("don-moi", 5)
    .title("Đơn mới nhất")
    .span(WidgetSpan::Main)
    .column(TextColumn::make(Order::code).label("Đơn").mono())
    .column(TextColumn::make(Order::customer_id).label("Khách").relationship(Customer::name))
    .column(MoneyColumn::make(Order::total).label("Tổng"))
    .column(DateColumn::make(Order::placed_at).label("Lúc đặt"))
```

## Tự động áp phạm vi dòng, kiểm quyền và kiểm tra lúc khởi động {#pham-vi-va-kiem-tra}

- **Dùng chung đường chiếu dòng và phạm vi `R::query(user)`:** `TableWidget::<R>` đọc dữ liệu trực tiếp qua `R::query(user)` và dùng chung bộ chiếu dòng của `GET _rows/{resource}`, có đủ cờ `_can` và tiêu đề quan hệ `belongs_to` theo quyền.
- **Tự gắn `R::can_view_any`:** widget bảng chỉ hiển thị khi người dùng thoả đồng thời điều kiện `.can_view(..)` của widget (nếu đặt) và `R::can_view_any(user)`.
- **Kiểm tra lúc khởi động (`Panel::check`):** xác nhận `id` đúng chuẩn slug và không trùng, `limit` nằm trong `1..=100`, resource `R` đã đăng ký trong panel, và mọi cột `.relationship(..)` trong widget đều có resource đích trong panel.

:::cards
- widgets/stats-widget | Widget số liệu | Tạo hàng thẻ chỉ số KPI bằng `StatsWidget` và `StatValue`.
- tables/columns | Các loại cột | Tra cứu sáu loại cột dùng được bên trong `TableWidget::column`.
:::
