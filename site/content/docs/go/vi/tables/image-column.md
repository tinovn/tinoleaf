---
title: ImageColumn
navTitle: ImageColumn
groupTitle: Cột bảng
description: Cột ảnh thu nhỏ cùng nguồn trong Go bằng NewImageColumn đọc URL từ Row.Media, hỗ trợ khung vuông bo góc hoặc tròn (.Circular()) và biểu tượng dự phòng khi trống.
order: 50.7
---

`tinoleaf.NewImageColumn` hiển thị ảnh thu nhỏ vuông (`36 × 36 px`) hoặc tròn (khi bật `.Circular()`) trong bảng danh sách. URL ảnh được máy chủ phát sẵn qua `Row.Media[column]` trỏ tới endpoint cùng nguồn `{path}/_files/{resource}/{key}/{field}` để giữ nguyên chính sách `img-src 'self' data:` và chỉ trả ảnh cho bản ghi người dùng được phép xem. Khi dòng chưa có ảnh, ô hiển thị biểu tượng dự phòng màu nhạt.

:::showcase column-image

## Cách dùng {#cach-dung}

```go check="NewImageColumn,Label,Circular,HideBelow,BreakpointMd"
tinoleaf.NewImageColumn(&p.ImagePath).
	Label("Ảnh")

tinoleaf.NewImageColumn(&c.AvatarPath).
	Label("Ảnh đại diện").
	Circular().
	HideBelow(schema.BreakpointMd)
```

## Các tuỳ chọn {#tuy-chon}

### `NewImageColumn` {#new-image-column}

Khởi tạo cột ảnh gắn với con trỏ trường chuỗi lưu khoá tệp trên struct model (`*string` hoặc `**string`).

```go check="NewImageColumn"
tinoleaf.NewImageColumn(&p.ImagePath)
```

### `Label` {#label}

Đặt tiêu đề cột hiển thị trên đầu bảng.

```go check="NewImageColumn,Label"
tinoleaf.NewImageColumn(&p.ImagePath).Label("Ảnh")
```

### `Circular` {#circular}

Bo tròn khung ảnh (`rounded: "full"` trong schema v1.5), phù hợp cho ảnh đại diện khách hàng hoặc nhân viên. Mặc định là khung vuông bo góc (`rounded: "md"`).

```go check="NewImageColumn,Circular"
tinoleaf.NewImageColumn(&c.AvatarPath).Circular()
```

### `HideBelow` {#hide-below}

Ẩn cột dưới `schema.BreakpointMd` (`768 px`), `schema.BreakpointLg` (`1024 px`) hoặc `schema.BreakpointXl` (`1280 px`).

```go check="NewImageColumn,HideBelow,BreakpointMd"
tinoleaf.NewImageColumn(&p.ImagePath).HideBelow(schema.BreakpointMd)
```

:::cards
- forms/file-upload | FileUpload | Trường tải tệp và ảnh lưu trên disk riêng tư ngoài webroot.
- infolists/image-entry | ImageEntry | Mục xem ảnh chỉ đọc có hộp thoại phóng to trên trang chi tiết.
:::
