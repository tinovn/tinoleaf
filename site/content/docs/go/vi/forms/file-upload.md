---
title: FileUpload
navTitle: FileUpload
groupTitle: Trường nhập
description: Hàm tạo trường tải tệp và ảnh NewFileUpload trong Go lưu trên disk riêng tư ngoài webroot, kiểm tra magic bytes, chặn cứng SVG/HTML và giữ chặt CSP img-src 'self'.
order: 40.85
---

`tinoleaf.NewFileUpload` cho phép kéo-thả hoặc chọn một hay nhiều tệp/ảnh trong biểu mẫu tạo và sửa. Trường lưu trữ trên struct model là `*string` / `string` (một tệp) hoặc `db.JSON[[]string]` / `[]string` (nhiều tệp khi bật `.Multiple()`). Tệp được tải lên trước vào vùng tạm qua `POST {path}/_uploads/{resource}/{field}` (kèm `?record={key}` trên trang sửa) và chỉ được chốt lưu khi người dùng bấm Lưu biểu mẫu.

:::showcase field-file-upload

## Cách dùng {#cach-dung}

```go check="NewFileUpload,Label,Image,Disk,Directory,MaxKB,Multiple,MaxFiles,AcceptedTypes"
cover := tinoleaf.NewFileUpload(&p.ImagePath).
	Label("Ảnh sản phẩm").
	Image().
	Disk("local").
	Directory("products").
	MaxKB(2048)

attachments := tinoleaf.NewFileUpload(&o.Attachments).
	Label("Chứng từ").
	Multiple().
	MaxFiles(5).
	MaxKB(5120).
	AcceptedTypes("application/pdf", "image/jpeg", "image/png")
```

## Các tuỳ chọn {#tuy-chon}

### `NewFileUpload` {#new-file-upload}

Khởi tạo trường tải tệp gắn với con trỏ trường chuỗi (`*string`, `**string`) cho một tệp, hoặc danh sách chuỗi (`*[]string`, `*db.JSON[[]string]`) khi bật `.Multiple()`.

```go check="NewFileUpload"
tinoleaf.NewFileUpload(&p.ImagePath)
```

### `Image` {#image}

Bật chế độ tải ảnh: hiển thị nút **Chọn ảnh**, vẽ ảnh xem trước thu nhỏ vuông trong biểu mẫu và mặc định chỉ chấp nhận bốn định dạng ảnh raster an toàn (`image/jpeg`, `image/png`, `image/webp`, `image/gif`) với giới hạn mặc định `5120 KB` (`5 MB`).

```go check="NewFileUpload,Label,Image,MaxKB"
tinoleaf.NewFileUpload(&p.ImagePath).
	Label("Ảnh sản phẩm").
	Image().
	MaxKB(2048)
```

### `Multiple` và `MaxFiles` {#multiple}

Cho phép chọn hoặc kéo-thả nhiều tệp cùng lúc, sắp xếp lại thứ tự bằng bàn phím (nút lên/xuống) và giới hạn số tệp tối đa (`1..=20`; mặc định `1` khi không gọi `.Multiple()`).

```go check="NewFileUpload,Multiple,MaxFiles,AcceptedTypes"
tinoleaf.NewFileUpload(&o.Attachments).
	Multiple().
	MaxFiles(5).
	AcceptedTypes("application/pdf", "image/jpeg", "image/png")
```

### `Disk`, `Directory`, `MaxKB` và `AcceptedTypes` {#storage-and-limits}

- `.Disk("local")` — chọn disk trong cấu hình lưu trữ riêng tư của ứng dụng (mặc định `"local"`, nằm ngoài webroot).
- `.Directory("products")` — thư mục con lưu khoá tệp trên disk (chỉ cho phép `[a-z0-9_/-]`, từ chối `..` và dấu `/` đầu chuỗi lúc khởi động).
- `.MaxKB(n)` — giới hạn dung lượng mỗi tệp theo kilobyte (mặc định `5120 KB`, trần hệ thống `20480 KB`).
- `.AcceptedTypes(...)` — danh sách trắng MIME cho phép; bắt buộc khai báo khi không dùng `.Image()`.

```go check="NewFileUpload,Disk,Directory,MaxKB,AcceptedTypes"
tinoleaf.NewFileUpload(&o.Attachments).
	Disk("local").
	Directory("orders/attachments").
	MaxKB(5120).
	AcceptedTypes("application/pdf", "image/jpeg", "image/png")
```

### `ConstraintsHint` {#constraints-hint}

Mặc định, `NewFileUpload` tự ghép dòng tóm tắt số tệp tối đa, định dạng được phép (`JPG`, `PNG`, `WebP`, `GIF`, `PDF`, `ZIP`, `DOCX`, `XLSX`, `PPTX`) và dung lượng `MaxKB` ngay bên dưới vùng kéo-thả. Gọi `.ConstraintsHint(false)` để ẩn dòng tóm tắt tự động này khi đã viết `.Hint(..)` riêng. `FileUpload` không hỗ trợ `KeepOnCreateAnother` vì mã tệp tạm chỉ dùng cho một lần tạo:

```go check="NewFileUpload,Image,MaxKB,Hint,ConstraintsHint"
tinoleaf.NewFileUpload(&p.ImagePath).
	Image().
	MaxKB(2048).
	Hint("Ảnh vuông nền sáng cho danh mục cửa hàng.").
	ConstraintsHint(false)
```

### `Label`, `Required`, `Disabled`, `Hint`, `ColumnSpanFull` {#common}

Hỗ trợ đầy đủ các phương thức chung của trường biểu mẫu Go (`NewFileUpload` tự động chiếm trọn hàng trong form hai cột; khi `.Disabled()`, danh sách tệp chỉ hiển thị để xem và không cho chọn, xoá hay đổi thứ tự).

```go check="NewFileUpload,Label,Image,Hint,Required,Disabled,ColumnSpanFull"
tinoleaf.NewFileUpload(&p.ImagePath).
	Label("Ảnh sản phẩm").
	Image().
	Hint("Ảnh JPG, PNG, WebP hoặc GIF, tối đa 2 MB.").
	Required().
	ColumnSpanFull()
```

## Bảo mật và hợp đồng HTTP {#bao-mat}

Mọi luồng tải lên và xem tệp của Tinoleaf tuân thủ nghiêm ngặt bốn lớp bảo vệ để giữ nguyên chính sách bảo mật nội dung `img-src 'self' data:`:

1. **Lưu riêng tư ngoài webroot:** tệp được lưu trên storage disk riêng (mặc định `"local"`) với tên tệp ngẫu nhiên và phần mở rộng suy ra từ magic bytes — không bao giờ đặt tệp trong thư mục công khai tĩnh và không dùng tên tệp do trình duyệt gửi để tạo đường dẫn đĩa.
2. **Phục vụ cùng nguồn có kiểm quyền:** trình duyệt chỉ tải ảnh qua `GET {path}/_uploads/{id}` (tệp tạm vừa tải, ràng buộc `panel_id` và `user.id`) và `GET {path}/_files/{resource}/{key}/{field}` (tệp đã lưu, kiểm cổng truy cập panel, `CanViewAny`, `Query(ctx, user)` và `CanView`), không bao giờ tải ảnh từ miền ngoài.
3. **Chặn cứng SVG, HTML và mã thực thi:** các MIME như `image/svg+xml`, `text/html`, `application/javascript`, `application/xml` bị từ chối ngay lúc khởi động `tinoleaf.New` nếu khai báo trong `.AcceptedTypes(..)` và tiếp tục bị kiểm chứng bằng magic bytes khi tải lên (`415` / `422`).
4. **Cô lập phản hồi tệp:** mọi phản hồi từ `_uploads` và `_files` đều đính kèm `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` và `Content-Security-Policy` chế độ `sandbox`; chỉ bốn ảnh raster `jpeg/png/webp/gif` được phép `Content-Disposition: inline`, mọi tệp khác (kể cả PDF) bắt buộc tải về bằng `Content-Disposition: attachment` và không bao giờ nhúng `<object>`, `<embed>` hay `<iframe>` trong DOM.

| Endpoint | Quyền kiểm tra | Thành công | Lỗi |
| --- | --- | --- | --- |
| `POST {path}/_uploads/{resource}/{field}` | Panel + `CanCreate` (trang tạo) hoặc thêm `?record={key}` để kiểm `CanUpdate` (trang sửa) + CSRF | `200 FileItem` | `401`, `403`, `404`, `413`, `415`, `422`, `429` |
| `GET {path}/_uploads/{id}` | Panel + đúng `panel_id` và `user.id` | `200` luồng byte | `401`, `403`, `404` |
| `GET {path}/_files/{resource}/{key}/{field}` | Panel + `CanViewAny` + `Query(ctx, user)` + `CanView` (`?index=i` khi `multiple`) | `200` luồng byte | `401`, `403`, `404` |

## Dọn tệp tạm {#don-tep-tam}

Tệp tải lên mà người dùng không bấm Lưu nằm lại trong `tinoleaf-staging/` của disk; sau 2 giờ nó không còn dùng được. Lệnh `tinoleaf:prune-uploads` xoá các tệp tạm cũ hơn `--hours` giờ (mặc định `6`, tối thiểu `2`) trên một disk (mặc định `local`). Hẹn lịch chạy hằng ngày, mỗi disk mà các trường tệp dùng một lần:

```sh
go run . tinoleaf:prune-uploads --hours=6 --disk=local
```

:::cards
- tables/image-column | ImageColumn | Hiển thị ảnh thu nhỏ cùng nguồn từ `Row.Media` trong bảng danh sách.
- infolists/image-entry | ImageEntry | Hiển thị ảnh đơn hoặc lưới ảnh chỉ đọc kèm hộp thoại xem ảnh lớn.
- access/security-headers-and-csrf | Header bảo mật và CSRF | Tìm hiểu chính sách CSP `'self'` và kiểm tra phiên trước mỗi lệnh ghi.
:::
