---
title: Bắt đầu nhanh
navTitle: Bắt đầu nhanh
description: Dựng hoàn chỉnh resource Sản phẩm bằng Rust với tìm kiếm không dấu, bộ lọc, form chia hai khối, policy và bài kiểm thử tích hợp.
order: 12
---

Hướng dẫn này đi qua từng bước dựng `ProductResource` đúng như trong `examples/shop`: sinh mã từ model `Product`, đăng ký vào panel, mở quyền trong `ProductPolicy`, tinh chỉnh bảng dữ liệu và viết kiểm thử CRUD.

## 1. Sinh resource từ model {#generate}

Chạy `make:tinoleaf-resource` kèm cờ `--generate` để lệnh phân tích cú pháp `src/models/product.rs` bằng `syn` và điền sẵn bảng, form, struct input cùng policy:

```sh
cargo run -- make:tinoleaf-resource Product --generate
```

Lệnh tạo hai tệp `src/admin/resources/product.rs` và `src/policies/product.rs`, đồng thời in các dòng khai báo module và `.resource::<resources::ProductResource>()` cần gắn thêm. Những trường nội bộ hoặc nhạy cảm (`id`, `created_at`, `updated_at`, mật khẩu, cờ quyền...) tự động được loại ra và ghi rõ lý do ở đầu tệp sinh.

## 2. Đăng ký resource vào panel {#register}

Đưa `ProductResource` (cùng `CategoryResource` vì `Product::category_id` liên kết tới `Category`) vào `src/admin/mod.rs`:

{{snippet:panel}}

## 3. Mở quyền trong policy {#allow}

Mọi hàm quyền do `make:tinoleaf-resource` sinh ra đều trả `false` mặc định để trang mới không bao giờ vô tình mở công khai. Sửa `src/policies/product.rs` để cấp quyền cho quản trị viên:

{{snippet:product-policy}}

## 4. Tinh chỉnh bảng danh sách {#shape}

Đặt nhãn tiếng Việt, chữ đơn cách cho SKU, cột quan hệ danh mục, hai bộ lọc, thứ tự sắp xếp mặc định cùng thao tác sửa và xoá trong `ProductResource::table`:

{{snippet:product-table}}

:::preview table

## 5. Viết kiểm thử tích hợp {#test}

Các endpoint của panel là route chuẩn dưới `/admin`. Trong `#[laravel::test]`, dùng `.acting_as(&admin)` để kiểm tra tìm kiếm theo SKU, lọc theo danh mục, lỗi `422` khi trùng SKU, sửa một phần bằng `PATCH` và xoá bản ghi:

{{snippet:products-test}}

:::cards
- resources | Resource | Xem toàn bộ kiểu liên kết và phương thức của trait `Resource`.
- tables | Bảng | Cấu hình cột, tìm kiếm tiếng Việt không dấu, chip lọc và phân trang.
- forms | Form | Chia khối hai cột, ô nhập tiền VND và luật kiểm tra dữ liệu ở máy chủ.
- testing | Kiểm thử | Kiểm thử khách `401`, người dùng thường `403`, phạm vi dòng `404` và `schema/v1`.
:::
