---
title: Xoá mềm và thùng rác
navTitle: Xoá mềm & thùng rác
description: Bật vòng đời xoá mềm tự động khi Eloquent model dùng trait SoftDeletes, tách quyền Policy restore / forceDelete và bộ lọc Thùng rác ?trashed=with|only.
order: 34.5
---

Xoá mềm giữ lại bản ghi đã xoá trong bảng bằng cột `deleted_at`, ẩn chúng khỏi danh sách mặc định, ô chọn quan hệ và `TableWidget`, đồng thời cho phép người có quyền lọc thùng rác, khôi phục hoặc xoá vĩnh viễn.

## Tự động phát hiện từ trait `SoftDeletes` {#khai-bao}

`Resource::softDeleteColumn()` tự kiểm tra xem `$model` có dùng `Illuminate\Database\Eloquent\SoftDeletes` hay không. Bạn chỉ cần gắn trait `SoftDeletes` lên model và khai báo thêm `restore()` / `forceDelete()` trên Policy:

```php file="app/Models/Product.php" check="Model,SoftDeletes"
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

final class Product extends Model
{
    use SoftDeletes;
}
```

```php file="app/Policies/ProductPolicy.php" check="Authenticatable"
final class ProductPolicy
{
    public function viewAny(User $user): bool { return (bool) $user->is_admin; }
    public function view(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function create(User $user): bool { return (bool) $user->is_admin; }
    public function update(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function delete(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function restore(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function forceDelete(User $user, Product $product): bool { return (bool) $user->is_admin; }
}
```

Nếu Policy không định nghĩa `restore` hoặc `forceDelete`, Tinoleaf mặc định trả **`false`** (từ chối) cho tới khi bạn khai báo tường minh.

## Gắn thao tác thùng rác trên bảng {#thao-tac-bang}

Gắn bốn phương thức dựng sẵn trên `Table`: `restoreAction()`, `forceDeleteAction()`, `bulkRestoreAction()` và `bulkForceDeleteAction()`:

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="Table,TextColumn"
Table::make()
    ->column(TextColumn::make('name')->label('Sản phẩm'))
    ->editAction()
    ->deleteAction()
    ->restoreAction()
    ->forceDeleteAction()
    ->bulkDeleteAction()
    ->bulkRestoreAction()
    ->bulkForceDeleteAction();
```

> [!WARNING]
> `Panel::check()` kiểm tra ngay lúc `boot()`: nếu bảng gắn bất kỳ thao tác thùng rác nào trong bốn phương thức trên mà `$model` không dùng trait `SoftDeletes`, ứng dụng sẽ dừng khởi động kèm hướng dẫn sửa.

## Hành vi giao diện và hợp đồng HTTP {#giao-dien-http}

| Thành phần | Hành vi khi `$model` dùng `SoftDeletes` |
| --- | --- |
| Bộ lọc **Thùng rác** | Tự hiện trên hàng lọc với 3 lựa chọn: **Thùng rác: mặc định** (ẩn đã xoá), **Cả đã xoá** (`?trashed=with`) và **Chỉ thùng rác** (`?trashed=only`) |
| `GET _rows/{slug}` | Mặc định chỉ trả dòng có `deleted_at IS NULL`; giá trị `trashed` lạ hoặc gửi trên resource không dùng `SoftDeletes` trả `422` |
| Ô chọn `_options` và `TableWidget` | Luôn loại trừ bản ghi đã xoá mềm để không chọn nhầm bản ghi trong thùng rác |
| Dòng trong thùng rác (`_can.trashed`) | Hiện nhãn **Đã xoá**, ẩn nút **Sửa** / **Xoá** thường, chỉ hiện **Khôi phục** và **Xoá vĩnh viễn** theo `_can.restore` và `_can.force_delete` |
| Trang Xem và trang Sửa (`page.trashed`) | Hiện cảnh báo vàng `"Bản ghi này đang nằm trong thùng rác."` đầu trang kèm nút **Khôi phục** khi có quyền. Trang Sửa chỉ xem: các trường bị khóa, không có nút lưu |
| Bảng quan hệ của bản ghi trong thùng rác | Chỉ xem. Thêm, sửa, xóa, sắp xếp, gắn hay gỡ bản ghi con trả `409` kèm câu báo khôi phục bản ghi cha trước |
| `DELETE _records/{slug}/{key}` | Chuyển bản ghi chưa xoá vào thùng rác (`$record->delete()`); bản ghi đã ở sẵn trong thùng rác trả `404` |
| `POST _action/{slug}/restore` và `bulk_restore` | Nạp bản ghi đang ở thùng rác qua `query($user)->onlyTrashed()`, kiểm `Policy::restore` trong transaction và gọi `$record->restore()` |
| `POST _action/{slug}/force_delete` và `bulk_force_delete` | Chỉ nạp bản ghi trong thùng rác (bản ghi chưa xoá trả `404`), kiểm `Policy::forceDelete`, bắt gõ đúng tên bản ghi khi xoá đơn lẻ, gọi `$record->forceDelete()`; vướng khoá ngoại quay lui transaction và trả `409 Conflict` |
| Custom action | Chỉ chạy trên bản ghi chưa xoá: bản ghi trong thùng rác trả `404`, và dòng trong thùng rác có mọi `_can.actions` là `false` |

## Lưu ý ràng buộc `UNIQUE` trong cơ sở dữ liệu {#unique-index}

Chỉ mục `UNIQUE` (như `products.sku`) vẫn tính cả bản ghi đang nằm trong thùng rác. `Rule::unique('products', 'sku')` kiểm toàn bảng nên khi tạo mới trùng SKU sẽ trả `422` rõ ràng theo trường thay vì lỗi `500`. Nếu nghiệp vụ cần tái sử dụng giá trị đã xoá mềm, hãy dùng chỉ mục duy nhất từng phần (`WHERE deleted_at IS NULL`) trên PostgreSQL hoặc đổi hậu tố trước khi xoá mềm.

:::cards
- actions/restore-action | RestoreAction | Khôi phục từng dòng và hàng loạt từ thùng rác.
- actions/force-delete-action | ForceDeleteAction | Xoá vĩnh viễn bản ghi kèm hộp gõ tên xác nhận và xử lý 409.
- resources/authorization | Phân quyền resource | Đầy đủ 7 quyền Laravel Policy khi bật `SoftDeletes`.
:::
