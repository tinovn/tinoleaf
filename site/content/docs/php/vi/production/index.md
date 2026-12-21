---
title: Triển khai production
navTitle: Tổng quan
sectionTitle: Triển khai production
description: Triển khai ứng dụng Laravel 13 dùng Tinoleaf PHP với PHP-FPM hoặc FrankenPHP, cache dùng chung, TrustProxies, lịch dọn tệp tải lên và đường dẫn con assetPrefix.
order: 110
---

Gói `tinovn/tinoleaf` đi kèm bộ hiển thị React dựng sẵn (`php/dist/`) phục vụ qua `/vendor/tinoleaf/{file}`, nên máy chủ production **không cần** cài Node.js hay chạy Vite để xây giao diện panel.

## Các biến môi trường cốt lõi trên production {#bien-moi-truong}

| Biến | Giá trị khuyến nghị | Ý nghĩa bảo mật và vận hành |
| --- | --- | --- |
| `APP_ENV` / `APP_DEBUG` | `production` / `false` | Tắt stack trace debug và bật bộ đệm tối ưu của Laravel |
| `APP_URL` | `https://admin.example.com` | Xác định host tin cậy và sinh URL HTTPS chuẩn |
| `CACHE_STORE` | `redis` hoặc `database` | Dùng chung bộ đếm `RateLimiter` của `_login` và 2FA giữa các worker PHP-FPM (`null` bị chặn lúc khởi động; dùng `redis` khi dùng `Tinoleaf::verifyTotp()` trong transaction) |
| `SESSION_DRIVER` | `database` hoặc `redis` | Lưu bền phiên quản trị đã xoay ID qua các lần khởi động lại (`database` bắt buộc khi bật `Profile::sessions()`) |
| `SESSION_SECURE_COOKIE` | `true` | Gắn cờ `Secure` lên cookie phiên và cookie `XSRF-TOKEN` |

## Tối ưu và kiểm tra trước khi chạy thật {#toi-uu}

```sh
php artisan tinoleaf:check
php artisan config:cache
php artisan route:cache
php artisan view:cache
```

Đưa `php artisan tinoleaf:check` vào pipeline CI/CD để phát hiện sớm mọi cột chuỗi bị đổi tên sau migration. Khi dùng `FileUpload`, lập lịch chạy `php artisan tinoleaf:prune-uploads` định kỳ mỗi giờ trong `routes/console.php` để dọn tệp trung gian chưa gắn vào bản ghi.

## Cấu hình reverse proxy tin cậy (`TrustProxies`) {#proxy-tin-cay}

Khi đặt Laravel sau nginx, Caddy hoặc load balancer trên `127.0.0.1`, cấu hình `trustProxies` trong `bootstrap/app.php` để bộ đếm đăng nhập và `RequestContext::$ip` đọc đúng IP khách từ `X-Forwarded-For` cùng `X-Forwarded-Proto`:

```php file="bootstrap/app.php" check="Panel"
->withMiddleware(function (Middleware $middleware): void {
    $middleware->trustProxies(at: ['127.0.0.1']);
})
```

## Chạy panel dưới đường dẫn con (`assetPrefix`) {#duong-dan-con}

Khi ứng dụng chạy dưới một đường dẫn con (ví dụ `/portal/admin`) trên tên miền dùng chung, đặt đồng thời `->path(...)` và `->assetPrefix(...)` trong `PanelProvider`:

```php file="app/Providers/AdminPanelProvider.php" check="Panel"
$panel
    ->id('admin')
    ->path('/portal/admin')
    ->assetPrefix('/portal');
```

1. Khung HTML phát đường dẫn tương đối gốc `/portal/vendor/tinoleaf/tinoleaf.{css,js}?id=<mã-băm>`, giữ cùng origin với CSP `'self'`.
2. Trên nginx, chuyển `/portal/admin/...` vào PHP-FPM / FrankenPHP và viết lại `/portal/vendor/` -> `/vendor/`.
3. Tách cookie theo đường dẫn con bằng `SESSION_PATH=/portal` và tên `SESSION_COOKIE` riêng để các ứng dụng cùng tên miền không ghi đè phiên hay `XSRF-TOKEN` của nhau.

:::cards
- panels/boot-checks | Kiểm tra lúc khởi động | Xem lại bước kiểm `Panel::check()` và `php artisan tinoleaf:check`.
- access/security-headers-and-csrf | Header bảo mật và CSRF | Đối chiếu yêu cầu CSP và cookie bảo mật.
:::
