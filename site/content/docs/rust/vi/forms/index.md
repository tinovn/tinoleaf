---
title: Form
navTitle: Tổng quan
sectionTitle: Form
description: Khai báo biểu mẫu tạo mới và chỉnh sửa chia theo khối bằng Rust có kiểm kiểu, kết hợp kiểm tra dữ liệu chặt chẽ trên CreateInput và UpdateInput.
order: 40
---

Trong Tinoleaf, `Resource::form` mô tả cách trang tạo mới và trang chỉnh sửa sắp xếp các trường nhập liệu, gợi ý, giá trị mặc định và ô chọn quan hệ, còn `CreateInput` cùng `UpdateInput` thực thi toàn bộ luật kiểm tra dữ liệu trên máy chủ.

{{snippet:product-form}}

:::preview form

## Thư viện component Form {#thu-vien-component}

:::gallery forms

## Cách form khai báo vận hành {#cach-form-van-hanh}

- **Dùng chung cho tạo và sửa:** một `Form<Self::Model>` duy nhất phục vụ cả `{path}/{slug}/create` lẫn `{path}/{slug}/{key}/edit`.
- **Gắn chặt cột model lúc biên dịch:** mọi builder trường nhận `Column<M, T>` (`TextInput::make(Product::name)`, `MoneyInput::make(Product::price)`), bắt lỗi gõ sai tên trường hoặc lệch kiểu ngay ở bước `cargo build`.
- **Gửi dữ liệu tối giản:** form tạo bỏ qua các ô để trống để CSDL tự điền mặc định; form sửa (`PATCH`) chỉ gửi các trường người dùng vừa thay đổi, khớp với `Sometimes<T>` trên `UpdateInput`.
- **Trả lỗi đúng từng trường:** lỗi kiểm tra `422` gắn thẳng vào trường tương ứng theo ngôn ngữ của panel.
- **Cảnh báo rời trang và thanh lưu nổi bật sẵn:** mọi biểu mẫu tự động hỏi xác nhận khi người dùng chuyển liên kết SPA, bấm Lùi/Tiến, đóng tab hoặc đang tải tệp lên dở, đồng thời tự hiện `SaveBar` nổi khi thanh lưu dưới chân cuộn khuất khỏi khung nhìn trên trang tạo/sửa dài. Có thể tắt từng phần trên từng biểu mẫu:

```rust check="Form,new,unsaved_warning,floating_save_bar"
let form = Form::new()
    .unsaved_warning(false)
    .floating_save_bar(false);
```

:::cards
- forms/sections-and-layout | Khối và bố cục form | Cấu hình lưới 1 hoặc 2 cột, khối `Section`, cột bên `.aside()` và trường trải rộng.
- forms/fields | Các loại trường | Tra cứu đủ mười lăm builder trường nhập liệu, `visible_when`/`disabled_when` và ô chọn quan hệ.
- forms/repeater | Repeater | Dựng danh sách lặp 2 tầng với khoá phần tử và bảo vệ phần tử đã khoá.
- forms/validation | Kiểm tra dữ liệu | Viết quy tắc `#[laravel::input]`, cập nhật một phần `PATCH` và kiểm tra trùng khoá.
- forms/optimistic-locking | Khoá lạc quan | Ngăn ghi đè nhầm khi sửa trùng bản ghi với `Resource::CONFLICT_CHECK` và hộp thoại đối chiếu `409`.
:::
