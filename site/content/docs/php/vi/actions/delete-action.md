---
title: DeleteAction
navTitle: DeleteAction
groupTitle: Thao tác dòng
description: Thao tác xoá một bản ghi kèm hộp thoại xác nhận trên bảng PHP, ẩn tự động khi không có quyền Policy::delete và hỗ trợ lỗi xung đột 409 rõ nghĩa.
order: 60.2
---

`Table::deleteAction()` gắn mục **Xoá** (tông đỏ cảnh báo) vào thực đơn thao tác của từng dòng được `Policy::delete($user, $record)` cho phép. Khi người dùng bấm xoá, bộ hiển thị mở hộp thoại `ConfirmDialog` xác nhận tên bản ghi trước khi gọi `DELETE {path}/_records/{resource}/{key}`.

:::showcase action-delete

## Cách dùng {#cach-dung}

```php check="Table,TextColumn,column,label,editAction,deleteAction"
Table::make()
    ->column(TextColumn::make('name')->label('Danh mục'))
    ->editAction()
    ->deleteAction();
```

## Các tuỳ chọn {#tuy-chon}

### `Table::deleteAction` {#table-delete-action}

Nối hành động dòng `RowActionType::Delete` vào `Table`. Dòng có `_can.delete == false` tự động ẩn mục xoá.

```php check="Table,deleteAction"
Table::make()->deleteAction();
```

### `Policy::delete` {#can-delete}

`CategoryPolicy::delete(User $user, Category $record): bool` kiểm tra quyền xoá trên từng bản ghi, vừa đặt cờ `_can.delete` khi chiếu dòng vừa bảo vệ endpoint `DELETE {path}/_records/{resource}/{key}` (`403` nếu từ chối, `404` nếu nằm ngoài `Resource::query($user)`).

```php check="Table,deleteAction"
// app/Policies/CategoryPolicy.php
public function delete(User $user, Category $category): bool
{
    return $user->is_admin;
}

// Trong CategoryResource::table(Table $table)
$table->deleteAction();
```

### `Resource::deleteRecord` và xử lý xung đột `409` {#delete-handler}

Mặc định `Resource::deleteRecord` gọi `$record->delete()` trên thể hiện Eloquent để giữ đủ sự kiện và observer của model (trả `204 No Content`). Bạn có thể ghi đè `deleteRecord` để ném ngoại lệ HTTP `409` rõ nghĩa khi còn bản ghi phụ thuộc:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/CategoryResource.php" check="Table,deleteAction"
use App\Models\Category;
use App\Models\Product;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

public static function deleteRecord(Model $record, Authenticatable $user): void
{
    /** @var Category $record */
    $products = Product::query()->where('category_id', $record->id)->count();
    if ($products > 0) {
        throw new ConflictHttpException(
            "Danh mục {$record->name} còn {$products} sản phẩm: chuyển sản phẩm sang danh mục khác trước khi xoá."
        );
    }

    $record->delete();
}
```

## Kiểm thử {#kiem-thu}

```php check="Json,Error"
$forbidden = $this->actingAs($viewer)->deleteJson('/admin/_records/products/1')->assertForbidden();
Json::decode(Error::class, $forbidden->getContent());

$this->actingAs($admin)->deleteJson('/admin/_records/products/3')->assertNoContent();
```

:::cards
- actions/bulk-delete-action | BulkDeleteAction | Chọn nhiều dòng và xoá hàng loạt trong một giao dịch.
- resources/authorization | Phân quyền resource | Năm phương thức bắt buộc trên Laravel Policy của mỗi `Resource`.
:::
