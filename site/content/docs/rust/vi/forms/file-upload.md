---
title: FileUpload
navTitle: FileUpload
groupTitle: Trường nhập
description: Trường tải tệp và ảnh trong Rust lưu trên disk riêng tư ngoài webroot, kiểm tra magic bytes, chặn cứng SVG/HTML và giữ chặt CSP img-src 'self'.
order: 40.85
---

`FileUpload` cho phép kéo-thả hoặc chọn một hay nhiều tệp/ảnh trong biểu mẫu tạo và sửa. Cột lưu giá trị có thể là `Option<String>` (một tệp) hoặc `Json<Vec<String>>` (nhiều tệp khi bật `.multiple()`). Tệp được tải lên trước vào vùng tạm qua `POST {path}/_uploads/{resource}/{field}` (kèm `?record={key}` trên trang sửa) và chỉ được chốt lưu khi người dùng bấm Lưu biểu mẫu.

:::showcase field-file-upload

## Cách dùng {#cach-dung}

```rust check="FileUpload,make,label,image,directory,max_kb,multiple,max_files,accepted_types,disk"
let cover = FileUpload::make(Product::image_path)
    .label("Ảnh sản phẩm")
    .image()
    .disk("local")
    .directory("products")
    .max_kb(2048);

let attachments = FileUpload::make(Order::attachments)
    .label("Chứng từ")
    .multiple()
    .max_files(5)
    .max_kb(5120)
    .accepted_types(["application/pdf", "image/jpeg", "image/png"]);
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo trường tải tệp gắn với cột chuỗi (`String`, `Option<String>`) cho một tệp, hoặc cột danh sách chuỗi (`Json<Vec<String>>`, `Option<Json<Vec<String>>>`) khi dùng cùng `.multiple()`.

```rust check="FileUpload,make"
FileUpload::make(Product::image_path)
```

### `image` {#image}

Bật chế độ tải ảnh: hiển thị nút **Chọn ảnh**, vẽ ảnh xem trước thu nhỏ vuông trong biểu mẫu và mặc định chỉ chấp nhận bốn định dạng ảnh raster an toàn (`image/jpeg`, `image/png`, `image/webp`, `image/gif`) với giới hạn mặc định `5120 KB` (`5 MB`).

```rust check="FileUpload,make,label,image,max_kb"
FileUpload::make(Product::image_path)
    .label("Ảnh sản phẩm")
    .image()
    .max_kb(2048)
```

### `multiple` và `max_files` {#multiple}

Cho phép chọn hoặc kéo-thả nhiều tệp cùng lúc, sắp xếp lại thứ tự bằng bàn phím (nút lên/xuống) và giới hạn số tệp tối đa (`1..=20`; mặc định `1` khi không gọi `.multiple()`).

```rust check="FileUpload,make,multiple,max_files,accepted_types"
FileUpload::make(Order::attachments)
    .multiple()
    .max_files(5)
    .accepted_types(["application/pdf", "image/jpeg", "image/png"])
```

### `disk`, `directory`, `max_kb` và `accepted_types` {#storage-and-limits}

- `.disk("local")` — chọn disk trong cấu hình lưu trữ riêng tư của ứng dụng (mặc định `"local"`, nằm ngoài webroot).
- `.directory("products")` — thư mục con lưu khoá tệp trên disk (chỉ cho phép `[a-z0-9_/-]`, từ chối `..` và dấu `/` đầu chuỗi lúc khởi động).
- `.max_kb(n)` — giới hạn dung lượng mỗi tệp theo kilobyte (mặc định `5120 KB`, trần hệ thống `20480 KB`).
- `.accepted_types([...])` — danh sách trắng MIME cho phép; bắt buộc khai báo khi không dùng `.image()`.

```rust check="FileUpload,make,disk,directory,max_kb,accepted_types"
FileUpload::make(Order::attachments)
    .disk("local")
    .directory("orders/attachments")
    .max_kb(5120)
    .accepted_types(["application/pdf", "image/jpeg", "image/png"])
```

### `constraints_hint` {#constraints-hint}

Mặc định, `FileUpload` tự ghép dòng tóm tắt số tệp tối đa, định dạng được phép (`JPG`, `PNG`, `WebP`, `GIF`, `PDF`, `ZIP`, `DOCX`, `XLSX`, `PPTX`) và dung lượng `max_kb` ngay bên dưới vùng kéo-thả. Gọi `.constraints_hint(false)` để ẩn dòng tóm tắt tự động này (ví dụ khi đã viết `.hint(..)` riêng). `FileUpload` không hỗ trợ `keep_on_create_another` vì mã tệp tạm chỉ dùng cho một lần tạo:

```rust check="FileUpload,make,image,max_kb,hint,constraints_hint"
FileUpload::make(Product::image_path)
    .image()
    .max_kb(2048)
    .hint("Ảnh vuông nền sáng cho danh mục cửa hàng.")
    .constraints_hint(false)
```

### `label`, `required`, `disabled`, `hint`, `column_span_full` {#common}

Hỗ trợ đầy đủ các phương thức chung của trường biểu mẫu (`FileUpload` tự động chiếm trọn hàng trong form hai cột; khi `.disabled()`, danh sách tệp chỉ hiển thị để xem và không cho chọn, xoá hay đổi thứ tự).

```rust check="FileUpload,make,label,image,hint,required,disabled,column_span_full"
FileUpload::make(Product::image_path)
    .label("Ảnh sản phẩm")
    .image()
    .hint("Ảnh JPG, PNG, WebP hoặc GIF, tối đa 2 MB.")
    .required()
    .column_span_full()
```

## Bảo mật và hợp đồng HTTP {#bao-mat}

Mọi luồng tải lên và xem tệp của Tinoleaf tuân thủ nghiêm ngặt bốn lớp bảo vệ để giữ nguyên chính sách bảo mật nội dung `img-src 'self' data:`:

1. **Lưu riêng tư ngoài webroot:** tệp được lưu trên storage disk riêng (mặc định `"local"`) với tên tệp ngẫu nhiên và phần mở rộng suy ra từ magic bytes — không bao giờ đặt tệp trong thư mục công khai tĩnh và không dùng tên tệp do trình duyệt gửi để tạo đường dẫn đĩa.
2. **Phục vụ cùng nguồn có kiểm quyền:** trình duyệt chỉ tải ảnh qua `GET {path}/_uploads/{id}` (tệp tạm vừa tải, ràng buộc `panel_id` và `user.id`) và `GET {path}/_files/{resource}/{key}/{field}` (tệp đã lưu, kiểm `PanelAccess`, `can_view_any`, `query(user)` và `can_view`), không bao giờ tải ảnh từ miền ngoài.
3. **Chặn cứng SVG, HTML và mã thực thi:** các MIME như `image/svg+xml`, `text/html`, `application/javascript`, `application/xml` bị từ chối ngay khi khởi động `Panel::check` nếu khai báo trong `.accepted_types(..)` và tiếp tục bị kiểm chứng bằng magic bytes khi tải lên (`415` / `422`).
4. **Cô lập phản hồi tệp:** mọi phản hồi từ `_uploads` và `_files` đều đính kèm `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` và `Content-Security-Policy` chế độ `sandbox`; chỉ bốn ảnh raster `jpeg/png/webp/gif` được phép `Content-Disposition: inline`, mọi tệp khác (kể cả PDF) bắt buộc tải về bằng `Content-Disposition: attachment` và không bao giờ nhúng `<object>`, `<embed>` hay `<iframe>` trong DOM.

| Endpoint | Quyền kiểm tra | Thành công | Lỗi |
| --- | --- | --- | --- |
| `POST {path}/_uploads/{resource}/{field}` | Panel + `can_create` (trang tạo) hoặc thêm `?record={key}` để kiểm `can_update` (trang sửa) + CSRF | `200 FileItem` | `401`, `403`, `404`, `413`, `415`, `422`, `429` |
| `GET {path}/_uploads/{id}` | Panel + đúng `panel_id` và `user.id` | `200` luồng byte | `401`, `403`, `404` |
| `GET {path}/_files/{resource}/{key}/{field}` | Panel + `can_view_any` + `query(user)` + `can_view` (`?index=i` khi `multiple`) | `200` luồng byte | `401`, `403`, `404` |

## Dọn tệp tạm {#don-tep-tam}

Tệp tải lên mà người dùng không bấm Lưu nằm lại trong `tinoleaf-staging/` của disk; sau 2 giờ nó không còn dùng được. Lệnh `tinoleaf:prune-uploads` xoá các tệp tạm cũ hơn `--hours` giờ (mặc định `6`, tối thiểu `2`) trên một disk (mặc định `local`). Hẹn lịch chạy hằng ngày, mỗi disk mà các trường tệp dùng một lần:

```sh
cargo run -- tinoleaf:prune-uploads --hours=6 --disk=local
```

:::cards
- tables/image-column | ImageColumn | Hiển thị ảnh thu nhỏ cùng nguồn từ `Row.media` trong bảng danh sách.
- infolists/image-entry | ImageEntry | Hiển thị ảnh đơn hoặc lưới ảnh chỉ đọc kèm hộp thoại xem ảnh lớn.
- access/security-headers-and-csrf | Header bảo mật và CSRF | Tìm hiểu chính sách CSP `'self'` và kiểm tra phiên trước mỗi lệnh ghi.
:::
