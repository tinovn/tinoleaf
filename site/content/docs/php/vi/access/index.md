---
title: Người dùng và quyền
navTitle: Tổng quan
sectionTitle: Người dùng và quyền
description: Chặn cổng vào panel bằng Panel::access và loginGuard, thực thi Laravel Policy mặc định từ chối và bảo vệ phiên quản trị ở mọi request PHP.
order: 90
---

Tinoleaf bản PHP bảo vệ khu quản trị qua ba lớp kế tiếp nhau: cổng kiểm tra vào panel (`access` và `loginGuard`), lớp Laravel Policy mặc định từ chối trên từng `Resource` và bộ header bảo mật gắn trên mọi phản hồi dưới đường dẫn panel.

## Cổng vào panel (`access` và `loginGuard`) {#cong-vao-panel}

```php file="app/Policies/AdminPanelPolicy.php" check="Authenticatable"
<?php

declare(strict_types=1);

namespace App\Policies;

use App\Models\User;

final class AdminPanelPolicy
{
    public function viewPanel(User $user): bool
    {
        return (bool) $user->is_admin;
    }

    public function loginGuard(User $user): bool
    {
        return $user->email_verified_at !== null && ! $user->is_locked;
    }
}
```

- **`->access(Closure|array $callback)`:** bắt buộc trên mọi `Panel` (thiếu → dừng `boot()`); quyết định ai được phép vào khu quản trị.
- **`->loginGuard(Closure|array $callback)`:** tuỳ chọn; kiểm tra trạng thái an toàn tài khoản (đã xác minh email, không bị khoá, cấm hoặc tạm ngưng).
- **Kiểm tra trên mọi request:** middleware `PanelAccess` chạy cả `access` lẫn `loginGuard` ở `_login`, `_login/2fa` và **mọi** request đã đăng nhập. Khoá tài khoản sẽ chặn tức thì mọi phiên và cookie remember đang mở bằng mã `403`.

## Policy trên từng resource {#policy-resource}

Sau khi qua cổng panel, mọi thao tác đọc và ghi trên từng resource đi qua 5 phương thức Laravel Policy bắt buộc (`viewAny`, `view`, `create`, `update`, `delete`) cùng phạm vi dòng `Resource::query($user)`:

```php file="app/Policies/ProductPolicy.php" check="Authenticatable"
final class ProductPolicy
{
    public function viewAny(User $user): bool { return (bool) $user->is_admin; }
    public function view(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function create(User $user): bool { return (bool) $user->is_admin; }
    public function update(User $user, Product $product): bool { return (bool) $user->is_admin; }
    public function delete(User $user, Product $product): bool { return (bool) $user->is_admin; }
}
```

:::cards
- access/sign-in-and-sessions | Đăng nhập và giới hạn thử | Luồng `_login` dựng sẵn, ba tầng `RateLimiter` nguyên tử, lỗi `422` đồng nhất và lệnh `make:tinoleaf-user`.
- access/security-headers-and-csrf | Header bảo mật và CSRF | CSP chỉ `'self'`, chống nhúng khung, cookie `XSRF-TOKEN` mã hoá và kiểm tra đổi người dùng.
- access/profile-and-two-factor | Hồ sơ và xác thực hai bước | Đổi mật khẩu, TOTP, mã khôi phục, danh sách phiên và khung khu nhân viên.
- resources/authorization | Phân quyền resource | Chi tiết 5 quyền cơ bản + 2 quyền xoá mềm của Laravel Policy và cờ `_can`.
:::
