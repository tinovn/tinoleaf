---
title: RestoreAction
navTitle: RestoreAction
groupTitle: Thao tác dòng
description: Thao tác khôi phục bản ghi đã xoá mềm khỏi thùng rác từng dòng và hàng loạt trên bảng Rust, ẩn tự động khi chưa xoá hoặc thiếu can_restore.
order: 60.25
---

`RestoreAction` gắn mục **Khôi phục** vào thực đơn của những dòng đang nằm trong thùng rác (`_can.trashed == true`) và được `Resource::can_restore` cho phép. Kết hợp `BulkRestoreAction` để khôi phục đồng thời 1–100 bản ghi trong một giao dịch qua `POST {path}/_action/{resource}/restore` và `bulk_restore`.

:::showcase action-restore

## Cách dùng {#cach-dung}

```rust check="Table,TextColumn,EditAction,DeleteAction,RestoreAction,BulkRestoreAction,make,label,action,bulk_action"
Table::new()
    .column(TextColumn::make(SoftProduct::name).label("Sản phẩm"))
    .action(EditAction)
    .action(DeleteAction)
    .action(RestoreAction)
    .bulk_action(BulkRestoreAction)
```

## Các tuỳ chọn và điều kiện {#tuy-chon}

### Yêu cầu `Resource::soft_delete_column` {#soft-delete-column}

`RestoreAction` và `BulkRestoreAction` bắt buộc resource khai báo `soft_delete_column()`. Nếu thiếu, `Panel::check` sẽ dừng ứng dụng ngay lúc khởi động kèm chỉ dẫn sửa:

```rust check="Column,Timestamp,soft_delete_column,deleted_at"
fn soft_delete_column() -> Option<Column<Self::Model, Option<Timestamp>>> {
    Some(SoftProduct::deleted_at)
}
```

### Quyền riêng `Resource::can_restore` {#can-restore}

`can_restore` mặc định trả `false`. Khi cho phép, renderer hiển thị mục **Khôi phục** trên dòng trong thùng rác, nút **Khôi phục đã chọn** trên thanh chọn hàng loạt và nút **Khôi phục** trên banner cảnh báo của trang Xem/Sửa.

```rust check="can_restore"
fn can_restore(user: &Self::User, _record: &Self::Model) -> bool {
    user.role == "admin"
}
```

## Hợp đồng HTTP {#http}

- `POST {path}/_action/{resource}/restore` với thân `{"key": "15"}`: kiểm `can_view_any`, nạp bản ghi đang ở trong thùng rác qua `query(user)` (`404` nếu chưa xoá hoặc ngoài phạm vi), kiểm `can_restore` (`403` nếu từ chối), đặt `deleted_at = NULL` trong transaction và trả `ActionResult`.
- `POST {path}/_action/{resource}/bulk_restore` với thân `{"ids": ["15", "16"]}` (1–100 khoá): kiểm `can_restore` từng dòng trong một transaction và báo rõ số bản ghi đã khôi phục hoặc bị bỏ qua.

:::cards
- actions/force-delete-action | ForceDeleteAction | Xoá vĩnh viễn bản ghi trong thùng rác với hộp gõ tên xác nhận.
- resources/soft-deletes | Xoá mềm và thùng rác | Tổng quan cấu hình cột deleted_at, bộ lọc Thùng rác và lưu ý UNIQUE.
:::
