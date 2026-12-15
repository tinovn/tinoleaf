---
title: DeleteAction
navTitle: DeleteAction
groupTitle: Thao tác dòng
description: Thao tác xoá một bản ghi kèm hộp thoại xác nhận trên bảng Go, ẩn tự động khi không có quyền và hỗ trợ lỗi xung đột 409 rõ nghĩa.
order: 60.2
---

`Table.DeleteAction()` gắn mục **Xoá** (tông đỏ cảnh báo) vào thực đơn thao tác của từng dòng được `Resource.CanDelete(record)` cho phép. Khi người dùng bấm xoá, bộ hiển thị mở hộp thoại `ConfirmDialog` xác nhận tên bản ghi trước khi gọi `DELETE {path}/_records/{resource}/{key}`.

:::showcase action-delete

## Cách dùng {#cach-dung}

```go check="NewTable,NewTextColumn,Column,Label,EditAction,DeleteAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&c.Name).Label("Danh mục")).
	EditAction().
	DeleteAction()
```

## Các tuỳ chọn {#tuy-chon}

### `Table.DeleteAction` {#table-delete-action}

Nối `schema.RowAction{Type: schema.RowActionDelete}` vào `*tinoleaf.Table`. Dòng có `_can.delete == false` tự động ẩn mục xoá.

```go check="NewTable,DeleteAction"
tinoleaf.NewTable().DeleteAction()
```

### `Resource.CanDelete` {#can-delete}

Trả về `auth.Ability[U]` kiểm tra quyền xoá trên từng bản ghi, vừa đặt cờ `_can.delete` khi chiếu dòng vừa bảo vệ endpoint `DELETE {path}/_records/{resource}/{key}` (`403` nếu từ chối, `404` nếu nằm ngoài `Query(ctx, user)`).

```go check="CanDelete"
CanDelete: func(record *models.Category) auth.Ability[models.User] {
	return policies.CanDeleteCategory(record)
},
```

### `Resource.Delete` và xử lý xung đột `409` {#delete-handler}

Nếu `Resource.Delete` để `nil`, Tinoleaf xoá bằng `model.Delete(ctx, record)` để chạy đủ hook và sự kiện của model (trả `204 No Content`). Bạn có thể gán hàm `Delete` tuỳ chỉnh trả lỗi `409` rõ nghĩa khi còn bản ghi phụ thuộc:

{{go-snippet:category-delete}}

## Kiểm thử {#kiem-thu}

```go check="ActingAs,DeleteJSON,AssertForbidden,AssertNoContent"
client.ActingAs(viewerUser).DeleteJSON("/admin/_records/products/1").AssertForbidden()
client.ActingAs(adminUser).DeleteJSON("/admin/_records/products/3").AssertNoContent()
```

:::cards
- actions/bulk-delete-action | BulkDeleteAction | Chọn nhiều dòng và xoá hàng loạt trong một giao dịch.
- resources/authorization | Phân quyền resource | Năm trường `auth.Ability` bắt buộc trên `Resource`.
:::
