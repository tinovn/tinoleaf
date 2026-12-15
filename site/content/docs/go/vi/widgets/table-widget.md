---
title: Widget bảng
navTitle: Widget bảng
description: Hiển thị 1 đến 100 bản ghi mới nhất trong phạm vi quyền của một Resource Go ngay trên trang tổng quan với NewTableWidget.
order: 72
---

`tinoleaf.NewTableWidget(id, resource, limit, columnsFn)` hiển thị bảng rút gọn gồm `1` đến `100` bản ghi mới nhất (sắp theo khoá chính giảm dần) của `resource`, kèm liên kết sang trang danh sách đầy đủ.

## Khai báo `NewTableWidget` {#khai-bao-table-widget}

```go check="NewTableWidget,NewTextColumn,NewMoneyColumn,NewDateColumn,WidgetSpanMain,Title,Span,Relationship"
tinoleaf.NewTableWidget("don-moi", orders, 5, func(o *models.Order) []tinoleaf.Column {
	return []tinoleaf.Column{
		tinoleaf.NewTextColumn(&o.Code).Label("Đơn").Mono(),
		tinoleaf.NewTextColumn(&o.CustomerID).Label("Khách").Relationship(func(c *models.Customer) *string { return &c.Name }),
		tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng"),
		tinoleaf.NewDateColumn(&o.PlacedAt).Label("Lúc đặt"),
	}
}).Title("Đơn mới nhất").Span(schema.WidgetSpanMain)
```

## Tự động áp phạm vi dòng, kiểm quyền và kiểm tra lúc khởi động {#pham-vi-va-kiem-tra}

- **Dùng chung đường chiếu dòng và phạm vi `Query`:** `TableWidget` đọc dữ liệu qua `resource.Query(ctx, ctx.User)` và dùng chung bộ chiếu dòng của `GET _rows/{resource}`, có đủ cờ `_can` và tiêu đề quan hệ `belongs_to` theo quyền.
- **Tự gắn `resource.CanViewAny`:** widget bảng chỉ hiển thị khi người dùng vượt qua đồng thời `.CanView(..)` của widget (nếu đặt) và `resource.CanViewAny`.
- **Kiểm tra lúc khởi động:** `tinoleaf.New` xác nhận `id` đúng chuẩn slug và duy nhất, `limit` nằm trong `1..100`, hàm cột trả ít nhất một cột, chính thể hiện `resource` đó đã đăng ký trong `Panel`, và mọi cột `.Relationship(..)` đều có resource đích trong panel.

:::cards
- widgets/stats-widget | Widget số liệu | Tạo hàng thẻ chỉ số KPI bằng `NewStatsWidget` và `tinoleaf.Value`.
- tables/columns | Các loại cột | Tra cứu sáu hàm tạo cột dùng được bên trong `NewTableWidget`.
:::
