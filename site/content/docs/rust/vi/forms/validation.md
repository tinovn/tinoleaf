---
title: Kiểm tra dữ liệu
navTitle: Kiểm tra dữ liệu
groupTitle: Hướng dẫn
description: Kiểm tra dữ liệu tạo mới và sửa một phần trên máy chủ Rust với #[laravel::input], Sometimes<T>, unique bỏ qua khoá hiện tại và kiểm tra phạm vi quan hệ.
order: 43
---

Toàn bộ luật kiểm tra dữ liệu đặt trên `Resource::CreateInput` và `Resource::UpdateInput` chứ không chỉ nằm ở giao diện form, đảm bảo mọi client gọi API đều chịu cùng một bộ quy tắc trên máy chủ.

## Struct `CreateInput` và giá trị mặc định CSDL {#create-input}

`make:tinoleaf-resource --generate` tạo sẵn `CreateInput` gắn `#[laravel::input(fills = Model)]` và `#[validate(authenticated)]` (bước kiểm policy luôn chạy trước `request.validate`, nên người không có quyền nhận `403` trước khi trình kiểm dữ liệu chạy):

{{snippet:product-input}}

Những cột có giá trị mặc định ở CSDL (như `stock` hoặc `is_visible`) dùng `Sometimes<T>` ngay trong `CreateInput`: khi form tạo không gửi trường để trống, CSDL tự điền đúng mặc định.

## Cập nhật một phần với `Sometimes<T>` và `ignore = route("key")` {#update-input}

Ở lệnh `PATCH {path}/_records/{resource}/{key}`, renderer chỉ gửi các trường đã đổi. Bọc mọi trường của `UpdateInput` bằng `laravel::validation::Sometimes<T>` giúp giữ nguyên cột không gửi, đồng thời `ignore = route("key")` loại trừ chính bản ghi đang sửa khỏi phép kiểm `unique(..)`:

{{snippet:product-update-input}}

## Kiểm tra phạm vi quan hệ và hiển thị lỗi `422` {#kiem-tra-quan-he}

- **Đối chiếu phạm vi `belongs_to`:** bên cạnh `#[validate(exists(Category::id))]` trên bảng gốc, Tinoleaf kiểm tra thêm khoá ngoại được chọn phải nằm trong tập bản ghi mà người dùng liệt kê được ở resource đích (`can_view_any(user)` + `query(user)`). Gửi một ID ngoài phạm vi sẽ trả lỗi `422` ngay trên trường đó (`"Lựa chọn này không có trong danh sách."` khi panel để `Locale::Vi`).
- **Hiển thị lỗi theo từng trường:** khi không hợp lệ, máy chủ trả `422 ValidationError` (`{ "message": "...", "errors": { "sku": ["..."] } }`). Renderer gắn thông báo trực tiếp dưới từng ô nhập tương ứng và ẩn câu `message` tổng bằng tiếng Anh của framework.

:::cards
- resources/create-and-edit-pages | Trang tạo và sửa | Đưa dữ liệu đã kiểm tra vào `Resource::create` và `Resource::update`.
- resources/scoping | Giới hạn phạm vi dòng | Cách transaction tự quay lui nếu bản ghi sau khi lưu rơi khỏi `query(user)`.
:::
