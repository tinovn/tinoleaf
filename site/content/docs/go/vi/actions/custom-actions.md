---
title: Thao tác tự định nghĩa
navTitle: Custom actions
groupTitle: Thao tác tự định nghĩa
description: Khai báo NewAction (dòng và đầu trang sửa), NewHeaderAction (đầu trang danh sách) và NewBulkAction (hàng loạt) với CanRun bắt buộc và kiểm tra lúc khởi động trong Go.
order: 60.4
---

Tinoleaf cung cấp bộ builder thao tác tự định nghĩa theo kiểu mạnh dùng chung hợp đồng `POST {path}/_action/{resource}/{action}`:

- **`NewAction[M, U]` / `NewActionWithInput[In, M, U]`** — gắn vào thực đơn từng dòng qua `Table.Action(...)` và/hoặc đầu trang sửa qua `Resource.HeaderActions`.
- **`NewHeaderAction[U]` / `NewHeaderActionWithInput[In, U]`** — gắn vào đầu trang danh sách qua `Table.HeaderAction(...)` (không gắn bản ghi).
- **`NewBulkAction[M, U]` / `NewBulkActionWithInput[In, M, U]`** — gắn vào thanh chọn nhiều dòng qua `Table.BulkAction(...)` (`1` đến `100` khoá `ids`).

:::showcase action-custom

## Ví dụ thực tế trên `Orders` {#vi-du-shop}

Ứng dụng mẫu Shop Go khai báo ba thao tác trên đơn hàng (`confirm-order`, `cancel-order`, `mark-paid`), tái sử dụng cùng builder cho cả dòng bảng và đầu trang sửa:

{{go-snippet:order-custom-actions}}

## Đăng ký vào `*Table` và `*Resource` {#dang-ky}

```go check="NewTable,Action,HeaderAction,BulkAction,HeaderActions,RecordAction"
confirmOrder := confirmOrderAction()
cancelOrder := cancelOrderAction()

&tinoleaf.Resource[models.Order, models.User]{
	Slug: "orders",
	Table: func(o *models.Order) *tinoleaf.Table {
		return tinoleaf.NewTable().
			HeaderAction(recalculateStockAction()).
			Action(confirmOrder).
			Action(cancelOrder).
			BulkAction(markPaidAction())
	},
	HeaderActions: []tinoleaf.RecordAction[models.Order, models.User]{
		confirmOrder,
		cancelOrder,
	},
}
```

## Thao tác đầu trang danh sách (`NewHeaderAction`) {#header-action}

Dùng `NewHeaderAction[U](name, label)` cho thao tác cấp bảng không gắn một bản ghi cụ thể. Nếu `CanRun` từ chối người dùng hiện tại, nút sẽ bị bỏ khỏi `table.header_actions` khi phát `GET _schema`:

```go check="NewHeaderAction,IconBolt,ColorInfo,ConfirmTypeName,CanRun,Handle,ActionContext,ActionOutcome,ActionSuccess"
tinoleaf.NewHeaderAction[models.User]("recalculate-stock", "Đồng bộ tồn kho").
	Icon(schema.IconBolt).
	Color(schema.ColorInfo).
	ConfirmTypeName(
		"Đồng bộ tồn kho toàn cửa hàng",
		"Hành động sẽ tính lại tồn kho từ toàn bộ đơn hàng.",
	).
	CanRun(func(ctx context.Context, u *models.User) error {
		return auth.Allow(u.IsAdmin)
	}).
	Handle(func(ctx tinoleaf.ActionContext[models.User]) (tinoleaf.ActionOutcome, error) {
		return tinoleaf.ActionSuccess("Đã đồng bộ tồn kho"), nil
	})
```

## Quy tắc `CanRun` bắt buộc và kiểm tra lúc khởi động {#kiem-tra-boot}

`(*Panel[U]).check()` từ chối khởi động ứng dụng nếu một action vi phạm bất kỳ quy tắc an toàn nào:

1. **Bắt buộc khai báo `CanRun` và `Handle`:** không có mặc định cho phép chạy; bỏ sót `CanRun` hoặc `Handle` làm panel báo lỗi ngay lúc khởi động.
2. **Tên slug hợp lệ, không trùng, không lấy tên dành riêng:** tên phải khớp quy tắc slug (chữ thường, số, `-`) và không được trùng `bulk_delete`, `edit`, `delete`, `view`, `restore`, `force_delete`, `bulk_restore`, `bulk_force_delete`.
3. **Dùng lại trên dòng và đầu trang sửa:** chỉ cho phép cùng tên giữa `Table.Action` và `Resource.HeaderActions` khi lược đồ sinh ra hoàn toàn trùng khớp.
4. **Kiểu model/user và trường quan hệ khớp panel:** kiểu `M`, `U` phải khớp `Resource[M, U]`, `MinReason` nằm trong `1..=500`, và mọi `NewInputSelect` quan hệ trong hộp thoại phải trỏ tới model đã đăng ký resource trong panel.

## Kết quả `ActionOutcome` {#action-outcome}

Mọi handler trả về `ActionOutcome` với 4 mức thông báo (`ActionSuccess`, `ActionWarning`, `ActionDanger`, `ActionInfo`), tuỳ chọn nội dung phụ `.WithBody(...)` và điều hướng nội bộ `.WithRedirect("orders")`:

```go check="ActionSuccess,WithBody,WithRedirect"
return tinoleaf.ActionSuccess("Đã xác nhận đơn hàng").
	WithBody("Đơn đã chuyển sang trạng thái Đang giao.").
	WithRedirect("orders"), nil
```

:::cards
- actions/modals-and-forms | Hộp thoại xác nhận và biểu mẫu | Hộp xác nhận, gõ tên, bắt buộc lý do và biểu mẫu `WithInput`.
- actions/bulk-delete-action | BulkDeleteAction | Xoá hàng loạt tích hợp sẵn trong một giao dịch.
:::
