---
title: ForceDeleteAction
navTitle: ForceDeleteAction
groupTitle: Thao tác dòng
description: Thao tác xoá vĩnh viễn bản ghi trong thùng rác trên bảng Rust kèm hộp gõ tên xác nhận, kiểm quyền can_force_delete và xử lý lỗi 409 khoá ngoại.
order: 60.26
---

`ForceDeleteAction` gắn mục **Xoá vĩnh viễn** (tông đỏ cảnh báo) vào thực đơn của các dòng đang nằm trong thùng rác (`_can.trashed == true`) khi `Resource::can_force_delete` cho phép. Giao diện luôn chặn bấm một chạm bằng hộp thoại `ConfirmDialog kind="type-name"` yêu cầu gõ đúng tên bản ghi trước khi gửi `POST {path}/_action/{resource}/force_delete`.

:::showcase action-force-delete

## Cách dùng {#cach-dung}

```rust check="Table,TextColumn,DeleteAction,RestoreAction,ForceDeleteAction,BulkForceDeleteAction,make,label,action,bulk_action"
Table::new()
    .column(TextColumn::make(SoftProduct::name).label("Sản phẩm"))
    .action(DeleteAction)
    .action(RestoreAction)
    .action(ForceDeleteAction)
    .bulk_action(BulkForceDeleteAction)
```

## Các tuỳ chọn và điều kiện {#tuy-chon}

### Yêu cầu `Resource::soft_delete_column` {#soft-delete-column}

Gắn `ForceDeleteAction` hoặc `BulkForceDeleteAction` mà không khai báo `soft_delete_column()` sẽ bị `Panel::check` chặn ngay lúc khởi động:

```rust check="Column,Timestamp,soft_delete_column,deleted_at"
fn soft_delete_column() -> Option<Column<Self::Model, Option<Timestamp>>> {
    Some(SoftProduct::deleted_at)
}
```

### Quyền riêng `Resource::can_force_delete` {#can-force-delete}

`can_force_delete` tách biệt hoàn toàn với `can_delete` và mặc định trả `false`, giúp nhân viên có thể chuyển bản ghi vào thùng rác mà chỉ quản trị viên cấp cao mới được xoá vĩnh viễn:

```rust check="can_force_delete"
fn can_force_delete(user: &Self::User, _record: &Self::Model) -> bool {
    user.role == "admin"
}
```

### Xác nhận an toàn và lỗi ràng buộc `409 Conflict` {#xac-nhan-409}

- **Xoá vĩnh viễn 1 bản ghi:** hộp thoại bắt gõ chính xác tên bản ghi (`kind="type-name"`, không đóng khi bấm nền ngoài) mới mở nút **Xoá vĩnh viễn**.
- **Xoá vĩnh viễn hàng loạt (`BulkForceDeleteAction`):** mở hộp thoại xác nhận cảnh báo đỏ trước khi gửi `POST {path}/_action/{resource}/bulk_force_delete` với 1–100 khoá.
- **Chỉ bản ghi trong thùng rác:** máy chủ chỉ nạp bản ghi có `deleted_at`; bản ghi chưa xoá trả `404` (cả lô khi xoá hàng loạt), nên muốn xoá vĩnh viễn phải chuyển vào thùng rác trước.
- **Ràng buộc khoá ngoại (`409 Conflict`):** khi bản ghi vẫn đang được bảng khác tham chiếu (`RESTRICT`), giao dịch quay lui và trả `409`; bộ hiển thị hiện rõ thông báo xung đột trong toast lỗi.

:::cards
- actions/restore-action | RestoreAction | Khôi phục bản ghi đã xoá mềm khỏi thùng rác.
- resources/soft-deletes | Xoá mềm và thùng rác | Thiết lập deleted_at, bộ lọc Thùng rác và kiểm tra lúc boot.
:::
