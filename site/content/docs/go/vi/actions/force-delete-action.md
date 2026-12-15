---
title: ForceDeleteAction
navTitle: ForceDeleteAction
groupTitle: Thao tác dòng
description: Thao tác xoá vĩnh viễn bản ghi trong thùng rác trên bảng Go kèm hộp gõ tên xác nhận, kiểm quyền CanForceDelete và xử lý lỗi 409 khoá ngoại.
order: 60.26
---

`ForceDeleteAction()` gắn mục **Xoá vĩnh viễn** (tông đỏ cảnh báo) vào thực đơn của các dòng đang nằm trong thùng rác (`_can.trashed == true`) khi `Resource.CanForceDelete` cho phép. Giao diện luôn chặn bấm một chạm bằng hộp thoại `ConfirmDialog kind="type-name"` yêu cầu gõ đúng tên bản ghi trước khi gửi `POST {path}/_action/{resource}/force_delete`.

:::showcase action-force-delete

## Cách dùng {#cach-dung}

```go check="NewTable,NewTextColumn,DeleteAction,RestoreAction,ForceDeleteAction,BulkForceDeleteAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm")).
	DeleteAction().
	RestoreAction().
	ForceDeleteAction().
	BulkForceDeleteAction()
```

## Các tuỳ chọn và điều kiện {#tuy-chon}

### Yêu cầu `Resource.SoftDelete` {#soft-delete}

Gắn `ForceDeleteAction()` hoặc `BulkForceDeleteAction()` mà không khai báo `SoftDelete` sẽ dừng khởi động tại `Register`:

```go check="SoftDelete,DeletedAt"
SoftDelete: func(p *SoftProduct) **time.Time { return &p.DeletedAt },
```

### Quyền riêng `Resource.CanForceDelete` {#can-force-delete}

`CanForceDelete` tách biệt hoàn toàn với `CanDelete` và để `nil` sẽ mặc định từ chối, giúp nhân viên có thể xoá mềm vào thùng rác trong khi chỉ quản trị viên được phép xoá cứng:

```go check="CanForceDelete,Ability"
CanForceDelete: func(*SoftProduct) auth.Ability[User] {
	return isAdmin
},
```

### Xác nhận an toàn và lỗi ràng buộc `409 Conflict` {#xac-nhan-409}

- **Xoá vĩnh viễn 1 bản ghi:** hộp thoại bắt gõ chính xác tên bản ghi (`kind="type-name"`, không đóng khi bấm nền ngoài) mới mở nút **Xoá vĩnh viễn**.
- **Xoá vĩnh viễn hàng loạt (`BulkForceDeleteAction()`):** mở hộp thoại xác nhận cảnh báo đỏ trước khi gửi `POST {path}/_action/{resource}/bulk_force_delete` với 1–100 khoá.
- **Chỉ bản ghi trong thùng rác:** máy chủ chỉ nạp bản ghi có `deleted_at`; bản ghi chưa xoá trả `404` (cả lô khi xoá hàng loạt), nên muốn xoá vĩnh viễn phải chuyển vào thùng rác trước.
- **Ràng buộc khoá ngoại (`409 Conflict`):** khi bản ghi vẫn đang được bảng khác tham chiếu (`RESTRICT`), giao dịch quay lui và trả `409`; bộ hiển thị hiện rõ thông báo xung đột trong toast lỗi.

:::cards
- actions/restore-action | RestoreAction | Khôi phục bản ghi đã xoá mềm khỏi thùng rác.
- resources/soft-deletes | Xoá mềm và thùng rác | Thiết lập SoftDelete, bộ lọc Thùng rác và kiểm tra lúc boot.
:::
