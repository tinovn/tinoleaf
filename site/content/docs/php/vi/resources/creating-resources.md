---
title: Tạo resource
navTitle: Tạo resource
description: Sinh lớp con Tinoleaf\Resource và Laravel Policy mặc định từ chối từ Eloquent model bằng php artisan make:tinoleaf-resource.
order: 31
---

Bạn có thể tự viết lớp con `Tinoleaf\Resource` hoặc sinh tự động từ Eloquent model trong `app/Models/` bằng lệnh Artisan `make:tinoleaf-resource`.

## Sinh mã tự động từ Eloquent model {#sinh-tu-model}

Truyền cờ `--generate` để lệnh đọc lược đồ bảng và `$casts` của model, điền sẵn `table()`, `form()`, `rules()` cùng lớp Policy:

```sh
php artisan make:tinoleaf-resource Product --generate
```

Lệnh không bao giờ ghi đè tệp đã tồn tại và tạo:

- `app/Tinoleaf/Admin/Resources/ProductResource.php` — lớp con `Tinoleaf\Resource` kèm `table()`, `form()`, `rules()` và `query()`
- `app/Policies/ProductPolicy.php` — 5 phương thức `viewAny`, `view`, `create`, `update`, `delete` (thêm `restore` và `forceDelete` nếu model dùng `SoftDeletes`), tất cả đều trả `false`

Nếu bỏ `--generate`, lệnh sinh khung `table()` và `form()` rỗng để bạn tự khai báo từng cột và trường. Truyền `--panel=warehouse` khi muốn sinh resource cho một panel khác `/admin`.

## Tự động loại bỏ cột nhạy cảm {#loai-cot-nhay-cam}

`--generate` kiểm tra cả tên cột CSDL lẫn thuộc tính `$hidden` của model để tự động loại bỏ:

- **Khoá, mốc thời gian và cột ẩn:** khoá chính (`id`), `created_at`, `updated_at`, `deleted_at` và mọi cột trong `$hidden`.
- **Thông tin xác thực và bí mật:** `password`, `remember_token`, `token`, `secret`, `api_key`, `otp`, `pin`, `two_factor_secret`, `recovery_codes`, `hash`, `salt`.
- **Cờ cấp quyền và khoá tài khoản:** `is_admin`, `role`, `permission`, `scope`, `email_verified_at`, `is_locked`, `banned_at`, `suspended_at`.
- **Số dư và định danh cá nhân:** `balance`, `wallet`, `credit`, `salary`, `passport`, `national_id`, `cccd`, `cmnd`, `card`, `cvv`, `iban`.

Danh sách cột bị bỏ qua kèm lý do được ghi rõ ở chú thích đầu tệp resource.

## Đăng ký vào `PanelProvider` {#dang-ky-panel}

Truyền lớp resource vào `->resource(...)` trong `AdminPanelProvider::panel()`:

```php file="app/Providers/AdminPanelProvider.php" check="Panel"
$panel
    ->navigationGroup('Hàng hoá')
    ->resource(ProductResource::class)
    ->resource(CategoryResource::class);
```

> [!WARNING]
> Trong phạm vi một panel, mỗi Eloquent model chỉ được gắn **tối đa một resource** vì tiêu đề quan hệ và `_options` tìm resource đích theo lớp model (hai panel khác nhau vẫn có thể đăng ký hai resource khác nhau cho cùng một model, kèm `protected static ?string $policy = ...;`). Mọi model đích của `->relationship(...)` phải có resource trong cùng panel, nếu thiếu `Panel::check()` sẽ dừng ứng dụng lúc `boot()`.

:::cards
- resources/authorization | Phân quyền resource | Mở các phương thức Policy mặc định trả `false` trong `app/Policies/`.
- reference/commands | Lệnh Artisan | Bảng ánh xạ kiểu cột và tuỳ chọn đầy đủ của `make:tinoleaf-resource`.
:::
