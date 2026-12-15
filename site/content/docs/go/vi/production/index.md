---
title: Triển khai production
navTitle: Tổng quan
sectionTitle: Triển khai production
description: Triển khai binary Go tĩnh CGO_ENABLED=0 đã nhúng sẵn giao diện Tinoleaf, cấu hình cache dùng chung, reverse proxy tin cậy và đường dẫn con AssetPrefix.
order: 110
---

Nhờ `github.com/tinovn/tinoleaf/go` nhúng trọn gói giao diện dựng sẵn (`go/dist`) qua `//go:embed dist` và driver `modernc.org/sqlite` viết thuần Go, bạn biên dịch toàn bộ ứng dụng kèm khu quản trị thành một tệp thực thi tĩnh duy nhất với `CGO_ENABLED=0` (`./app serve`), không cần Node.js trên máy chủ.

## Các biến môi trường cốt lõi trên production {#bien-moi-truong}

| Biến | Giá trị khuyến nghị | Ý nghĩa bảo mật và vận hành |
| --- | --- | --- |
| `APP_ENV` / `APP_DEBUG` | `production` / `false` | Bật `TrustHosts` theo `APP_URL` và tắt thông tin lỗi debug |
| `APP_URL` | `https://admin.example.com` | Xác định host tin cậy và sinh đường dẫn HTTPS chuẩn |
| `CACHE_STORE` | `database` hoặc `redis` | Dùng chung bộ đếm `rate.Attempt` của `_login` giữa các tiến trình (`discard` dừng khởi động; `memory` chỉ đếm riêng từng tiến trình) |
| `SESSION_DRIVER` | `database` hoặc `redis` | Lưu bền phiên quản trị đã xoay ID qua các lần khởi động lại |
| `SESSION_SECURE_COOKIE` | `true` | Gắn cờ `Secure` lên cả cookie phiên và cookie `XSRF-TOKEN` mã hoá |
| `DATABASE_URL` (SQLite) | `sqlite:/var/lib/app/data.sqlite` | Cú pháp DSN SQLite bản Go (`sqlite:` nối trực tiếp đường dẫn tệp) |

## Cấu hình reverse proxy tin cậy {#proxy-tin-cay}

Khi đặt sau nginx hoặc Caddy trên `127.0.0.1`, khai báo `m.Proxies` trong `bootstrap/app.go` để bộ đếm đăng nhập đọc đúng IP khách từ `X-Forwarded-For` cùng giao thức `X-Forwarded-Proto` và gỡ bỏ mọi header giả từ kết nối không tin cậy:

```go file="bootstrap/app.go" check="New"
m.Proxies = []string{"127.0.0.1"}
```

## Chạy panel dưới đường dẫn con (`AssetPrefix`) {#duong-dan-con}

Khi ứng dụng chạy dưới đường dẫn con trên tên miền dùng chung (như `/go/admin`), đặt đồng thời `.Path(..)` và `.AssetPrefix(..)` trên `NewPanel`:

```go file="admin/panel.go" check="NewPanel,Path,AssetPrefix"
tinoleaf.NewPanel[models.User]("admin").
	Path("/go/admin").
	AssetPrefix("/go")
```

1. Khung HTML phát đường dẫn tương đối gốc `/go/vendor/tinoleaf/tinoleaf.{css,js}?id=<mã-băm>`, giữ cùng origin với CSP `'self'`.
2. Trên nginx, chuyển nguyên `/go/admin/...` vào tiến trình `./app serve` và cắt tiền tố `/go` ở nhánh `/go/vendor/` -> `/vendor/`.
3. Tách riêng cookie cho từng đường dẫn con bằng `SESSION_PATH=/go` và tên `SESSION_COOKIE` riêng để các ứng dụng cùng tên miền không ghi đè phiên hay `XSRF-TOKEN` của nhau.

:::cards
- panels/boot-checks | Kiểm tra lúc khởi động | Xem lại bước kiểm cache, CSDL và `AssetPrefix` khi khởi động.
- access/security-headers-and-csrf | Header bảo mật và CSRF | Đối chiếu các yêu cầu về CSP và cookie bảo mật.
:::
