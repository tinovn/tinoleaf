---
title: ImageEntry
navTitle: ImageEntry
groupTitle: Mục xem chi tiết
description: Mục xem ảnh chỉ đọc trong Rust trên trang Infolist, tải ảnh cùng nguồn qua _files, hỗ trợ lưới nhiều ảnh và bấm mở hộp thoại xem ảnh kích thước lớn.
order: 55.7
---

`ImageEntry` hiển thị ảnh bo góc chỉ đọc (hoặc lưới nhiều ảnh khi bật `.multiple()`) trên trang Xem chi tiết (`Infolist`). Giá trị dữ liệu từ `_infolist` là khoá lưu trữ; bộ hiển thị dựng URL cùng nguồn `{path}/_files/{resource}/{key}/{field}` (thêm `?index=i` khi có nhiều ảnh) để giữ nguyên CSP `img-src 'self' data:`. Bấm vào ảnh sẽ mở hộp thoại `Dialog` xem ảnh lớn; khi không có ảnh, mục hiển thị dấu `—` giống các entry khác.

:::showcase entry-image

## Cách dùng {#cach-dung}

```rust check="InfolistSection,ImageEntry,make,entry,label,multiple,column_span_full"
InfolistSection::make("Hình ảnh")
    .entry(ImageEntry::make(Product::image_path).label("Ảnh"))
    .entry(
        ImageEntry::make(Product::gallery)
            .label("Thư viện ảnh")
            .multiple()
            .column_span_full(),
    )
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo mục xem ảnh gắn với cột lưu khoá tệp (`Option<String>` cho một ảnh hoặc `Json<Vec<String>>` khi bật `.multiple()`).

```rust check="ImageEntry,make"
ImageEntry::make(Product::image_path)
```

### `label` {#label}

Đặt nhãn hiển thị của mục ảnh trên trang Xem chi tiết.

```rust check="ImageEntry,make,label"
ImageEntry::make(Product::image_path).label("Ảnh")
```

### `multiple` {#multiple}

Hiển thị lưới nhiều ảnh bo góc, đánh số thứ tự `?index=0`, `?index=1`, … và cho phép chuyển ảnh trước/sau ngay trong hộp thoại xem lớn.

```rust check="ImageEntry,make,multiple"
ImageEntry::make(Product::gallery).multiple()
```

### `column_span_full` {#column-span-full}

Cho mục xem ảnh chiếm trọn một hàng trong section nhiều cột.

```rust check="ImageEntry,make,column_span_full"
ImageEntry::make(Product::gallery).column_span_full()
```

:::cards
- forms/file-upload | FileUpload | Trường tải tệp và ảnh trong biểu mẫu tạo và sửa.
- tables/image-column | ImageColumn | Cột ảnh thu nhỏ trên bảng danh sách.
:::
