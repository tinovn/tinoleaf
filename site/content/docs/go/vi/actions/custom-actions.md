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

1. **Bắt buộc khai báo `CanRun` và `Handle` (hoặc `URL`):** không có mặc định cho phép chạy; bỏ sót `CanRun` luôn dừng khởi động. Action thực thi cần `Handle`; action liên kết dùng `.URL(..)` không cần `Handle` nhưng không được đi cùng `Handle`, `Field` hay `Confirm*`, còn `.NewTab()` bắt buộc đi cùng `.URL(..)`.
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

## Action dạng liên kết (`URL` và `NewTab`) {#action-lien-ket}

Khi nút hành động chỉ cần mở một đường dẫn tính từ bản ghi thay vì gọi `POST _action`, dùng `.URL(func(*M) string)` (trả `""` để ẩn nút trên bản ghi đó) và tuỳ chọn `.NewTab()` trên `NewAction[M, U]` (không nhập liệu). Action liên kết dùng được ở cả đầu trang xem/sửa (`Resource.HeaderActions`) lẫn thực đơn dòng (`Table.Action`), không áp dụng cho `NewHeaderAction`, `NewBulkAction` hay `NewActionWithInput`.

Ví dụ nút đầu trang **"Xem danh mục"** trên sản phẩm trong Shop Go:

{{go-snippet:product-link-action}}

Ví dụ nút trên từng dòng **"Xem khách hàng"** mở trong thẻ mới trên bảng đơn hàng (ẩn khi là đơn khách vãng lai không có `CustomerID`):

{{go-snippet:order-row-link-action}}

Quy tắc máy chủ, bảo mật và khởi động:

- **Quan hệ với `CanRun`:** `CanRun` vẫn là bắt buộc và chạy **trước**; hàm `URL` chỉ được gọi **sau khi** `CanRun` đã trả `true` (và không chạy với dòng đang trong thùng rác).
- **Lược đồ và dữ liệu dòng:** `Table.actions` phát `link: true` (cùng `new_tab: true` nếu khai), không phát `url`. Trên mỗi dòng, `_can.actions[tên]` chỉ `true` khi `CanRun` cho phép, dòng không nằm trong thùng rác và URL hợp lệ; `_action_urls[tên]` chỉ có mặt khi `_can.actions[tên]` là `true`. Trên đầu trang xem/sửa (`Page.actions`), action liên kết chỉ có mặt (kèm `url`) khi `CanRun` cho phép và URL hợp lệ.
- **Luật URL:** dùng chung quy tắc URL tương đối an toàn (bắt đầu bằng `/`, ký tự thứ hai không phải `/`, không `\`, không khoảng trắng hay ký tự điều khiển, tối đa `2048` ký tự). URL sai luật coi như không có và ghi `warn` tối đa một lần cho mỗi action trong một request.
- **Chặn `POST _action`:** gửi `POST {path}/_action/{resource}/{tên}` tới action liên kết luôn trả `404` như action không tồn tại, trước khi đọc thân request hay kiểm quyền resource.
- **Khởi động dừng khi:** `.URL(..)` đi cùng `.Handle(..)`, `.Field(..)` hoặc bất kỳ `.Confirm*(..)` nào; hoặc gọi `.NewTab()` mà không có `.URL(..)`.
- **Hiển thị:** bộ hiển thị vẽ thẻ `<a href>` tải cả trang (không qua router SPA), giữ nguyên màu và biểu tượng như nút; `.NewTab()` thêm `target="_blank" rel="noopener noreferrer"` và chữ ẩn cho trình đọc màn hình.
- **Bản ghi trong thùng rác:** trang của bản ghi đã xóa vẫn giữ action dạng liên kết, và bỏ các action chạy trên máy chủ, vì chúng chỉ nhận bản ghi ngoài thùng rác (từ `0.4.3`). Trên bảng, dòng đã xóa không có cả hai loại.

## Ngữ cảnh yêu cầu cho nhật ký kiểm toán {#ngu-canh-yeu-cau}

`tinoleaf.RequestContextFrom(ctx)` cho biết yêu cầu panel đang xử lý: panel, id và vai trò của người dùng đang đăng nhập, địa chỉ IP và cổng nguồn của máy khách, mã yêu cầu. Dùng được với `ActionContext` của handler, với context của `Create`, `Update`, `Delete` của resource, của `BeforeReorder`, và mọi đoạn mã nhận context từ chúng, không phải đổi chữ ký hàm:

```go check="RequestContextFrom,UserID,IP,Port,RequestID,Delete"
Delete: func(ctx context.Context, user *User, payout *Payout) error {
	request, _ := tinoleaf.RequestContextFrom(ctx)
	if err := audit.Record(ctx, "payout.delete", request.UserID, request.IP, request.Port, request.RequestID); err != nil {
		return err
	}
	return model.Delete(ctx, payout)
},
```

| Trường | Giá trị |
|---|---|
| `PanelID` | Id của panel, ví dụ `admin`. |
| `UserID` | `AuthIdentifier()` của người dùng đang đăng nhập, giống `GET _me`. |
| `UserRoles` | Giá trị `Panel.UserRoles` trả cho người dùng; `""` khi không khai. |
| `IP` | Địa chỉ máy khách theo framework (`r.IP()`): sau proxy tin cậy (`m.Proxies`) là chặng gần nhất trong `X-Forwarded-For` không phải proxy tin cậy; còn lại là địa chỉ của kết nối. Framework bỏ header chuyển tiếp từ mọi máy khác. |
| `Port` | Cổng nguồn của máy khách: cổng của chính kết nối khi `IP` là máy kết nối; sau proxy tin cậy là cổng proxy ghi kèm địa chỉ đó trong `X-Forwarded-For` (`203.0.113.7:54321`), không có thì `0`. Không bao giờ lấy `X-Forwarded-Port`, vì đó là cổng máy khách kết nối tới. |
| `RequestID` | Mã mà mọi dòng log của yêu cầu mang theo, trả về trong `X-Request-Id`. Máy khách có thể tự gửi mã này, nên chỉ dùng để nối các dòng log, không dùng làm khoá bí mật hay khoá duy nhất. |

- **Sau nginx:** muốn ghi cổng nguồn thì cho proxy ghi cổng kèm địa chỉ, ví dụ `proxy_set_header X-Forwarded-For "$remote_addr:$remote_port";`.
- **Có ở đâu:** mọi yêu cầu đã đăng nhập của panel, sau `Access` và `LoginGuard`; không có ở `_login`. Ngoài yêu cầu của panel, `RequestContextFrom` trả `false`.
- **Phân quyền:** handler của action có sẵn người dùng ở `ctx.User`, nên ứng dụng tự kiểm luật riêng (vai trò, hạn mức số tiền) và từ chối trước khi làm.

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
