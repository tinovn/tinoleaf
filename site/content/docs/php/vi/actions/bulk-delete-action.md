---
title: BulkDeleteAction
navTitle: BulkDeleteAction
groupTitle: Thao tác hàng loạt
description: Xoá hàng loạt từ 1 đến 100 bản ghi trong một giao dịch trên bảng PHP, kiểm phạm vi Resource::query($user), lọc Policy::delete từng dòng và báo chính xác số dòng bỏ qua.
order: 60.3
---

`Table::bulkDeleteAction()` bật hộp kiểm chọn dòng trên bảng danh sách và thanh thao tác **Xoá đã chọn** kèm hộp thoại xác nhận. Khi gửi `POST {path}/_action/{resource}/bulk_delete`, máy chủ gộp trùng `ids` (giới hạn `1..100`), xác minh mọi bản ghi đều thuộc `Resource::query($user)`, chạy xoá trong một `DB::transaction` duy nhất cho các bản ghi thoả `Policy::delete` và trả `ActionResult` báo số dòng bỏ qua.

:::showcase action-bulk-delete

## Cách dùng {#cach-dung}

```php check="Table,TextColumn,column,label,editAction,deleteAction,bulkDeleteAction"
Table::make()
    ->column(TextColumn::make('name')->label('Sản phẩm'))
    ->editAction()
    ->deleteAction()
    ->bulkDeleteAction();
```

## Các tuỳ chọn {#tuy-chon}

### `Table::bulkDeleteAction` {#table-bulk-delete}

Bật chế độ chọn nhiều dòng trên `DataTable` và nối `BulkActionType::Delete` vào lược đồ bảng.

```php check="Table,bulkDeleteAction"
Table::make()->bulkDeleteAction();
```

### Giới hạn lô `1..100` và chốt phạm vi `404` {#scope-and-limits}

Mảng `ids` bắt buộc có từ `1` đến `100` khoá sau khi gộp trùng (rỗng hoặc quá `100` trả `422`). Toàn bộ khoá được nạp qua `Resource::query($user)`: chỉ cần một khoá sai dạng chuẩn hoặc nằm ngoài phạm vi dòng của người dùng, cả lô trả `404` và không xoá dòng nào.

```php check="Table,bulkDeleteAction"
public static function query(Authenticatable $user): Builder
{
    return Product::query();
}
```

### Kiểm `Policy::delete` từng dòng và giao dịch toàn lô {#per-row-transaction}

Các bản ghi nằm trong `query($user)` nhưng bị `Policy::delete($user, $record)` từ chối sẽ được giữ nguyên và đếm vào phần bỏ qua (`NotificationStatus::Warning` báo rõ số đã xoá và số bị từ chối). Toàn bộ lời gọi `Resource::deleteRecord` chạy trong một `DB::transaction`: nếu một dòng lỗi giữa chừng (như ném ngoại lệ `409`), toàn bộ lô được quay lui.

```php check="NotificationStatus"
// app/Policies/ProductPolicy.php
public function delete(User $user, Product $product): bool
{
    return $user->is_admin;
}
```

## Kiểm thử {#kiem-thu}

```php check="Json,ActionResult,ValidationError"
$ok = $this->actingAs($admin)
    ->postJson('/admin/_action/products/bulk_delete', ['ids' => ['1', '2']])
    ->assertOk();
Json::decode(ActionResult::class, $ok->getContent());

$invalid = $this->actingAs($admin)
    ->postJson('/admin/_action/products/bulk_delete', ['ids' => []])
    ->assertUnprocessable();
Json::decode(ValidationError::class, $invalid->getContent());
```

:::cards
- actions/delete-action | DeleteAction | Thao tác xoá từng dòng đơn lẻ và xử lý lỗi ràng buộc `409`.
- reference/http-contract | Hợp đồng HTTP & Schema v1 | Quy cách đầy đủ của `POST {path}/_action/{resource}/bulk_delete`.
:::
