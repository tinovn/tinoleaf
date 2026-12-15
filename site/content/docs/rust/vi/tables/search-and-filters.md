---
title: Tìm kiếm và bộ lọc
navTitle: Tìm kiếm và bộ lọc
groupTitle: Hướng dẫn
description: Cấu hình tìm kiếm tiếng Việt không dấu trên SQLite, bộ lọc SelectFilter dạng chip hoặc quan hệ, TernaryFilter và sắp xếp theo danh sách trắng trong Rust.
order: 52
---

Tinoleaf kiểm tra chặt mọi tham số `q`, `filter[name]`, `sort`, `dir` và `per_page` theo danh sách trắng của bảng, luôn bind tham số SQL và trả `422` nếu tên cột chưa được mở hoặc giá trị sai định dạng.

## Tìm kiếm tiếng Việt không dấu {#tim-kiem}

Gắn `.searchable()` lên các `TextColumn` trực tiếp của model để bật ô tìm kiếm trên thanh công cụ (`GET _rows/{slug}?q=...`):

- **Gộp dấu tiếng Việt trên SQLite:** Tinoleaf chuẩn hoá từ khoá trong Rust (bảng 134 chữ cái tiếng Việt có dấu cùng `đ`/`Đ` và gỡ dấu tổ hợp Unicode `U+0300..U+036F` cho dữ liệu NFD), đồng thời gộp dấu cột SQL bằng chuỗi `replace()` lồng quanh `lower()`. Gõ `banh mi` hoặc `bk-0142` đều khớp `Bánh mì bơ tỏi` và `BK-0142`.
- **An toàn và giới hạn độ dài:** các ký tự đại diện của `LIKE` (`%`, `_`, `\`) được thoát tự động để khớp đúng ký tự thật; từ khoá `q` giới hạn tối đa 100 ký tự Unicode (dài hơn trả `422`).
- **Driver khác và cột quan hệ:** ở bản `0.1.0`, kết nối ngoài SQLite dùng `contains` không phân biệt hoa thường (giữ nguyên dấu) và ghi cảnh báo lúc khởi động. Cột quan hệ (`.relationship(..)`) chưa hỗ trợ `searchable` hoặc `sortable` ở `0.1.0` (`Panel::check` sẽ báo lỗi ngay khi khởi động).

## Bộ lọc `SelectFilter` và `.chips()` {#select-filter}

`SelectFilter::make(Column)` giữ lại những dòng có giá trị cột khớp lựa chọn:

- **Lựa chọn cố định dạng chip:** `.options([("vip", "Thân thiết"), ...]).chips()` vẽ dải nút chip chọn nhanh ngay trên đầu bảng thay cho menu thả xuống:

{{snippet:customer-table}}

- **Lọc theo quan hệ:** `SelectFilter::make(Product::category_id).label("Danh mục").relationship(Category::name)` tải tối đa 50 lựa chọn qua `_options/{resource}/{field}`, tuân thủ `CategoryResource::query(user)` và `can_view_any`. Gọi thêm `.searchable()` để mở ô tìm ngay trong danh sách thả xuống.

## Bộ lọc ba trạng thái `TernaryFilter` {#ternary-filter}

`TernaryFilter::make(Product::is_visible)` tạo bộ lọc tất cả / đúng / sai cho mọi cột `BoolValue`, cho phép đặt nhãn riêng rõ nghĩa:

```rust check="TernaryFilter,label,true_label,false_label"
TernaryFilter::make(Product::is_visible)
    .label("Trên cửa hàng")
    .true_label("Đang hiện")
    .false_label("Đang ẩn")
```

:::cards
- tables/columns | Các loại cột | Xem lại sáu loại cột và hai cờ `.searchable()` / `.sortable()`.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Đối chiếu chi tiết quy tắc kiểm tham số của `_rows` và `_options`.
:::
