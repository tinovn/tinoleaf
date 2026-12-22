---
title: Đăng nhập và giới hạn thử
navTitle: Đăng nhập và giới hạn thử
description: Thứ tự xử lý đăng nhập dựng sẵn của Tinoleaf PHP, ba tầng RateLimiter trước khi kiểm mật khẩu, lỗi 422 đồng nhất, xoay mã phiên và lệnh make:tinoleaf-user.
order: 91
---

Tinoleaf cung cấp sẵn màn hình đăng nhập (vẽ trực tiếp từ `data-boot` trong khung HTML mà không mở `_schema` cho khách), kết nối với `POST {path}/_login` và `POST {path}/_logout`.

## Sáu bước thực thi của `_login` {#thu-tu-login}

`POST {path}/_login` xử lý đăng nhập theo sáu bước chặt chẽ:

1. **Cắt khoảng trắng email:** bỏ khoảng trắng hai đầu; khoá bộ đếm được chuẩn hoá NFKD (bỏ dấu và độ rộng Unicode) chuyển chữ thường. Thiếu email hoặc mật khẩu trả `422` theo trường mà không trừ lượt thử.
2. **Lấy lượt trên ba bộ đếm `RateLimiter` trước khi kiểm mật khẩu:**
   - **Theo IP:** `20` lần / `15` phút (địa chỉ IPv6 gom theo dải `/64`).
   - **Theo tài khoản và IP kết hợp:** `5` lần / `15` phút — kẻ lạ chỉ biết email không khoá được quản trị viên ở IP khác.
   - **Theo tài khoản trên mọi IP:** `50` lần / `60` phút.
   Hết lượt ở bất kỳ bộ đếm nào sẽ trả ngay `429` kèm header `Retry-After` mà không băm mật khẩu.
3. **Kiểm mật khẩu không mở phiên:** kiểm bằng `Auth::guard($guard)->validate(...)` trước khi giữ phiên.
4. **Kiểm cổng panel:** chạy `access(...)` và `loginGuard(...)` (nếu có).
5. **Trả cùng một lỗi `422` cho mọi lý do từ chối:** sai email, sai mật khẩu hay bị chặn bởi `access`/`loginGuard` đều trả chung một thông báo `422` và không làm mất phiên sẵn có ở khu khách hàng.
6. **Xoay mã phiên khi thành công:** đăng nhập qua guard, gọi `$request->session()->regenerate()`, xoá hai bộ đếm gắn với email và trả `204` (hoặc `200 {"two_factor_required": true}` nếu tài khoản đã bật 2FA).

> [!WARNING]
> Bộ đếm nằm trong cache mặc định của Laravel (`CACHE_STORE`). Sau reverse proxy, cấu hình `TrustProxies` trong `bootstrap/app.php` để mọi khách không dùng chung IP `127.0.0.1`, và dùng store dùng chung (`database` hoặc `redis`) khi chạy nhiều worker PHP-FPM.

## Tạo quản trị viên bằng `make:tinoleaf-user` {#tao-quan-tri-vien}

```sh
php artisan make:tinoleaf-user
```

Lệnh tương tác hỏi tên, email (bắt buộc hợp lệ) và mật khẩu tối thiểu 12 ký tự, băm bằng `Hash::make()`, đặt `is_admin = true` và `email_verified_at = now()` rồi lưu vào bảng `users`.

:::cards
- access/password-reset | Quên mật khẩu | Link đặt lại mật khẩu dùng một lần qua email, không lộ email nào có tài khoản, có giới hạn lượt.
- access/security-headers-and-csrf | Header bảo mật và CSRF | Xem chi tiết CSP, header chống nhúng khung và cookie CSRF của Laravel.
- production | Triển khai production | Cấu hình `TrustProxies` và `CACHE_STORE` dùng chung trên máy chủ PHP-FPM.
:::
