---
title: Xoá mềm và thùng rác
navTitle: Xoá mềm & thùng rác
description: Bật vòng đời xoá mềm với trường SoftDelete (*time.Time) trên Resource Go, tách quyền CanRestore / CanForceDelete và bộ lọc Thùng rác ?trashed=with|only.
order: 34.5
---

Xoá mềm giữ lại bản ghi đã xoá trong bảng bằng cột mốc thời gian có thể rỗng (`DeletedAt *time.Time`), ẩn chúng khỏi danh sách mặc định, ô chọn quan hệ và widget bảng, đồng thời cho phép người có quyền lọc thùng rác, khôi phục hoặc xoá vĩnh viễn.

## Khai báo trường xoá mềm trên Resource {#khai-bao}

Vì ORM của Laravel Go (`go.laravel.com/model`) không tự gắn global scope `WHERE deleted_at IS NULL`, bạn chỉ cần trỏ tới trường `*time.Time` qua `Resource.SoftDelete` để Tinoleaf tự phát `table.soft_deletes` và lọc bản ghi đã xoá ở mọi đường đọc mặc định:

```go check="Resource,SoftDelete,CanRestore,CanForceDelete,DeletedAt,Ability"
&tinoleaf.Resource[SoftProduct, User]{
	Slug:        "soft-products",
	Label:       "sản phẩm",
	PluralLabel: "Sản phẩm",
	SoftDelete:  func(p *SoftProduct) **time.Time { return &p.DeletedAt },
	CanRestore: func(*SoftProduct) auth.Ability[User] {
		return isAdmin
	},
	CanForceDelete: func(*SoftProduct) auth.Ability[User] {
		return isAdmin
	},
}
```

Khi để `SoftDelete` bằng `nil`, resource giữ hành vi xoá cứng như bản `go/v0.1.0`. Hai trường `CanRestore` và `CanForceDelete` để `nil` sẽ mặc định **từ chối** mọi tài khoản cho đến khi bạn khai báo rõ ràng.

## Gắn thao tác thùng rác trên bảng {#thao-tac-bang}

Gắn bốn phương thức dựng sẵn trên `*tinoleaf.Table`: `RestoreAction()`, `ForceDeleteAction()`, `BulkRestoreAction()` và `BulkForceDeleteAction()`:

```go check="NewTable,NewTextColumn,EditAction,DeleteAction,RestoreAction,ForceDeleteAction,BulkDeleteAction,BulkRestoreAction,BulkForceDeleteAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm")).
	EditAction().
	DeleteAction().
	RestoreAction().
	ForceDeleteAction().
	BulkDeleteAction().
	BulkRestoreAction().
	BulkForceDeleteAction()
```

> [!WARNING]
> Tinoleaf kiểm tra ngay lúc khởi động (`Register`): nếu bảng gắn bất kỳ action nào trong bốn action trên mà `Resource.SoftDelete` bằng `nil` (hoặc trả con trỏ `nil` / không thuộc model), ứng dụng sẽ dừng boot kèm hướng dẫn sửa cụ thể.

## Hành vi giao diện và hợp đồng HTTP {#giao-dien-http}

| Thành phần | Hành vi khi bật `SoftDelete` |
| --- | --- |
| Bộ lọc **Thùng rác** | Tự hiện trên hàng lọc với 3 lựa chọn: **Thùng rác: mặc định** (ẩn đã xoá), **Cả đã xoá** (`?trashed=with`) và **Chỉ thùng rác** (`?trashed=only`) |
| `GET _rows/{slug}` | Mặc định chỉ trả dòng có `deleted_at IS NULL`; giá trị `trashed` lạ hoặc gửi trên resource không bật xoá mềm trả `422` |
| Ô chọn `_options` và `TableWidget` | Luôn loại trừ bản ghi đã xoá mềm để không chọn nhầm bản ghi trong thùng rác |
| Dòng trong thùng rác (`_can.trashed`) | Hiện nhãn **Đã xoá**, ẩn nút **Sửa** / **Xoá** thường, chỉ hiện **Khôi phục** và **Xoá vĩnh viễn** theo `_can.restore` và `_can.force_delete` |
| Trang Xem và trang Sửa (`page.trashed`) | Hiện cảnh báo vàng `"Bản ghi này đang nằm trong thùng rác."` đầu trang kèm nút **Khôi phục** khi có quyền. Trang Sửa chỉ xem: các trường bị khóa, không có nút lưu |
| Bảng quan hệ của bản ghi trong thùng rác | Chỉ xem. Thêm, sửa, xóa, sắp xếp, gắn hay gỡ bản ghi con trả `409` kèm câu báo khôi phục bản ghi cha trước |
| `DELETE _records/{slug}/{key}` | Chuyển bản ghi chưa xoá vào thùng rác; bản ghi đã nằm sẵn trong thùng rác trả `404` |
| `POST _action/{slug}/restore` và `bulk_restore` | Nạp bản ghi đang ở thùng rác qua `Query(ctx, user)`, kiểm `CanRestore` trong transaction và đặt `DeletedAt = nil` |
| `POST _action/{slug}/force_delete` và `bulk_force_delete` | Chỉ nạp bản ghi đang ở thùng rác (bản ghi chưa xoá trả `404`), kiểm `CanForceDelete`, bắt gõ đúng tên bản ghi khi xoá đơn lẻ, xoá cứng khỏi CSDL; vướng khoá ngoại trả `409 Conflict` và không xoá gì |
| Custom action | Chỉ chạy trên bản ghi chưa xoá: bản ghi trong thùng rác trả `404`, và dòng trong thùng rác có mọi `_can.actions` là `false` |

Khi bật xoá mềm, Tinoleaf tự đặt `DeletedAt` lúc **Xoá**; hàm `Delete` của resource chỉ còn được gọi khi **Xoá vĩnh viễn**. Lệnh `make:tinoleaf-resource --generate` thấy model có trường `DeletedAt *time.Time` (cột `deleted_at`) thì tự sinh `SoftDelete`, bốn thao tác thùng rác và hai quyền `<Model>Restore`, `<Model>ForceDelete` trong policy (đều từ chối kèm `TODO(tinoleaf)`).

## Lưu ý ràng buộc `UNIQUE` trong cơ sở dữ liệu {#unique-index}

Chỉ mục `UNIQUE` (như `products.sku`) vẫn tính cả bản ghi đang nằm trong thùng rác. Quy tắc `model.Unique` của Laravel Go kiểm toàn bảng nên khi tạo mới trùng SKU sẽ trả `422` rõ ràng theo trường thay vì lỗi CSDL `500`. Nếu nghiệp vụ cần tái sử dụng giá trị đã xoá mềm, hãy dùng chỉ mục duy nhất từng phần (`WHERE deleted_at IS NULL`) trên PostgreSQL hoặc đổi hậu tố trước khi xoá mềm.

:::cards
- actions/restore-action | RestoreAction | Khôi phục từng dòng và hàng loạt từ thùng rác.
- actions/force-delete-action | ForceDeleteAction | Xoá vĩnh viễn bản ghi kèm hộp gõ tên xác nhận và xử lý 409.
- resources/authorization | Phân quyền resource | Đầy đủ 7 quyền trên Resource Go khi bật xoá mềm.
:::
