---
title: ImageColumn
navTitle: ImageColumn
groupTitle: Cột bảng
description: Cột ảnh thu nhỏ cùng nguồn trong Rust đọc URL từ Row.media, hỗ trợ bo góc vuông hoặc tròn (.circular()) và hiển thị biểu tượng dự phòng khi chưa có ảnh.
order: 50.7
---

`ImageColumn` hiển thị ảnh thu nhỏ vuông (`36 × 36 px`) hoặc tròn (khi bật `.circular()`) trong bảng danh sách. URL ảnh được máy chủ phát sẵn qua `Row.media[column]` trỏ tới endpoint cùng nguồn `{path}/_files/{resource}/{key}/{field}` để giữ nguyên chính sách `img-src 'self' data:` và chỉ trả ảnh cho bản ghi người dùng được phép xem. Khi dòng chưa có ảnh, ô hiển thị biểu tượng dự phòng màu nhạt.

:::showcase column-image

## Cách dùng {#cach-dung}

```rust check="ImageColumn,Breakpoint,make,label,circular,hide_below"
ImageColumn::make(Product::image_path)
    .label("Ảnh")

ImageColumn::make(Customer::avatar_path)
    .label("Ảnh đại diện")
    .circular()
    .hide_below(Breakpoint::Md)
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo cột ảnh từ cột chuỗi lưu khoá tệp trên model (`String` hoặc `Option<String>`).

```rust check="ImageColumn,make"
ImageColumn::make(Product::image_path)
```

### `label` {#label}

Đặt tiêu đề cột hiển thị trên đầu bảng.

```rust check="ImageColumn,make,label"
ImageColumn::make(Product::image_path).label("Ảnh")
```

### `circular` {#circular}

Bo tròn khung ảnh (`rounded: "full"` trong schema v1.5), phù hợp cho ảnh đại diện khách hàng hoặc nhân viên. Mặc định là khung vuông bo góc (`rounded: "md"`).

```rust check="ImageColumn,make,circular"
ImageColumn::make(Customer::avatar_path).circular()
```

### `hide_below` {#hide-below}

Ẩn cột dưới `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`) hoặc `Breakpoint::Xl` (`1280 px`).

```rust check="ImageColumn,Breakpoint,make,hide_below"
ImageColumn::make(Product::image_path).hide_below(Breakpoint::Md)
```

:::cards
- forms/file-upload | FileUpload | Trường tải tệp và ảnh lưu trên disk riêng tư ngoài webroot.
- infolists/image-entry | ImageEntry | Mục xem ảnh chỉ đọc có hộp thoại phóng to trên trang chi tiết.
:::
