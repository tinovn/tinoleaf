---
title: Kiểm tra dữ liệu
navTitle: Kiểm tra dữ liệu
groupTitle: Hướng dẫn
description: Kiểm tra dữ liệu tạo mới và sửa một phần trên máy chủ Go với validation.For, validation.Sometimes, model.Unique.Ignore và kiểm tra phạm vi quan hệ.
order: 43
---

Luật kiểm tra dữ liệu đặt trên các struct input truyền vào `tinoleaf.CreateWith` và `tinoleaf.UpdateWith`, đảm bảo máy chủ luôn kiểm chứng độc lập với giao diện trình duyệt.

## Struct tạo mới và giá trị mặc định tuỳ chọn {#create-input}

`CreateWith` giải mã và kiểm tra thân request qua phương thức `Rules() validation.Rules` của struct (chỉ chạy sau khi `CanCreate` đã cho phép):

{{go-snippet:product-input}}

Dùng `validation.Sometimes[T]` cho các trường như `Stock` và `IsVisible` để `in.IsVisible.Get()` phân biệt rõ trường không gửi lên (áp giá trị mặc định) với trường người dùng chủ động gửi `false` hoặc `0`.

## Cập nhật một phần với `validation.Sometimes[T]` {#update-input}

Ở lệnh `PATCH {path}/_records/{resource}/{key}`, renderer chỉ gửi những trường đã đổi. Bọc toàn bộ trường của struct sửa bằng `validation.Sometimes[T]`, truyền vào `model.Update(ctx, record, db.Values{...})` và nhận `*web.Request` trong `Rules(r *web.Request)` để bỏ qua chính bản ghi đang sửa khi kiểm tra `model.Unique`:

{{go-snippet:product-update-input}}

## Kiểm tra phạm vi quan hệ và hiển thị lỗi `422` {#kiem-tra-quan-he}

- **Đối chiếu phạm vi `belongs_to`:** ngoài `model.Exists[models.Category]()`, Tinoleaf kiểm tra khoá ngoại gửi lên cho trường `.Relationship(..)` phải thuộc bản ghi mà người dùng liệt kê được ở resource đích (`CanViewAny` + `Query(ctx, user)`). Gửi ID ngoài phạm vi sẽ trả lỗi `422` trên trường đó (`"Lựa chọn này không có trong danh sách."` khi để `tinoleaf.Vi`).
- **Hiển thị lỗi theo từng trường:** khi không hợp lệ, máy chủ trả `422 ValidationError`. Renderer gắn thông báo dưới từng ô nhập tương ứng và ẩn câu `message` tổng bằng tiếng Anh của framework.

:::cards
- resources/create-and-edit-pages | Trang tạo và sửa | Đưa dữ liệu từ struct input vào `CreateWith` và `UpdateWith`.
- resources/scoping | Giới hạn phạm vi dòng | Cách transaction tự quay lui nếu bản ghi sau khi lưu rơi khỏi `Query(ctx, user)`.
:::
