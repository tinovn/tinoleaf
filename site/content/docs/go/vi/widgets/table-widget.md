---
title: TableWidget
navTitle: TableWidget
groupTitle: Widget
description: Bảng rút gọn hiển thị 1 đến 100 bản ghi mới nhất theo phạm vi dòng của một Resource Go trên trang tổng quan với NewTableWidget.
order: 72
---

`tinoleaf.NewTableWidget(id, resource, limit, columnsFn)` hiển thị bảng rút gọn gồm `1` đến `100` bản ghi mới nhất (sắp theo khoá chính giảm dần) của `resource` ngay trên trang tổng quan, tự động đi qua `resource.Query(ctx, ctx.User)` và kèm liên kết **Xem tất cả** sang trang danh sách đầy đủ.

:::showcase widget-table

## Cách dùng {#cach-dung}

```go check="NewTableWidget,NewTextColumn,NewMoneyColumn,NewDateColumn,WidgetSpanMain,Title,Span,Label,Mono,Relationship"
tinoleaf.NewTableWidget("don-moi", orders, 5, func(o *models.Order) []tinoleaf.Column {
	return []tinoleaf.Column{
		tinoleaf.NewTextColumn(&o.Code).Label("Mã đơn").Mono(),
		tinoleaf.NewTextColumn(&o.CustomerID).Label("Khách hàng").Relationship(func(c *models.Customer) *string { return &c.Name }),
		tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng tiền"),
		tinoleaf.NewDateColumn(&o.PlacedAt).Label("Lúc đặt"),
	}
}).Title("Đơn mới nhất").Span(schema.WidgetSpanMain)
```

## Các tuỳ chọn {#tuy-chon}

### `NewTableWidget` {#new-table-widget}

Khởi tạo widget bảng gắn với chính thể hiện `*Resource[M, U]` đã đăng ký trong `Panel`, với `id` chuẩn slug duy nhất, `limit` từ `1` đến `100` và hàm dựng danh sách cột `func(p *M) []tinoleaf.Column` (phải có ít nhất 1 cột, kiểm bởi `tinoleaf.New` lúc khởi động).

```go check="NewTableWidget,NewTextColumn,NewMoneyColumn"
tinoleaf.NewTableWidget("don-moi", orders, 5, func(o *models.Order) []tinoleaf.Column {
	return []tinoleaf.Column{
		tinoleaf.NewTextColumn(&o.Code),
		tinoleaf.NewMoneyColumn(&o.Total),
	}
})
```

### `Title` và `Span` {#title-and-span}

Đặt tiêu đề đầu bảng và độ rộng trên trang tổng quan (`schema.WidgetSpanFull`, `schema.WidgetSpanMain` 2/3 hoặc `schema.WidgetSpanSide` 1/3).

```go check="NewTableWidget,NewTextColumn,Title,Span,WidgetSpanMain"
tinoleaf.NewTableWidget("don-moi", orders, 5, func(o *models.Order) []tinoleaf.Column {
	return []tinoleaf.Column{tinoleaf.NewTextColumn(&o.Code)}
}).Title("Đơn mới nhất").Span(schema.WidgetSpanMain)
```

### `CanView` {#can-view}

Đặt thêm `auth.Ability[U]` cho widget ngoài quyền `Panel.Access` và `resource.CanViewAny` (cả hai điều kiện đều phải cho phép thì widget mới hiển thị trong `_schema?page=` và trả dữ liệu tại `GET _widgets/{id}`).

```go check="NewTableWidget,NewTextColumn,CanView"
tinoleaf.NewTableWidget("don-moi", orders, 5, func(o *models.Order) []tinoleaf.Column {
	return []tinoleaf.Column{tinoleaf.NewTextColumn(&o.Code)}
}).CanView(policies.ViewAdminPanel)
```

### `Query` {#query}

Thu hẹp thêm tập dòng hiển thị trong widget (ví dụ chỉ lấy đơn chờ xử lý). Hàm luôn chạy **sau** `resource.Query(ctx, user)` và bộ lọc bỏ thùng rác, đồng thời được bọc trong nhóm điều kiện `WhereGroup` nên kể cả `OrWhere` cũng không thể vượt khỏi phạm vi của resource; lỗi trả về vẫn là `500` cô lập của riêng widget.

{{go-snippet:pending-orders-widget}}

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK,AssertForbidden"
client.ActingAs(adminUser).Get("/admin/_widgets/don-moi").AssertOK()
client.ActingAs(viewerUser).Get("/admin/_widgets/don-moi").AssertForbidden()
```

:::cards
- widgets/stats-widget | StatsWidget | Tạo hàng thẻ chỉ số KPI bằng `NewStatsWidget` và `tinoleaf.Value`.
- tables/text-column | TextColumn | Tra cứu sáu hàm tạo cột dùng được bên trong `NewTableWidget`.
:::
