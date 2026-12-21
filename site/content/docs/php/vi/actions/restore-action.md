---
title: RestoreAction
navTitle: RestoreAction
groupTitle: Thao tác dòng
description: Thao tác khôi phục bản ghi đã xoá mềm khỏi thùng rác từng dòng và hàng loạt trên bảng PHP, ẩn tự động khi chưa xoá hoặc thiếu Policy::restore.
order: 60.25
---

`Table::restoreAction()` gắn mục **Khôi phục** vào thực đơn của những dòng đang nằm trong thùng rác (`_can.trashed == true`) và được `Policy::restore($user, $record)` cho phép. Kết hợp `->bulkRestoreAction()` để khôi phục đồng thời 1–100 bản ghi trong một giao dịch qua `POST {path}/_action/{resource}/restore` và `bulk_restore`.

:::showcase action-restore

## Cách dùng {#cach-dung}

```php check="Table,TextColumn,column,label,editAction,deleteAction,restoreAction,bulkRestoreAction"
Table::make()
    ->column(TextColumn::make('name')->label('Sản phẩm'))
    ->editAction()
    ->deleteAction()
    ->restoreAction()
    ->bulkRestoreAction();
```

## Các tuỳ chọn và điều kiện {#tuy-chon}

### Yêu cầu trait `SoftDeletes` trên model {#soft-delete}

`restoreAction()` và `bulkRestoreAction()` bắt buộc model của resource dùng `Illuminate\Database\Eloquent\SoftDeletes` (được `Resource::softDeleteColumn()` tự phát hiện). Nếu model không có `SoftDeletes`, `Panel::check()` dừng lúc khởi động kèm chỉ dẫn cụ thể:

```php check="Table,restoreAction,bulkRestoreAction"
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

final class Product extends Model
{
    use SoftDeletes;
}
```

### Quyền riêng `Policy::restore` {#can-restore}

Nếu Policy không định nghĩa phương thức `restore(User $user, Model $record): bool`, Tinoleaf mặc định từ chối mọi tài khoản (`false`). Khi cho phép, bộ hiển thị vẽ mục **Khôi phục** trên dòng trong thùng rác, nút **Khôi phục đã chọn** trên thanh chọn hàng loạt và nút **Khôi phục** trên banner cảnh báo của trang Xem/Sửa.

```php check="Table,restoreAction"
// app/Policies/ProductPolicy.php
public function restore(User $user, Product $product): bool
{
    return $user->is_admin;
}
```

## Hợp đồng HTTP {#http}

- `POST {path}/_action/{resource}/restore` với thân `{"key": "15"}`: kiểm `Policy::viewAny`, nạp bản ghi đang nằm trong thùng rác qua `Resource::query($user)` (`404` nếu chưa xoá hoặc ngoài phạm vi), kiểm `Policy::restore` (`403` nếu từ chối), gọi `$record->restore()` trong transaction và trả `ActionResult`.
- `POST {path}/_action/{resource}/bulk_restore` với thân `{"ids": ["15", "16"]}` (1–100 khoá): kiểm `Policy::restore` từng dòng trong một transaction và báo rõ số bản ghi đã khôi phục hoặc bị bỏ qua.

:::cards
- actions/force-delete-action | ForceDeleteAction | Xoá vĩnh viễn bản ghi trong thùng rác với hộp gõ tên xác nhận.
- resources/soft-deletes | Xoá mềm và thùng rác | Tổng quan cấu hình `SoftDeletes`, bộ lọc Thùng rác và lưu ý `UNIQUE`.
:::
