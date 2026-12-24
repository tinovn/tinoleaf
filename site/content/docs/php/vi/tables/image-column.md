---
title: ImageColumn
navTitle: ImageColumn
groupTitle: Cột bảng
description: Cột ảnh thu nhỏ cùng nguồn trong PHP bằng ImageColumn đọc URL từ Row.media, hỗ trợ khung vuông bo góc hoặc tròn (circular()) và biểu tượng dự phòng khi trống.
order: 50.7
---

`ImageColumn::make($column)` hiển thị ảnh thu nhỏ vuông (`36 × 36 px`) hoặc tròn (khi bật `->circular()`) trong bảng danh sách. URL ảnh được máy chủ phát sẵn qua `Row.media[column]` trỏ tới endpoint cùng nguồn `{path}/_files/{resource}/{key}/{field}` để giữ nguyên chính sách `img-src 'self' data:` và chỉ trả ảnh cho bản ghi người dùng được phép xem. Khi dòng chưa có ảnh, ô hiển thị biểu tượng dự phòng màu nhạt.

:::showcase column-image

## Cách dùng {#cach-dung}

```php check="ImageColumn,label,circular,hideBelow,Breakpoint"
ImageColumn::make('image_path')
    ->label('Ảnh');

ImageColumn::make('avatar_path')
    ->label('Ảnh đại diện')
    ->circular()
    ->hideBelow(Breakpoint::Md);
```

## Các tuỳ chọn {#tuy-chon}

### `ImageColumn::make` {#make}

Khởi tạo cột ảnh gắn với tên cột chuỗi lưu khoá tệp trên model.

```php check="ImageColumn"
ImageColumn::make('image_path');
```

### `label` {#label}

Đặt tiêu đề cột hiển thị trên đầu bảng.

```php check="ImageColumn,label"
ImageColumn::make('image_path')->label('Ảnh');
```

### `circular` {#circular}

Bo tròn khung ảnh (`rounded: "full"` trong schema v1.5), phù hợp cho ảnh đại diện khách hàng hoặc nhân viên. Mặc định là khung vuông bo góc (`rounded: "md"`).

```php check="ImageColumn,circular"
ImageColumn::make('avatar_path')->circular();
```

### `hideBelow` {#hide-below}

Ẩn cột dưới `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`) hoặc `Breakpoint::Xl` (`1280 px`).

```php check="ImageColumn,hideBelow,Breakpoint"
ImageColumn::make('image_path')->hideBelow(Breakpoint::Md);
```

:::cards
- forms/file-upload | FileUpload | Trường tải tệp và ảnh lưu trên disk riêng tư ngoài webroot.
- infolists/image-entry | ImageEntry | Mục xem ảnh chỉ đọc có hộp thoại phóng to trên trang chi tiết.
:::
