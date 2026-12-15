---
title: Triển khai production
navTitle: Tổng quan
sectionTitle: Triển khai production
description: Triển khai một tệp thực thi Rust duy nhất đã nhúng sẵn giao diện Tinoleaf, cấu hình cache dùng chung, reverse proxy tin cậy và đường dẫn con asset_prefix.
order: 110
---

Nhờ `tinoleaf-react` nhúng trọn gói giao diện đã biên dịch (`tinoleaf.js`, `tinoleaf.css` và các phông chữ `.woff2` tự host) vào tệp thực thi Rust qua `laravel::embed!("dist")`, máy chủ production không cần cài Node.js hay tách CDN tĩnh riêng.

## Các biến môi trường cốt lõi trên production {#bien-moi-truong}

| Biến | Giá trị khuyến nghị | Ý nghĩa bảo mật và vận hành |
| --- | --- | --- |
| `APP_ENV` / `APP_DEBUG` | `production` / `false` | Bật `TrustHosts` theo `APP_URL` và tắt toàn bộ trang lỗi debug |
| `APP_URL` | `https://admin.example.com` | Xác định host tin cậy và bật mặc định cờ `Secure` cho cookie |
| `CACHE_STORE` | `database` hoặc `redis` | Dùng chung bộ đếm đăng nhập `_login` giữa các tiến trình (`discard` dừng khởi động; `memory` chỉ đếm trong từng tiến trình) |
| `SESSION_DRIVER` | `database` hoặc `redis` | Lưu bền phiên quản trị đã xoay ID qua các lần khởi động lại |
| `SESSION_SECURE_COOKIE` | `true` | Gắn cờ `Secure` lên cả cookie phiên và `XSRF-TOKEN` trên HTTPS |
| `DATABASE_URL` (SQLite) | `sqlite:///var/lib/app/data.sqlite?mode=rwc` | Cú pháp đường dẫn tuyệt đối của Rust SQLite (ba dấu gạch chéo trước đường dẫn bắt đầu bằng `/`) |

## Cấu hình reverse proxy tin cậy {#proxy-tin-cay}

Khi chạy sau nginx hoặc Caddy trên `127.0.0.1`, khai báo `trust_proxies` trong `src/app.rs` để bộ đếm đăng nhập (`5 lần / 15 phút` theo email + IP và `20 lần / 15 phút` theo IP) đọc đúng IP thật của khách từ `X-Forwarded-For` cùng giao thức `X-Forwarded-Proto`, đồng thời tự gỡ bỏ mọi header giả mạo đi thẳng từ ngoài:

```rust file="src/app.rs" check="TinoleafServiceProvider"
middleware.trust_proxies(["127.0.0.1"]);
```

## Chạy panel dưới đường dẫn con (`asset_prefix`) {#duong-dan-con}

Khi ứng dụng chạy dưới một đường dẫn con trên tên miền dùng chung (như `/rust/admin`), đặt đồng thời `.path(..)` và `.asset_prefix(..)` trên `Panel`:

```rust file="src/admin/mod.rs" check="Panel,path,asset_prefix"
Panel::make("admin")
    .path("/rust/admin")
    .asset_prefix("/rust")
```

1. Khung HTML phát đường dẫn tương đối gốc `/rust/vendor/tinoleaf/tinoleaf.{css,js}?id=<mã-băm>`, giữ nguyên cùng origin với CSP `'self'`.
2. Trên nginx, chuyển nguyên `/rust/admin/...` vào cổng ứng dụng và cắt tiền tố `/rust` ở nhánh `/rust/vendor/` -> `/vendor/` để khớp với nơi ứng dụng phục vụ `/vendor/tinoleaf/`.
3. Tách riêng cookie cho từng đường dẫn con bằng `SESSION_PATH=/rust` và tên `SESSION_COOKIE` riêng biệt để các ứng dụng cùng tên miền không ghi đè phiên hay `XSRF-TOKEN` của nhau.

:::cards
- panels/boot-checks | Kiểm tra lúc khởi động | Xem lại bước kiểm cache, CSDL và `asset_prefix` khi khởi động.
- access/security-headers-and-csrf | Header bảo mật và CSRF | Đối chiếu các yêu cầu về CSP và cookie bảo mật.
:::
