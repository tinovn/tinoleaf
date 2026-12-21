---
title: ImageEntry
navTitle: ImageEntry
groupTitle: Mục xem chi tiết
description: Mục xem ảnh chỉ đọc trong PHP bằng ImageEntry trên trang Infolist, tải ảnh cùng nguồn qua _files, hỗ trợ lưới nhiều ảnh và bấm mở hộp thoại xem ảnh kích thước lớn.
order: 55.7
---

`ImageEntry::make($column)` hiển thị ảnh bo góc chỉ đọc (hoặc lưới nhiều ảnh khi bật `->multiple()`) trên trang Xem chi tiết (`Infolist`). Giá trị dữ liệu từ `_infolist` là khoá lưu trữ; bộ hiển thị dựng URL cùng nguồn `{path}/_files/{resource}/{key}/{field}` (thêm `?index=i` khi có nhiều ảnh) để giữ nguyên CSP `img-src 'self' data:`. Bấm vào ảnh sẽ mở hộp thoại `Dialog` xem ảnh lớn; khi không có ảnh, mục hiển thị dấu `—` giống các entry khác.

:::showcase entry-image

## Cách dùng {#cach-dung}

```php check="InfolistSection,ImageEntry,entry,label,multiple,columnSpanFull"
InfolistSection::make('Hình ảnh')
    ->entry(ImageEntry::make('image_path')->label('Ảnh'))
    ->entry(
        ImageEntry::make('gallery')
            ->label('Thư viện ảnh')
            ->multiple()
            ->columnSpanFull()
    );
```

## Các tuỳ chọn {#tuy-chon}

### `ImageEntry::make` {#make}

Khởi tạo mục xem ảnh gắn với tên cột lưu khoá tệp (cột chuỗi cho một ảnh hoặc cột mảng JSON khi bật `->multiple()`).

```php check="ImageEntry"
ImageEntry::make('image_path');
```

### `label` {#label}

Đặt nhãn hiển thị của mục ảnh trên trang Xem chi tiết.

```php check="ImageEntry,label"
ImageEntry::make('image_path')->label('Ảnh');
```

### `multiple` {#multiple}

Hiển thị lưới nhiều ảnh bo góc, đánh số thứ tự `?index=0`, `?index=1`, … và cho phép chuyển ảnh trước/sau ngay trong hộp thoại xem lớn.

```php check="ImageEntry,multiple"
ImageEntry::make('gallery')->multiple();
```

### `columnSpanFull` {#column-span-full}

Cho mục xem ảnh chiếm trọn một hàng trong section nhiều cột.

```php check="ImageEntry,columnSpanFull"
ImageEntry::make('gallery')->columnSpanFull();
```

:::cards
- forms/file-upload | FileUpload | Trường tải tệp và ảnh trong biểu mẫu tạo và sửa.
- tables/image-column | ImageColumn | Cột ảnh thu nhỏ trên bảng danh sách.
:::
