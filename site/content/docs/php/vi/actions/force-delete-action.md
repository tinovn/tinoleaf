---
title: ForceDeleteAction
navTitle: ForceDeleteAction
groupTitle: Thao tác dòng
description: Thao tác xoá vĩnh viễn bản ghi trong thùng rác trên bảng PHP kèm hộp gõ tên xác nhận, kiểm quyền Policy::forceDelete và xử lý lỗi 409 khoá ngoại.
order: 60.26
---

`Table::forceDeleteAction()` gắn mục **Xoá vĩnh viễn** (tông đỏ cảnh báo) vào thực đơn của các dòng đang nằm trong thùng rác (`_can.trashed == true`) khi `Policy::forceDelete($user, $record)` cho phép. Giao diện luôn chặn bấm một chạm bằng hộp thoại `ConfirmDialog kind="type-name"` yêu cầu gõ đúng tên bản ghi trước khi gửi `POST {path}/_action/{resource}/force_delete`.

:::showcase action-force-delete

## Cách dùng {#cach-dung}

```php check="Table,TextColumn,column,label,deleteAction,restoreAction,forceDeleteAction,bulkForceDeleteAction"
Table::make()
    ->column(TextColumn::make('name')->label('Sản phẩm'))
    ->deleteAction()
    ->restoreAction()
    ->forceDeleteAction()
    ->bulkForceDeleteAction();
```

## Các tuỳ chọn và điều kiện {#tuy-chon}

### Yêu cầu trait `SoftDeletes` trên model {#soft-delete}

Gắn `forceDeleteAction()` hoặc `bulkForceDeleteAction()` trên resource mà model không dùng `SoftDeletes` sẽ dừng khởi động tại `Panel::check()`:

```php check="Table,forceDeleteAction,bulkForceDeleteAction"
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

final class Product extends Model
{
    use SoftDeletes;
}
```

### Quyền riêng `Policy::forceDelete` {#can-force-delete}

`forceDelete(User $user, Model $record): bool` tách biệt hoàn toàn với `delete(...)` và nếu không khai báo trên Policy sẽ mặc định từ chối (`false`), giúp nhân viên có thể xoá mềm vào thùng rác trong khi chỉ quản trị viên được phép xoá cứng:

```php check="Table,forceDeleteAction"
// app/Policies/ProductPolicy.php
public function forceDelete(User $user, Product $product): bool
{
    return $user->is_admin;
}
```

### Xác nhận an toàn và lỗi ràng buộc `409 Conflict` {#xac-nhan-409}

- **Xoá vĩnh viễn 1 bản ghi:** hộp thoại bắt gõ chính xác tên bản ghi (`kind="type-name"`, không đóng khi bấm nền ngoài) mới mở nút **Xoá vĩnh viễn**.
- **Xoá vĩnh viễn hàng loạt (`bulkForceDeleteAction()`):** mở hộp thoại xác nhận cảnh báo đỏ trước khi gửi `POST {path}/_action/{resource}/bulk_force_delete` với 1–100 khoá.
- **Chỉ bản ghi trong thùng rác:** máy chủ chỉ nạp bản ghi có `deleted_at`; bản ghi chưa xoá trả `404` (cả lô khi xoá hàng loạt), nên muốn xoá vĩnh viễn phải chuyển vào thùng rác trước.
- **Ràng buộc khoá ngoại (`409 Conflict`):** khi bản ghi vẫn đang được bảng khác tham chiếu (`RESTRICT`), giao dịch quay lui và trả `409`; bộ hiển thị hiện rõ thông báo xung đột trong toast lỗi.

:::cards
- actions/restore-action | RestoreAction | Khôi phục bản ghi đã xoá mềm khỏi thùng rác.
- resources/soft-deletes | Xoá mềm và thùng rác | Thiết lập `SoftDeletes`, bộ lọc Thùng rác và kiểm tra lúc khởi động.
:::
