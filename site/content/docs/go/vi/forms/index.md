---
title: Form
navTitle: Tổng quan
sectionTitle: Form
description: Khai báo biểu mẫu tạo mới và chỉnh sửa chia theo khối bằng Go có kiểm kiểu, kết hợp kiểm tra dữ liệu chặt chẽ qua CreateWith và UpdateWith.
order: 40
---

Trong Tinoleaf bản Go, `Resource.Form` mô tả cách trang tạo mới và trang chỉnh sửa sắp xếp các trường nhập liệu, gợi ý, giá trị mặc định và ô chọn quan hệ, còn `tinoleaf.CreateWith` cùng `tinoleaf.UpdateWith` thực thi toàn bộ luật `Rules` trên máy chủ.

{{go-snippet:product-form}}

:::preview form

## Thư viện component Form {#thu-vien-component}

:::gallery forms

## Cách form khai báo vận hành {#cach-form-van-hanh}

- **Dùng chung cho tạo và sửa:** một hàm `Form: func(p *models.Product) *tinoleaf.Form` phục vụ cả `{path}/{slug}/create` lẫn `{path}/{slug}/{key}/edit`.
- **Con trỏ trường có kiểm kiểu lúc biên dịch:** mọi builder trường nhận con trỏ trường trên bản ghi mẫu (`tinoleaf.NewTextInput(&p.Name)`, `tinoleaf.NewMoneyInput(&p.Price)`), bắt lỗi sai kiểu ngay khi `go build` và đọc tên cột qua `db.Fields`.
- **Gửi dữ liệu tối giản:** form tạo bỏ qua ô để trống; form sửa (`PATCH`) chỉ gửi trường đã đổi, khớp với `validation.Sometimes[T]` và `db.Values` trong `UpdateWith`.
- **Trả lỗi đúng từng trường:** lỗi kiểm tra `422` gắn thẳng vào trường tương ứng theo ngôn ngữ của panel.
- **Cảnh báo rời trang và thanh lưu nổi bật sẵn:** mọi biểu mẫu tự động hỏi xác nhận khi người dùng bấm liên kết SPA, nút Lùi/Tiến, đóng tab hoặc đang tải tệp lên dở, đồng thời tự hiện `SaveBar` nổi khi thanh lưu dưới chân cuộn khuất khỏi khung nhìn trên trang tạo/sửa dài. Có thể tắt từng phần trên từng biểu mẫu:

```go check="NewForm,UnsavedWarning,FloatingSaveBar"
form := tinoleaf.NewForm().
	UnsavedWarning(false).
	FloatingSaveBar(false)
```

:::cards
- forms/sections-and-layout | Khối và bố cục form | Cấu hình lưới 1 hoặc 2 cột, khối `NewSection`, cột bên `.Aside()` và trường trải rộng.
- forms/fields | Các loại trường | Tra cứu đủ tám builder trường nhập liệu Go, tuỳ chọn chung và ô chọn quan hệ.
- forms/validation | Kiểm tra dữ liệu | Viết quy tắc `validation.For`, cập nhật một phần `PATCH` và kiểm tra trùng khoá.
- forms/optimistic-locking | Khoá lạc quan | Ngăn ghi đè nhầm khi sửa trùng bản ghi với `Resource.ConflictCheck` và hộp thoại đối chiếu `409`.
:::
