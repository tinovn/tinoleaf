---
title: Bắt đầu
navTitle: Tổng quan
sectionTitle: Bắt đầu
description: Đi từ một ứng dụng Laravel for Rust mới tạo đến khu quản trị hoàn chỉnh có phân quyền, resource, bảng, form và kiểm thử tích hợp.
order: 10
---

Tinoleaf gắn trực tiếp vào một ứng dụng khởi tạo chuẩn của Laravel for Rust `0.3`. Ứng dụng của bạn giữ toàn quyền quản lý kết nối cơ sở dữ liệu, model, migration, middleware phiên đăng nhập và policy; Tinoleaf đăng ký nhóm route của panel, các lệnh sinh mã và bộ hiển thị React nhúng sẵn.

:::demo

## Chuẩn bị trước khi cài {#chuan-bi}

| Công cụ hoặc crate | Phiên bản | Vai trò |
| --- | --- | --- |
| `laravel-rust` | `>= 0.3.0, < 0.4` | Cung cấp ORM model, xác thực theo phiên, bảo vệ CSRF, kiểm tra dữ liệu và giới hạn tốc độ |
| Bộ công cụ Rust | `>= 1.99` | Trình biên dịch edition 2024 kèm `rustfmt` để định dạng mã sinh |
| Driver cơ sở dữ liệu | `database-sqlite`, `database-postgres` hoặc `database-mysql` | Do ứng dụng bật trên `laravel-rust` trong `Cargo.toml` (cả ba đều hỗ trợ tìm tiếng Việt không dấu) |
| Cache store | `database` hoặc `redis` | Dùng cho bộ đếm đăng nhập khi chạy nhiều tiến trình (`discard` bị từ chối lúc khởi động) |

## Lộ trình thiết lập {#lo-trinh-thiet-lap}

1. **Cài đặt crate và dựng khung `/admin`:** thêm `tinoleaf` cùng `tinoleaf-react`, đăng ký `TinoleafServiceProvider::<React>` và chạy `tinoleaf:install` để sinh `src/admin/mod.rs` và `src/policies/admin.rs`.
2. **Sinh resource đầu tiên:** chạy `make:tinoleaf-resource Product --generate` để đọc `src/models/product.rs` và điền sẵn bảng, form, struct input cùng policy.
3. **Mở quyền tường minh:** sửa tệp policy vừa sinh (mặc định cả năm hàm đều trả `false`) để cho phép quản trị viên xem, tạo, sửa và xoá.
4. **Kiểm chứng bằng test tích hợp:** gọi thẳng `/admin/_rows/products` và `/admin/_records/products` bên trong `#[laravel::test]`.

:::cards
- getting-started/installation | Cài đặt | Hướng dẫn từng bước cài crate, đăng ký provider và khởi tạo panel.
- getting-started/quickstart | Bắt đầu nhanh | Sinh, tuỳ chỉnh, mở quyền và viết kiểm thử cho `ProductResource`.
- getting-started/shop-example | Ứng dụng mẫu Shop | Khám phá ứng dụng tiệm bánh hai panel tại `examples/shop`.
:::
