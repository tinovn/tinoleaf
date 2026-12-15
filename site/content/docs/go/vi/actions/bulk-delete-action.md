---
title: BulkDeleteAction
navTitle: BulkDeleteAction
groupTitle: Thao tác hàng loạt
description: Xoá hàng loạt từ 1 đến 100 bản ghi trong một giao dịch trên bảng Go, kiểm phạm vi Query(ctx, user), lọc CanDelete từng dòng và báo chính xác số dòng bỏ qua.
order: 60.3
---

`Table.BulkDeleteAction()` bật hộp kiểm chọn dòng trên bảng danh sách và thanh thao tác **Xoá đã chọn** kèm hộp thoại xác nhận. Khi gửi `POST {path}/_action/{resource}/bulk_delete`, máy chủ gộp trùng `ids` (giới hạn `1..100`), xác minh mọi bản ghi đều thuộc `Resource.Query(ctx, user)`, chạy xoá trong một `db.Transaction` duy nhất cho các bản ghi thoả `CanDelete` và trả `ActionResult` báo số dòng bỏ qua.

:::showcase action-bulk-delete

## Cách dùng {#cach-dung}

```go check="NewTable,NewTextColumn,Column,Label,EditAction,DeleteAction,BulkDeleteAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm")).
	EditAction().
	DeleteAction().
	BulkDeleteAction()
```

## Các tuỳ chọn {#tuy-chon}

### `Table.BulkDeleteAction` {#table-bulk-delete}

Bật chế độ chọn nhiều dòng trên `DataTable` và nối `schema.BulkAction{Type: schema.BulkActionDelete}` vào lược đồ bảng.

```go check="NewTable,BulkDeleteAction"
tinoleaf.NewTable().BulkDeleteAction()
```

### Giới hạn lô `1..100` và chốt phạm vi `404` {#scope-and-limits}

Mảng `ids` bắt buộc có từ `1` đến `100` khoá sau khi gộp trùng (rỗng hoặc quá `100` trả `422`). Toàn bộ khoá được nạp qua `Resource.Query(ctx, user)`: chỉ cần một khoá sai dạng chuẩn hoặc nằm ngoài phạm vi dòng của người dùng, cả lô trả `404` và không xoá dòng nào.

```go check="Query"
Query: func(ctx context.Context, user *models.User) *model.Builder[models.Product] {
	return model.Query[models.Product]()
},
```

### Kiểm `CanDelete` từng dòng và giao dịch toàn lô {#per-row-transaction}

Các bản ghi nằm trong `Query` nhưng bị `CanDelete(record)` từ chối sẽ được giữ nguyên và đếm vào phần bỏ qua (`NotificationWarning` báo rõ số đã xoá và số bị từ chối). Toàn bộ lời gọi `Resource.Delete` (hoặc `model.Delete`) chạy trong một `db.Transaction`: nếu một dòng lỗi giữa chừng (như trả `409`), toàn bộ lô được quay lui.

```go check="CanDelete"
CanDelete: func(record *models.Product) auth.Ability[models.User] {
	return policies.CanDeleteProduct(record)
},
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,PostJSON,AssertOK,AssertStatus"
admin := client.ActingAs(adminUser)
admin.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{"1", "2"}}).AssertOK()
admin.PostJSON("/admin/_action/products/bulk_delete", map[string]any{"ids": []string{}}).AssertStatus(422)
```

:::cards
- actions/delete-action | DeleteAction | Thao tác xoá từng dòng đơn lẻ và xử lý lỗi ràng buộc `409`.
- reference/http-contract | Hợp đồng HTTP & Schema v1 | Quy cách đầy đủ của `POST {path}/_action/{resource}/bulk_delete`.
:::
