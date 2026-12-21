---
title: Phân quyền resource
navTitle: Phân quyền resource
description: Áp Laravel Policy mặc định từ chối trên mọi Tinoleaf\Resource, kiểm quyền trước Validator và điều khiển cờ _can từng dòng.
order: 34
---

Tinoleaf bản PHP dùng trực tiếp lớp **Laravel Policy** theo nguyên tắc **mặc định từ chối (deny-by-default)**. Cách tìm Policy của mỗi `Resource`: nếu khai báo `protected static ?string $policy = ...;` thì dùng lớp đó; ngược lại gọi `Gate::getPolicyFor(Resource::$model)`. Thiếu lớp Policy hoặc thiếu bất kỳ phương thức nào trong 5 quyền cơ bản sẽ dừng ứng dụng ngay lúc `Panel::check()`.

## Năm quyền bắt buộc của một resource {#nam-quyen}

```php file="app/Policies/ProductPolicy.php" check="Authenticatable"
<?php

declare(strict_types=1);

namespace App\Policies;

use App\Models\Product;
use App\Models\User;

final class ProductPolicy
{
    public function viewAny(User $user): bool { return (bool) $user->is_admin; }
    public function view(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function create(User $user): bool { return (bool) $user->is_admin; }
    public function update(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function delete(User $user, Product $product): bool { return (bool) $user->is_admin; }
}
```

| Phương thức Policy | Chữ ký | Phạm vi bảo vệ |
| --- | --- | --- |
| `viewAny` | `viewAny(User $user): bool\|Response` | Hiện mục menu thanh bên, `_schema` trang danh sách, `GET _rows/{slug}`, `TableWidget`, tiêu đề cột quan hệ và `_options` |
| `view` | `view(User $user, Model $record): bool\|Response` | Mở chi tiết một bản ghi: `_schema?page={slug}/{key}`, `GET _infolist/{slug}/{key}`, `GET _records/{slug}/{key}` và `_files` (kiểm `viewAny` trước) |
| `create` | `create(User $user): bool\|Response` | Nút Tạo mới, `_schema?page={slug}/create`, `_options` trên form tạo, `POST _records/{slug}` và nhập CSV |
| `update` | `update(User $user, Model $record): bool\|Response` | Trang sửa (`viewAny` + `view` + `update`), nút sửa trên dòng, `_options?record={key}`, `PATCH _records/{slug}/{key}` và kéo thả sắp xếp |
| `delete` | `delete(User $user, Model $record): bool\|Response` | Nút xoá trên dòng, `DELETE _records/{slug}/{key}` và quyền từng bản ghi trong `POST _action/{slug}/bulk_delete` |

Mỗi phương thức có thể trả về `bool` hoặc `Illuminate\Auth\Access\Response`, và Tinoleaf tôn trọng phương thức `before(User $user, string $ability)` nếu lớp Policy đó có khai báo.

> [!WARNING]
> `Policy::view` chỉ chặn mở một bản ghi theo khoá, **không** ẩn dòng đó khỏi `GET _rows/{slug}`, `TableWidget` hay danh sách lựa chọn quan hệ. Muốn ẩn hẳn bản ghi khỏi danh sách, hãy lọc trong `Resource::query($user)`.

## Hai quyền bổ sung khi model dùng `SoftDeletes` {#quyen-xoa-mem}

Khi Eloquent model dùng trait `SoftDeletes`, resource hỗ trợ thêm 2 phương thức Policy tuỳ chọn. Nếu không khai báo phương thức đó trên Policy, kết quả luôn là **`false`**:

| Phương thức Policy | Phạm vi bảo vệ |
| --- | --- |
| `restore(User $user, Model $record)` | Nút `restoreAction()` trong thùng rác, nút **Khôi phục** trên banner trang Xem/Sửa và endpoint `POST _action/{slug}/restore` / `bulk_restore` |
| `forceDelete(User $user, Model $record)` | Nút `forceDeleteAction()` trong thùng rác và endpoint `POST _action/{slug}/force_delete` / `bulk_force_delete` |

## Kiểm quyền luôn chạy trước `Validator` {#truoc-kiem-du-lieu}

Trên mọi endpoint ghi (`POST`, `PATCH`, `DELETE`, action tuỳ chỉnh và nhập CSV), Tinoleaf kiểm tra cổng vào panel, nạp bản ghi qua `Resource::query($user)` (`404` nếu ngoài phạm vi), rồi gọi Policy **trước khi** chạy `Validator` của `rules()`. Người không có quyền luôn nhận `403`, không bao giờ nhận `422`, tránh dò dữ liệu qua `Rule::unique` hay `Rule::exists`.

## Cờ `page.can` và `_can` trên từng dòng {#co-can}

- Trong `_schema` trang danh sách, `page.can.create` phản ánh `Policy::create($user)`, còn `page.can.update` và `page.can.delete` báo bảng có bật thao tác sửa/xoá tương ứng hay không.
- Trong `_rows`, mỗi dòng mang `_can: { view, update, delete }` (thêm `restore`, `force_delete`, `trashed` khi bật `SoftDeletes`) tính riêng trên từng model để giao diện ẩn nút không có quyền, trong khi máy chủ kiểm lại Policy khi thực thi.

:::cards
- resources/soft-deletes | Xoá mềm và thùng rác | Cách dùng trait `SoftDeletes` cùng `restore` và `forceDelete`.
- resources/scoping | Giới hạn phạm vi dòng | Lọc tập bản ghi người dùng được đọc và ghi bằng `Resource::query($user)`.
- access | Người dùng và quyền | Kết hợp `Panel::access`, `loginGuard` và Laravel Policy.
:::
