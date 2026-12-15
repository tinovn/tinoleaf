---
title: Bắt đầu nhanh
navTitle: Bắt đầu nhanh
description: Dựng hoàn chỉnh resource Sản phẩm bằng Go với tìm kiếm không dấu, bộ lọc, form chia hai khối, policy và bài kiểm thử tích hợp.
order: 12
---

Hướng dẫn này dựng resource `Products` đúng như trong `go/examples/shop`: sinh mã từ `models.Product`, đăng ký vào `Panel`, mở quyền `auth.Ability`, tinh chỉnh bảng danh sách và viết feature test với `tests.New(t)`.

## 1. Sinh resource từ model {#generate}

Chạy `make:tinoleaf-resource` kèm `--generate` để phân tích `models/product.go` và tạo sẵn tệp resource cùng policy:

```sh
go run . make:tinoleaf-resource Product --generate
```

Lệnh tạo `admin/resources/product.go` và `policies/product.go` đã định dạng qua `go/format`, rồi in dòng `.Resource(resources.Products())` để gắn vào `admin/panel.go`. Các trường nội bộ hoặc nhạy cảm (khoá chính, mốc thời gian, mật khẩu, cờ quyền, số dư và trường `json:"-"`) tự động được bỏ qua và ghi rõ ở đầu tệp.

## 2. Đăng ký resource vào panel {#register}

Đăng ký `Products()` (cùng `Categories()` vì `Product.CategoryID` trỏ tới `models.Category`) trong `admin/panel.go`:

{{go-snippet:panel}}

## 3. Mở quyền trong policy {#allow}

Mọi quyền sinh ra mặc định trả `auth.Allow(false)` để trang mới luôn đóng cho tới khi bạn duyệt lại. Sửa `policies/product.go` để cấp quyền cho quản trị viên:

{{go-snippet:product-policy}}

## 4. Tinh chỉnh bảng danh sách {#shape}

Trong `admin/resources/product.go`, đặt nhãn tiếng Việt, chữ đơn cách cho SKU, cột quan hệ generic `Relationship`, hai bộ lọc, sắp xếp mặc định và thao tác sửa/xoá:

{{go-snippet:product-table}}

:::preview table

## 5. Viết kiểm thử tích hợp {#test}

Các endpoint của panel là route HTTP chuẩn dưới `/admin`. Dùng `tests.New(t)` và `client.ActingAs(...)` để kiểm tra tìm kiếm theo SKU, lọc theo danh mục, lỗi `422` khi trùng SKU, sửa một phần bằng `PATCH` và xoá bản ghi:

{{go-snippet:products-test}}

:::cards
- resources | Resource | Xem chi tiết từng trường của `tinoleaf.Resource[M, U]` cùng `CreateWith` và `UpdateWith`.
- tables | Bảng | Cấu hình cột, tìm kiếm `sqlitefold`, chip lọc và phân trang.
- forms | Form | Chia khối hai cột, ô nhập tiền VND và luật kiểm tra `validation.For`.
- testing | Kiểm thử | Kiểm thử khách `401`, người dùng thường `403`, phạm vi dòng `404` và JSON Schema.
:::
