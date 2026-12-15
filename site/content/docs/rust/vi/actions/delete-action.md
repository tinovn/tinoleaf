---
title: DeleteAction
navTitle: DeleteAction
groupTitle: Thao tác dòng
description: Thao tác xoá một bản ghi kèm hộp thoại xác nhận trên bảng Rust, ẩn tự động khi không có quyền và trả 409 rõ nghĩa khi vướng ràng buộc.
order: 60.2
---

`DeleteAction` gắn mục **Xoá** (tông đỏ cảnh báo) vào thực đơn thao tác của từng dòng được `Resource::can_delete` cho phép. Khi người dùng bấm xoá, bộ hiển thị mở hộp thoại `ConfirmDialog` nêu rõ tên bản ghi trước khi gọi `DELETE {path}/_records/{resource}/{key}`.

:::showcase action-delete

## Cách dùng {#cach-dung}

```rust check="Table,TextColumn,EditAction,DeleteAction,make,label,action"
Table::new()
    .column(TextColumn::make(Category::name).label("Danh mục"))
    .action(EditAction)
    .action(DeleteAction)
```

## Các tuỳ chọn {#tuy-chon}

### `Table::action(DeleteAction)` {#table-action}

Đăng ký thao tác xoá đơn lẻ trên `Table<M>`. Dòng nào có `_can.delete == false` sẽ tự động ẩn mục xoá trên giao diện.

```rust check="Table,DeleteAction,action"
Table::new().action(DeleteAction)
```

### `Resource::can_delete` {#can-delete}

Kiểm tra quyền xoá trên từng bản ghi, vừa quyết định cờ `_can.delete` khi chiếu dòng vừa chặn trực tiếp tại endpoint `DELETE {path}/_records/{resource}/{key}` (`403` nếu từ chối, `404` nếu bản ghi nằm ngoài `query(user)`).

```rust check="CategoryPolicy,delete"
fn can_delete(user: &Self::User, record: &Self::Model) -> bool {
    CategoryPolicy::delete(user, record)
}
```

### `Resource::delete` và xử lý xung đột `409` {#delete-handler}

Thực thi xoá bản ghi đã qua kiểm quyền (trả `204 No Content` khi thành công). Bạn có thể kiểm tra ràng buộc nghiệp vụ và trả `laravel::abort_with(409, "...")` để hộp thoại báo lỗi rõ nghĩa thay vì lỗi khoá ngoại thô:

{{snippet:category-delete}}

## Kiểm thử {#kiem-thu}

```rust check="delete,acting_as,assert_status"
app.delete("/admin/_records/products/1")
    .acting_as(&viewer)
    .await
    .assert_status(403);

app.delete("/admin/_records/products/1")
    .acting_as(&admin)
    .await
    .assert_status(204);
```

:::cards
- actions/bulk-delete-action | BulkDeleteAction | Chọn nhiều dòng và xoá hàng loạt trong một giao dịch.
- resources/authorization | Phân quyền resource | Năm hàm quyền bắt buộc trên trait `Resource`.
:::
