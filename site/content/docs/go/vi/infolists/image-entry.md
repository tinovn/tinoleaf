---
title: ImageEntry
navTitle: ImageEntry
groupTitle: Mục xem chi tiết
description: Mục xem ảnh chỉ đọc trong Go bằng NewImageEntry trên trang Infolist, tải ảnh cùng nguồn qua _files, hỗ trợ lưới nhiều ảnh và bấm mở hộp thoại xem ảnh kích thước lớn.
order: 55.7
---

`tinoleaf.NewImageEntry` hiển thị ảnh bo góc chỉ đọc (hoặc lưới nhiều ảnh khi bật `.Multiple()`) trên trang Xem chi tiết (`Infolist`). Giá trị dữ liệu từ `_infolist` là khoá lưu trữ; bộ hiển thị dựng URL cùng nguồn `{path}/_files/{resource}/{key}/{field}` (thêm `?index=i` khi có nhiều ảnh) để giữ nguyên CSP `img-src 'self' data:`. Bấm vào ảnh sẽ mở hộp thoại `Dialog` xem ảnh lớn; khi không có ảnh, mục hiển thị dấu `—` giống các entry khác.

:::showcase entry-image

## Cách dùng {#cach-dung}

```go check="NewInfolistSection,NewImageEntry,Entry,Label,Multiple,ColumnSpanFull"
tinoleaf.NewInfolistSection("Hình ảnh").
	Entry(tinoleaf.NewImageEntry(&p.ImagePath).Label("Ảnh")).
	Entry(
		tinoleaf.NewImageEntry(&p.Gallery).
			Label("Thư viện ảnh").
			Multiple().
			ColumnSpanFull(),
	)
```

## Các tuỳ chọn {#tuy-chon}

### `NewImageEntry` {#new-image-entry}

Khởi tạo mục xem ảnh gắn với con trỏ trường lưu khoá tệp (`*string` cho một ảnh hoặc `*db.JSON[[]string]` / `*[]string` khi bật `.Multiple()`).

```go check="NewImageEntry"
tinoleaf.NewImageEntry(&p.ImagePath)
```

### `Label` {#label}

Đặt nhãn hiển thị của mục ảnh trên trang Xem chi tiết.

```go check="NewImageEntry,Label"
tinoleaf.NewImageEntry(&p.ImagePath).Label("Ảnh")
```

### `Multiple` {#multiple}

Hiển thị lưới nhiều ảnh bo góc, đánh số thứ tự `?index=0`, `?index=1`, … và cho phép chuyển ảnh trước/sau ngay trong hộp thoại xem lớn.

```go check="NewImageEntry,Multiple"
tinoleaf.NewImageEntry(&p.Gallery).Multiple()
```

### `ColumnSpanFull` {#column-span-full}

Cho mục xem ảnh chiếm trọn một hàng trong section nhiều cột.

```go check="NewImageEntry,ColumnSpanFull"
tinoleaf.NewImageEntry(&p.Gallery).ColumnSpanFull()
```

:::cards
- forms/file-upload | FileUpload | Trường tải tệp và ảnh trong biểu mẫu tạo và sửa.
- tables/image-column | ImageColumn | Cột ảnh thu nhỏ trên bảng danh sách.
:::
