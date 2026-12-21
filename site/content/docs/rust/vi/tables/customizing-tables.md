---
title: Tuỳ chỉnh bảng
navTitle: Tuỳ chỉnh bảng
groupTitle: Hướng dẫn
description: Bật ngăn kéo Tuỳ chỉnh bảng trong Rust để người dùng ẩn/hiện cột, kéo thả đổi thứ tự cột và chọn mật độ dòng lưu theo tài khoản.
order: 53
---

Tinoleaf cho phép mỗi nhân viên tự điều chỉnh các cột hiển thị, kéo thả sắp xếp thứ tự cột (bằng chuột hoặc bàn phím `Space` + `↑`/`↓`) và chọn mật độ dòng (**Thoáng** hoặc **Gọn**) qua nút **Tuỳ chỉnh bảng** mở ngăn kéo `Drawer` bên phải.

## Bật tuỳ chỉnh trên `Table` {#bat-tuy-chinh-table}

Gọi `.customizable()` (mật độ mặc định **Thoáng**) hoặc `.customizable_compact()` (mật độ mặc định **Gọn**) trên `Table<M>`, và liệt kê các cột phụ ẩn sẵn lúc đầu bằng `.default_hidden([...])`:

{{snippet:order-table-customizable}}

- **Cột cố định (`locked_columns`):** mặc định Tinoleaf tự ghim cột định danh đầu tiên không phải ảnh (hoặc cột đầu tiên nếu mọi cột là ảnh) để người dùng không thể tắt sạch toàn bộ cột. Bạn có thể ghi đè danh sách cột ghim bằng `.locked_columns(["code", "customer.name"])`.
- **Kiểm tra lúc khởi động (`Panel::check`):** ứng dụng dừng khởi động nếu `.default_hidden(..)` hoặc `.locked_columns(..)` gọi trên bảng chưa bật `.customizable()`, chứa tên cột không tồn tại trên bảng, có tên trùng lặp, giao nhau giữa cột ghim và cột ẩn mặc định, hoặc bảng khai quá 64 cột.

## Lưu cấu hình theo tài khoản trên máy chủ {#luu-theo-tai-khoan}

Mặc định khi bảng bật `.customizable()` mà panel chưa bật lưu CSDL, cấu hình được lưu cục bộ trong `localStorage` của trình duyệt. Để đồng bộ cấu hình theo từng người dùng trên nhiều thiết bị, bật `.table_preferences()` trên `Panel` và chạy migration tạo bảng `tinoleaf_table_preferences`:

```rust check="Panel,table_preferences"
Panel::make("admin")
    .table_preferences()
```

```rust check="table_preferences,create_table"
use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tinoleaf::table_preferences::create_table(tx).await
}
```

> [!NOTE]
> Mọi endpoint `GET|PUT|DELETE {path}/_table-preferences/{table_key}` luôn khoá cứng theo `(panel_id, user_id, table_key)` lấy từ phiên đang đăng nhập (không nhận `user_id` từ request), kiểm `can_view_any` trước khi đọc/ghi dữ liệu, giới hạn thân JSON tối đa 16 KB và 30 yêu cầu `PUT`/phút/người dùng. Khi ứng dụng triển khai bản mới có thêm hoặc bỏ cột, máy chủ tự lọc bỏ tên cột cũ êm khi đọc `GET` mà không gây lỗi.

:::cards
- tables/columns | Các loại cột | Khai báo các cột dữ liệu và ẩn theo Breakpoint.
- getting-started/installation | Cài đặt | Chạy các migration tuỳ chọn của Tinoleaf.
:::
