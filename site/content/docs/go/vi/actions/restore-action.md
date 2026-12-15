---
title: RestoreAction
navTitle: RestoreAction
groupTitle: Thao tác dòng
description: Thao tác khôi phục bản ghi đã xoá mềm khỏi thùng rác từng dòng và hàng loạt trên bảng Go, ẩn tự động khi chưa xoá hoặc thiếu CanRestore.
order: 60.25
---

`RestoreAction()` gắn mục **Khôi phục** vào thực đơn của những dòng đang nằm trong thùng rác (`_can.trashed == true`) và được `Resource.CanRestore` cho phép. Kết hợp `BulkRestoreAction()` để khôi phục đồng thời 1–100 bản ghi trong một giao dịch qua `POST {path}/_action/{resource}/restore` và `bulk_restore`.

:::showcase action-restore

## Cách dùng {#cach-dung}

```go check="NewTable,NewTextColumn,EditAction,DeleteAction,RestoreAction,BulkRestoreAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm")).
	EditAction().
	DeleteAction().
	RestoreAction().
	BulkRestoreAction()
```

## Các tuỳ chọn và điều kiện {#tuy-chon}

### Yêu cầu `Resource.SoftDelete` {#soft-delete}

`RestoreAction()` và `BulkRestoreAction()` bắt buộc resource khai báo trường `SoftDelete`. Nếu để `nil`, Tinoleaf dừng lúc khởi động (`Register`) kèm chỉ dẫn cụ thể:

```go check="SoftDelete,DeletedAt"
SoftDelete: func(p *SoftProduct) **time.Time { return &p.DeletedAt },
```

### Quyền riêng `Resource.CanRestore` {#can-restore}

`CanRestore` để `nil` mặc định từ chối mọi tài khoản. Khi cho phép, renderer hiển thị mục **Khôi phục** trên dòng trong thùng rác, nút **Khôi phục đã chọn** trên thanh chọn hàng loạt và nút **Khôi phục** trên banner cảnh báo của trang Xem/Sửa.

```go check="CanRestore,Ability"
CanRestore: func(*SoftProduct) auth.Ability[User] {
	return isAdmin
},
```

## Hợp đồng HTTP {#http}

- `POST {path}/_action/{resource}/restore` với thân `{"key": "15"}`: kiểm `CanViewAny`, nạp bản ghi đang nằm trong thùng rác qua `Query(ctx, user)` (`404` nếu chưa xoá hoặc ngoài phạm vi), kiểm `CanRestore` (`403` nếu từ chối), đặt `DeletedAt = nil` trong transaction và trả `ActionResult`.
- `POST {path}/_action/{resource}/bulk_restore` với thân `{"ids": ["15", "16"]}` (1–100 khoá): kiểm `CanRestore` từng dòng trong một transaction và báo rõ số bản ghi đã khôi phục hoặc bị bỏ qua.

:::cards
- actions/force-delete-action | ForceDeleteAction | Xoá vĩnh viễn bản ghi trong thùng rác với hộp gõ tên xác nhận.
- resources/soft-deletes | Xoá mềm và thùng rác | Tổng quan cấu hình SoftDelete, bộ lọc Thùng rác và lưu ý UNIQUE.
:::
