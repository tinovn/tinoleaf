---
title: Bắt đầu
navTitle: Tổng quan
sectionTitle: Bắt đầu
description: Đi từ một ứng dụng Laravel Go mới tạo đến khu quản trị hoàn chỉnh có phân quyền, resource, bảng, form và kiểm thử tích hợp.
order: 10
---

Tinoleaf cài đặt dưới dạng một `laravel.Package` chuẩn bên trong ứng dụng Laravel Go `v0.3.0`. Ứng dụng của bạn giữ toàn quyền quản lý driver cơ sở dữ liệu, model, migration, middleware phiên đăng nhập và các hàm `auth.Ability`; gói `github.com/tinovn/tinoleaf/go` phục vụ route của panel, lệnh sinh mã và bộ hiển thị React nhúng sẵn.

:::demo

## Chuẩn bị trước khi cài {#chuan-bi}

| Công cụ hoặc module | Phiên bản | Vai trò |
| --- | --- | --- |
| `go.laravel.com` | `v0.3.0` | ORM model, xác thực phiên, bảo vệ CSRF, kiểm tra dữ liệu và giới hạn tốc độ GCRA |
| Bộ công cụ Go | `1.27+` | Cần cho phương thức generic của Go 1.27 như `Relationship` và định dạng mã qua `go/format` |
| Driver SQLite | `go.laravel.com/db/sqlite` | Kết hợp với `_ "github.com/tinovn/tinoleaf/go/sqlitefold"` để tìm tiếng Việt không dấu nhanh |
| Cache store | `database` hoặc `redis` | Lưu bộ đếm đăng nhập khi chạy nhiều tiến trình (`discard` bị chặn lúc khởi động) |

## Lộ trình thiết lập {#lo-trinh-thiet-lap}

1. **Cài module và dựng khung `/admin`:** chạy `go get github.com/tinovn/tinoleaf/go@go/v0.1.0`, đăng ký `tinoleaf.New(...)` trong `bootstrap/app.go` rồi chạy `go run . tinoleaf:install`.
2. **Sinh resource đầu tiên:** chạy `go run . make:tinoleaf-resource Product --generate` để đọc `models/product.go` và tạo `admin/resources/product.go` cùng `policies/product.go`.
3. **Mở quyền tường minh:** sửa các hàm `auth.Ability[models.User]` vừa sinh (mặc định trả `auth.Allow(false)`).
4. **Kiểm chứng bằng feature test:** gọi `/admin/_rows/products` và `/admin/_records/products` qua `tests.New(t)` và `ActingAs`.

:::cards
- getting-started/installation | Cài đặt | Thêm module Go, đăng ký package và khởi tạo panel `/admin`.
- getting-started/quickstart | Bắt đầu nhanh | Sinh, tuỳ chỉnh, mở quyền và viết kiểm thử cho resource `Products`.
- getting-started/shop-example | Ứng dụng mẫu Shop | Khám phá ứng dụng tiệm bánh hoàn chỉnh 4 resource tại `go/examples/shop`.
:::
