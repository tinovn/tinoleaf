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

## Máy chủ kiểm gì khi chạy action {#tren-may-chu}

`POST {path}/_action/{resource}/{action}` kiểm theo thứ tự sau, dừng ở bước đầu tiên không đạt:

1. Tên action có trên resource (`404` nếu không), người dùng qua `CanViewAny` (`403`).
2. Action một bản ghi: `key` phải là bản ghi trong `Query(ctx, user)` (`404`). Action hàng loạt: `ids` từ 1 đến 100 khoá (`422`), một khoá ngoài `Query(ctx, user)` thì cả lô `404`.
3. `CanRun` chạy **trước** mọi bước kiểm dữ liệu: người không có quyền nhận `403`, không bao giờ nhận `422`. Với action hàng loạt, bản ghi `CanRun` từ chối bị bỏ qua và thông báo ghi số bản ghi đã bỏ qua; nếu cả lô bị từ chối thì không chạy gì và trả thông báo cảnh báo.
4. Lý do được cắt khoảng trắng hai đầu, dài tối đa 1.000 ký tự và ít nhất `MinReason` ký tự khi action dùng `.ConfirmReason(..)`; rồi đến các trường của hộp thoại theo kiểu `In`. Khoá của trường quan hệ phải là bản ghi người dùng được xem ở resource đích. Sai thì `422` trên đúng trường.
5. Handler chạy trong một giao dịch. Handler trả lỗi thì mọi thay đổi bị huỷ. Với action một bản ghi, nếu sau khi chạy bản ghi không còn trong `Query(ctx, user)` (đổi chủ, bị xoá) thì giao dịch bị huỷ và trả `403`.

Kiểu `In` của hộp thoại không được có phương thức `Authorize`: ai được chạy action là việc của `CanRun`. Mỗi dòng của bảng có `_can.actions` cho biết người dùng chạy được action dòng nào, nên nút không được phép không hiện.

## Kết quả `ActionOutcome`: `WithRedirect` và `FillForm` {#action-outcome}

Mọi handler trả về `ActionOutcome` với 4 mức thông báo (`ActionSuccess`, `ActionWarning`, `ActionDanger`, `ActionInfo`), nội dung phụ `.WithBody(...)`, điều hướng nội bộ `.WithRedirect(pageID)` (chỉ nhận id trang trong panel, ví dụ `"orders"` hoặc `"products/42/edit"`) và điền sẵn trường trên trang sửa `.FillForm(values)`:

```go check="ActionSuccess,WithBody,WithRedirect"
return tinoleaf.ActionSuccess("Đã xác nhận đơn hàng").
	WithBody("Đơn đã chuyển sang trạng thái Đang giao.").
	WithRedirect("orders"), nil
```

### Điền sẵn biểu mẫu không tự lưu (`FillForm`) {#fill-form}

Dùng `.FillForm(map[string]any{...})` trên action một bản ghi (đầu trang sửa) để gợi ý giá trị cho các trường trong form mà **không tự lưu vào CSDL**. Ví dụ action **"Viết mô tả mẫu"** trong Shop Go:

{{go-snippet:product-fill-description}}

Quy tắc bảo mật và hành vi của `FillForm`:

- **Lọc phía máy chủ:** máy chủ chỉ giữ `fill_form` cho **action một bản ghi của resource** (`Table.Action` và `Resource.HeaderActions`), và tự động loại mọi khoá không phải tên trường đã khai trong `Resource.Form`. Với action hàng loạt (`NewBulkAction`) và action đầu bảng (`NewHeaderAction`), máy chủ bỏ hẳn `fill_form`.
- **Áp trên trang sửa:** renderer chỉ áp `fill_form` khi action chạy từ đầu trang sửa của chính bản ghi đó, đánh dấu form đã sửa (`SaveBar`) và hiện nút **Hoàn tác** một bước (mất khi người dùng sửa tiếp hoặc lưu).
- **Soạn nháp từ đầu:** trang tạo mới không dùng `FillForm`; hãy dùng `NewHeaderAction` ở đầu bảng để tạo bản ghi nháp rồi gọi `.WithRedirect("products/<id>/edit")`.

:::cards
- actions/modals-and-forms | Hộp thoại xác nhận và biểu mẫu | Hộp xác nhận, gõ tên, bắt buộc lý do và biểu mẫu `WithInput`.
- actions/bulk-delete-action | BulkDeleteAction | Xoá hàng loạt tích hợp sẵn trong một giao dịch.
:::
