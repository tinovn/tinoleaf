---
title: Form
navTitle: Tổng quan
sectionTitle: Form
description: Khai báo biểu mẫu tạo mới và chỉnh sửa chia theo khối bằng PHP fluent, kết hợp kiểm tra dữ liệu chặt chẽ qua Laravel Validator trên Resource::rules().
order: 40
---

Trong Tinoleaf bản PHP, `Resource::form(Form $form)` mô tả cách trang tạo mới và trang chỉnh sửa sắp xếp các trường nhập liệu, gợi ý, giá trị mặc định và ô chọn quan hệ, còn `Resource::rules()`, `mutateFormDataBeforeCreate()`, `mutateFormDataBeforeSave()`, `createRecord()` và `updateRecord()` thực thi toàn bộ luật kiểm dữ liệu và ghi Eloquent trên máy chủ.

{{php-snippet:product-form}}

:::preview form

## Thư viện component Form {#thu-vien-component}

:::gallery forms

## Cách form khai báo vận hành {#cach-form-van-hanh}

- **Dùng chung cho tạo và sửa:** một phương thức `Resource::form(Form $form): Form` phục vụ cả `{path}/{slug}/create` lẫn `{path}/{slug}/{key}/edit`.
- **Kiểm tra cấu trúc lúc khởi động và đối chiếu bảng thật:** mọi trường nhận tên cột dạng chuỗi (`TextInput::make('name')`, `MoneyInput::make('price')`), được `Panel::check()` kiểm tra điều kiện, quan hệ, lưới cột ngay lúc khởi động và `php artisan tinoleaf:check` đối chiếu với bảng cơ sở dữ liệu thật.
- **Gửi dữ liệu tối giản:** form tạo bỏ qua ô để trống; form sửa (`PATCH`) chỉ gửi trường đã đổi, tự động chèn `'sometimes'` cho từng trường cấp 1 qua `Resource::updateRules($record)`.
- **Trả lỗi đúng từng trường:** lỗi kiểm tra `422` gắn thẳng vào trường tương ứng theo ngôn ngữ của panel.
- **Cảnh báo rời trang và thanh lưu nổi bật sẵn:** mọi biểu mẫu tự động hỏi xác nhận khi người dùng bấm liên kết SPA, nút Lùi/Tiến, đóng tab hoặc đang tải tệp lên dở, đồng thời tự hiện `SaveBar` nổi khi thanh lưu dưới chân cuộn khuất khỏi khung nhìn trên trang tạo/sửa dài. Có thể tắt từng phần trên từng biểu mẫu:

```php check="Form,unsavedWarning,floatingSaveBar"
$form = Form::make()
    ->unsavedWarning(false)
    ->floatingSaveBar(false);
```

:::cards
- forms/sections-and-layout | Khối và bố cục form | Cấu hình lưới 1 đến 4 cột, khối `Section`, `Tab`, `Fieldset`, cột bên `->aside()` và trường trải rộng.
- forms/fields | Các loại trường | Tra cứu đủ mười lăm lớp trường nhập liệu PHP, tuỳ chọn chung, `Condition` và ô chọn quan hệ.
- forms/validation | Kiểm tra dữ liệu | Viết quy tắc `Resource::rules()`, cập nhật một phần `PATCH` và kiểm tra trùng khoá.
- forms/optimistic-locking | Khoá lạc quan | Ngăn ghi đè nhầm khi sửa trùng bản ghi với `Resource::$conflictCheck` và hộp thoại đối chiếu `409`.
:::
