---
title: Trang xem chi tiết
navTitle: Trang xem chi tiết
description: Bật trang xem bản ghi chỉ đọc {path}/{slug}/{key} bằng Resource.Infolist và ViewAction trong Go, chiếu đúng trường khai báo qua _infolist và canh giữ quyền CanView.
order: 33.5
---

Trang xem chi tiết (`{path}/{slug}/{key}`) hiển thị hồ sơ chỉ đọc của một bản ghi bằng bố cục `Resource.Infolist`, tách biệt hoàn toàn với biểu mẫu chỉnh sửa `Resource.Form`. Người dùng chỉ có quyền `CanView` (không có `CanUpdate`) vẫn xem đầy đủ thông tin bản ghi mà không thấy bất kỳ ô nhập hay nút sửa nào.

## Bật trang xem trên resource {#bat-trang-xem}

Để mở trang xem cho một resource, khai báo hàm `Infolist: func(o *models.Order) *tinoleaf.Infolist` và gọi `.ViewAction()` trên bảng:

{{go-snippet:order-infolist}}

Trong `Resource.Table`, gọi thêm `.ViewAction()`:

```go check="NewTable,ViewAction,EditAction"
tinoleaf.NewTable().
	// ...
	ViewAction().
	EditAction()
```

- Khi `Resource.Infolist` là `nil` hoặc trả về `NewInfolist()` rỗng, đường dẫn xem không được bật và bảng giữ nguyên hành vi bấm dòng mở trang chỉnh sửa.
- Khi bảng gắn `ViewAction()` mà resource không khai báo `Infolist` (hoặc `Infolist` rỗng), `tinoleaf.New` sẽ báo lỗi ngay lúc khởi động ứng dụng cùng hướng dẫn bổ sung `Infolist`.

## Luồng điều hướng và nút đầu trang {#dieu-huong-va-nut}

- **Từ bảng danh sách:** khi bảng có `ViewAction` và dòng có `_can.view == true`, bấm vào dòng hoặc chọn **Xem** trong menu dòng sẽ mở `{path}/{slug}/{key}`. Nếu `_can.view` là `false`, bấm dòng tự động rơi về trang sửa khi `_can.update == true`.
- **Trên trang xem:** thanh đầu trang hiện đường dẫn breadcrumb, tiêu đề bản ghi, các thao tác tuỳ biến (nếu có), nút **Xoá** (chỉ khi `can.delete == true`) và nút **Sửa** dẫn tới `{path}/{slug}/{key}/edit` (chỉ khi `can.update == true`).
- **Hoàn toàn chỉ đọc:** trang xem không bao giờ vẽ `<input>`, `<textarea>`, `<select>` hay thanh lưu biểu mẫu. Nếu resource khai báo `Resource.Relations`, bảng bản ghi liên quan hiện ngay dưới `Infolist` ở chế độ chỉ đọc (chỉ bật nút ghi khi relation gọi `.AllowOnView()`).

## Chiếu dữ liệu chặt chẽ và kiểm quyền {#chieu-du-lieu-va-quyen}

Trang xem dùng hai endpoint JSON riêng biệt để tách bố cục khỏi dữ liệu:

| Endpoint | Quyền kiểm tra | Phản hồi |
| --- | --- | --- |
| `GET {path}/_schema?page={slug}/{key}` | panel + `CanViewAny` + `Query(ctx, user)` + `CanView` | `200 Page` (`kind: "view"`, chứa `infolist` và `can`) |
| `GET {path}/_infolist/{slug}/{key}` | panel + `CanViewAny` + `Query(ctx, user)` + `CanView` | `200 InfolistRecord` (`key`, `data`, `can`) |

1. **Chỉ chiếu đúng mục khai báo trong `Infolist`:** endpoint `_infolist` tách riêng khỏi `_records` nên trường chỉ dùng ở biểu mẫu sửa hoặc cột nội bộ của model không bao giờ rò rỉ sang trang xem.
2. **Tiêu đề quan hệ tôn trọng quyền resource đích:** `NewTextEntry(&o.CustomerID).Relationship(..)` nạp tiêu đề dưới khoá phẳng có dấu chấm (ví dụ `"customer.name"`) qua `CanViewAny` và `Query(ctx, user)` của resource đích; nếu thiếu quyền hoặc không tìm thấy sẽ trả `null` và vẽ `Placeholder` hoặc `—`.
3. **Mặc định từ chối:** thiếu `CanViewAny` hoặc `CanView` trả `403`; bản ghi ngoài `Query(ctx, user)` hoặc resource không có `Infolist` trả `404`.

:::cards
- resources/relation-managers | Quản lý bản ghi liên quan | Hiển thị bản ghi `NewHasMany` và `NewBelongsToMany` ngay bên dưới trang xem.
- infolists | Infolist | Tổ chức khối `NewInfolistSection`, cột phụ `.Aside()` và sáu mục hiển thị chỉ đọc.
- resources/authorization | Phân quyền resource | Cách phối hợp `CanViewAny`, `CanView`, `CanUpdate` và `CanDelete`.
:::
