---
title: Trang xem chi tiết
navTitle: Trang xem chi tiết
description: Bật trang xem bản ghi chỉ đọc {path}/{slug}/{key} bằng Resource::infolist và ViewAction, chiếu đúng trường khai báo qua _infolist và canh giữ quyền can_view.
order: 33.5
---

Trang xem chi tiết (`{path}/{slug}/{key}`) hiển thị hồ sơ chỉ đọc của một bản ghi bằng bố cục `Resource::infolist`, tách hoàn toàn khỏi biểu mẫu chỉnh sửa `Resource::form`. Người dùng chỉ có quyền `can_view` (không có `can_update`) vẫn đọc được trọn vẹn thông tin bản ghi mà không thấy bất kỳ ô nhập hay nút sửa nào.

## Bật trang xem trên resource {#bat-trang-xem}

Để mở trang xem cho một resource, khai báo `Resource::infolist` và gắn `ViewAction` vào bảng:

{{snippet:order-infolist}}

Trong `Resource::table`, gắn thêm `ViewAction`:

```rust check="Table,ViewAction,EditAction,action"
Table::new()
    // ...
    .action(ViewAction)
    .action(EditAction)
```

- Khi resource **không** khai báo `infolist` (hoặc trả về `Infolist` rỗng), đường dẫn xem không được bật và bảng giữ nguyên hành vi bấm dòng mở trang chỉnh sửa.
- Khi bảng có `ViewAction` mà resource không khai báo `infolist` (hoặc `infolist` rỗng), `Panel::check` sẽ dừng ứng dụng lúc khởi động và báo rõ tên resource cần bổ sung `fn infolist`.

## Luồng điều hướng và nút đầu trang {#dieu-huong-va-nut}

- **Từ bảng danh sách:** khi bảng có `ViewAction` và dòng có `_can.view == true`, bấm vào dòng hoặc chọn **Xem** trong menu dòng sẽ mở `{path}/{slug}/{key}`. Nếu `_can.view` là `false`, bấm dòng tự động rơi về trang sửa khi `_can.update == true`.
- **Trên trang xem:** thanh đầu trang hiện đường dẫn breadcrumb, tiêu đề bản ghi, các thao tác tuỳ biến (nếu có), nút **Xoá** (chỉ khi `can.delete == true`) và nút **Sửa** dẫn tới `{path}/{slug}/{key}/edit` (chỉ khi `can.update == true`). Khi không có nút **Sửa**, thao tác đầu tiên có `Color::Success` là nút chính.
- **Hoàn toàn chỉ đọc:** trang xem không bao giờ vẽ `<input>`, `<textarea>`, `<select>` hay thanh lưu biểu mẫu. Nếu resource khai báo `Resource::relations()`, danh sách bản ghi liên quan hiện ngay dưới `Infolist` ở chế độ chỉ đọc (chỉ bật nút ghi khi relation gọi `.allow_on_view()`).

## Chiếu dữ liệu chặt chẽ và kiểm quyền {#chieu-du-lieu-va-quyen}

Trang xem dùng hai endpoint JSON riêng biệt để tách bố cục khỏi dữ liệu:

| Endpoint | Quyền kiểm tra | Phản hồi |
| --- | --- | --- |
| `GET {path}/_schema?page={slug}/{key}` | panel + `can_view_any` + `query(user)` + `can_view` | `200 Page` (`kind: "view"`, chứa `infolist` và `can`) |
| `GET {path}/_infolist/{slug}/{key}` | panel + `can_view_any` + `query(user)` + `can_view` | `200 InfolistRecord` (`key`, `data`, `can`) |

1. **Chỉ chiếu đúng mục khai báo trong `Infolist`:** endpoint `_infolist` tách riêng khỏi `_records` nên trường chỉ dùng ở biểu mẫu sửa hoặc cột nội bộ của model không bao giờ rò rỉ sang trang xem.
2. **Tiêu đề quan hệ tôn trọng quyền resource đích:** mục `TextEntry::relationship(..)` nạp tiêu đề dưới khoá phẳng có dấu chấm (ví dụ `"customer.name"`) qua `can_view_any` và `query(user)` của resource đích; nếu thiếu quyền hoặc không tìm thấy sẽ trả `null` và vẽ chuỗi giữ chỗ (`placeholder` hoặc `—`).
3. **Mặc định từ chối:** thiếu `can_view_any` hoặc `can_view` trả `403`; bản ghi nằm ngoài `query(user)` hoặc resource không có `infolist` trả `404`.

:::cards
- resources/relation-managers | Quản lý bản ghi liên quan | Hiển thị bản ghi `has_many` và `belongs_to_many` ngay bên dưới trang xem.
- infolists | Infolist | Tổ chức khối `InfolistSection`, cột phụ `.aside()` và sáu loại mục hiển thị chỉ đọc.
- resources/authorization | Phân quyền resource | Cách phối hợp `can_view_any`, `can_view`, `can_update` và `can_delete`.
:::
