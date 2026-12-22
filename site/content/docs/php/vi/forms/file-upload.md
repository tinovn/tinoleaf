---
title: FileUpload
navTitle: FileUpload
groupTitle: Trường nhập
description: Lớp tạo trường tải tệp và ảnh FileUpload trong PHP lưu trên disk Laravel Storage riêng tư ngoài webroot, kiểm tra magic bytes, chặn cứng SVG/HTML và giữ chặt CSP img-src 'self'.
order: 40.85
---

`FileUpload::make($name)` cho phép kéo-thả hoặc chọn một hay nhiều tệp/ảnh trong biểu mẫu tạo và sửa. Cột lưu trữ trên model là chuỗi khoá tệp (một tệp) hoặc cột JSON mảng chuỗi (nhiều tệp khi bật `->multiple()`). Tệp được tải lên trước vào vùng tạm qua `POST {path}/_uploads/{resource}/{field}` (kèm `?record={key}` trên trang sửa) và chỉ được chốt lưu khi người dùng bấm Lưu biểu mẫu.

:::showcase field-file-upload

## Cách dùng {#cach-dung}

```php check="FileUpload,label,image,disk,directory,maxKb,multiple,maxFiles,acceptedTypes"
$cover = FileUpload::make('image_path')
    ->label('Ảnh sản phẩm')
    ->image()
    ->disk('local')
    ->directory('products')
    ->maxKb(2048);

$attachments = FileUpload::make('attachments')
    ->label('Chứng từ')
    ->multiple()
    ->maxFiles(5)
    ->maxKb(5120)
    ->acceptedTypes('application/pdf', 'image/jpeg', 'image/png');
```

## Các tuỳ chọn {#tuy-chon}

### `FileUpload::make` {#make}

Khởi tạo trường tải tệp gắn với tên cột chuỗi khoá tệp hoặc cột mảng JSON khi bật `->multiple()`.

```php check="FileUpload"
FileUpload::make('image_path');
```

### `image` {#image}

Bật chế độ tải ảnh: hiển thị nút **Chọn ảnh**, vẽ ảnh xem trước thu nhỏ vuông trong biểu mẫu và mặc định chỉ chấp nhận bốn định dạng ảnh raster an toàn (`image/jpeg`, `image/png`, `image/webp`, `image/gif`, kích thước tối đa `8192 × 8192`) với giới hạn mặc định `5120 KB` (`5 MB`).

```php check="FileUpload,label,image,maxKb"
FileUpload::make('image_path')
    ->label('Ảnh sản phẩm')
    ->image()
    ->maxKb(2048);
```

### `multiple` và `maxFiles` {#multiple}

Cho phép chọn hoặc kéo-thả nhiều tệp cùng lúc, sắp xếp lại thứ tự bằng bàn phím (nút lên/xuống) và giới hạn số tệp tối đa (`1..20`; mặc định `1` khi không gọi `->multiple()`).

```php check="FileUpload,multiple,maxFiles,acceptedTypes"
FileUpload::make('attachments')
    ->multiple()
    ->maxFiles(5)
    ->acceptedTypes('application/pdf', 'image/jpeg', 'image/png');
```

### `disk`, `directory`, `maxKb` và `acceptedTypes` {#storage-and-limits}

- `->disk('local')` — chọn disk trong `config/filesystems.php` của Laravel (mặc định `'local'`, nằm ngoài webroot).
- `->directory('products')` — thư mục con lưu khoá tệp trên disk (chỉ cho phép `[a-z0-9_/-]`, từ chối `..` và dấu `/` đầu chuỗi lúc khởi động; mặc định `"tinoleaf/{resource}/{$name}"`).
- `->maxKb($n)` — giới hạn dung lượng mỗi tệp theo kilobyte (mặc định `5120 KB`, trần hệ thống `20480 KB`).
- `->acceptedTypes(...)` — danh sách trắng MIME cho phép (chỉ trong 9 loại kiểm được bằng magic bytes); bắt buộc khai báo khi không dùng `->image()`.

```php check="FileUpload,disk,directory,maxKb,acceptedTypes"
FileUpload::make('attachments')
    ->disk('local')
    ->directory('orders/attachments')
    ->maxKb(5120)
    ->acceptedTypes('application/pdf', 'image/jpeg', 'image/png');
```

### `constraintsHint` {#constraints-hint}

Mặc định, `FileUpload` tự ghép dòng tóm tắt số tệp tối đa, định dạng được phép (`JPG`, `PNG`, `WebP`, `GIF`, `PDF`, `ZIP`, `DOCX`, `XLSX`, `PPTX`) và dung lượng `maxKb` ngay bên dưới vùng kéo-thả. Gọi `->constraintsHint(false)` để ẩn dòng tóm tắt tự động này khi đã truyền `->hint(..)` riêng. `FileUpload` luôn ném `InvalidArgumentException` nếu gọi `->keepOnCreateAnother()` vì mã tệp tạm chỉ dùng cho một lần tạo:

```php check="FileUpload,image,maxKb,hint,constraintsHint"
FileUpload::make('image_path')
    ->image()
    ->maxKb(2048)
    ->hint('Ảnh vuông nền sáng cho danh mục cửa hàng.')
    ->constraintsHint(false);
```

### `label`, `required`, `disabled`, `hint`, `columnSpanFull` {#common}

Hỗ trợ các phương thức chung của trường biểu mẫu PHP (`FileUpload` tự động chiếm trọn hàng trong form nhiều cột; khi `->disabled()`, danh sách tệp chỉ hiển thị để xem và không cho chọn, xoá hay đổi thứ tự; `disabledWhen` không dùng trên `FileUpload`).

```php check="FileUpload,label,image,hint,required,disabled,columnSpanFull"
FileUpload::make('image_path')
    ->label('Ảnh sản phẩm')
    ->image()
    ->hint('Ảnh JPG, PNG, WebP hoặc GIF, tối đa 2 MB.')
    ->required()
    ->columnSpanFull();
```

## Bảo mật và hợp đồng HTTP {#bao-mat}

Mọi luồng tải lên và xem tệp của Tinoleaf tuân thủ nghiêm ngặt bốn lớp bảo vệ để giữ nguyên chính sách bảo mật nội dung `img-src 'self' data:`:

1. **Lưu riêng tư ngoài webroot:** tệp được lưu qua Laravel `Storage::disk(...)` riêng tư (mặc định `'local'`) với tên tệp ngẫu nhiên và phần mở rộng suy ra từ magic bytes — không bao giờ đặt tệp trong `public/` và không dùng tên tệp do trình duyệt gửi để tạo đường dẫn đĩa.
2. **Phục vụ cùng nguồn có kiểm quyền:** trình duyệt chỉ tải ảnh qua `GET {path}/_uploads/{id}` (tệp tạm vừa tải, ràng buộc `panel_id` và `user.id`) và `GET {path}/_files/{resource}/{key}/{field}` (tệp đã lưu, kiểm cổng truy cập panel, `Policy::viewAny`, `Resource::query($user)` và `Policy::view`), không bao giờ tải ảnh từ miền ngoài.
3. **Chặn cứng SVG, HTML và mã thực thi:** các MIME như `image/svg+xml`, `text/html`, `application/javascript`, `application/xml` bị từ chối ngay lúc khởi động `Panel::check()` nếu khai báo trong `->acceptedTypes(..)` và tiếp tục bị kiểm chứng bằng magic bytes khi tải lên (`415` / `422`).
4. **Cô lập phản hồi tệp:** mọi phản hồi từ `_uploads` và `_files` đều đính kèm `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` và `Content-Security-Policy` chế độ `sandbox`; chỉ bốn ảnh raster `jpeg/png/webp/gif` được phép `Content-Disposition: inline`, mọi tệp khác (kể cả PDF) bắt buộc tải về bằng `Content-Disposition: attachment` và không bao giờ nhúng `<object>`, `<embed>` hay `<iframe>` trong DOM.

| Endpoint | Quyền kiểm tra | Thành công | Lỗi |
| --- | --- | --- | --- |
| `POST {path}/_uploads/{resource}/{field}` | Panel + `Policy::create` (trang tạo) hoặc thêm `?record={key}` để kiểm `Policy::update` (trang sửa) + CSRF | `200 FileItem` | `401`, `403`, `404`, `413`, `415`, `422`, `429` |
| `GET {path}/_uploads/{id}` | Panel + đúng `panel_id` và `user.id` | `200` luồng byte | `401`, `403`, `404` |
| `GET {path}/_files/{resource}/{key}/{field}` | Panel + `Policy::viewAny` + `Resource::query($user)` + `Policy::view` (`?index=i` khi `multiple`) | `200` luồng byte | `401`, `403`, `404` |

## Dọn tệp tạm {#don-tep-tam}

Tệp tải lên mà người dùng không bấm Lưu nằm lại trong `tinoleaf-staging/` của disk; sau 2 giờ nó không còn dùng được. Lệnh Artisan `tinoleaf:prune-uploads` xoá các tệp tạm cũ hơn `--hours` giờ (mặc định `6`, tối thiểu `2`) trên một disk (mặc định `local`). Hẹn lịch chạy hằng ngày, mỗi disk mà các trường tệp dùng một lần:

```sh
php artisan tinoleaf:prune-uploads --hours=6 --disk=local
```

:::cards
- tables/image-column | ImageColumn | Hiển thị ảnh thu nhỏ cùng nguồn từ `Row.media` trong bảng danh sách.
- infolists/image-entry | ImageEntry | Hiển thị ảnh đơn hoặc lưới ảnh chỉ đọc kèm hộp thoại xem ảnh lớn.
- access/security-headers-and-csrf | Header bảo mật và CSRF | Tìm hiểu chính sách CSP `'self'` và kiểm tra phiên trước mỗi lệnh ghi.
:::
