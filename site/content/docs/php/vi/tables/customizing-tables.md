---
title: Tùy chỉnh bảng
navTitle: Tùy chỉnh bảng
groupTitle: Hướng dẫn
description: Bật ngăn kéo Tùy chỉnh bảng trong Laravel PHP để người dùng ẩn/hiện cột, kéo thả đổi thứ tự cột và chọn mật độ dòng lưu theo tài khoản.
order: 53
---

Tinoleaf cho phép mỗi nhân viên tự điều chỉnh các cột hiển thị, kéo thả sắp xếp thứ tự cột (bằng chuột hoặc bàn phím `Space` + `↑`/`↓`) và chọn mật độ dòng (**Thoáng** hoặc **Gọn**) qua nút **Tùy chỉnh bảng** mở ngăn kéo `Drawer` bên phải.

## Bật tuỳ chỉnh trên `Table` {#bat-tuy-chinh-table}

Gọi `->customizable()` (mật độ mặc định **Thoáng**) hoặc `->customizableCompact()` (mật độ mặc định **Gọn**) trên `Tinoleaf\Tables\Table`, và liệt kê các cột phụ ẩn sẵn lúc đầu bằng `->defaultHidden(...)`:

{{php-snippet:order-table-customizable}}

- **Cột cố định (`lockedColumns`):** mặc định Tinoleaf tự ghim cột định danh đầu tiên không phải ảnh (hoặc cột đầu tiên nếu mọi cột là ảnh) để người dùng không thể tắt sạch toàn bộ cột. Có thể ghi đè bằng `->lockedColumns('code', 'customer.name')`.
- **Kiểm tra lúc khởi động (`Panel::check`):** dừng khởi động nếu `->defaultHidden(..)` hoặc `->lockedColumns(..)` gọi trên bảng chưa bật `->customizable()`, chứa tên cột không tồn tại trên bảng, có tên trùng lặp, giao nhau giữa cột ghim và cột ẩn mặc định, hoặc bảng khai quá 64 cột.

## Lưu cấu hình theo tài khoản trên máy chủ {#luu-theo-tai-khoan}

Khi panel chưa bật lưu CSDL, cấu hình tự lưu cục bộ trong `localStorage`. Để đồng bộ cấu hình theo từng người dùng trong bảng `tinoleaf_table_preferences`, bật `->tablePreferences()` trên `Panel` và chạy `php artisan migrate` (gói `tinovn/tinoleaf` tự đăng ký sẵn migration tạo bảng `tinoleaf_table_preferences` qua `TinoleafMigrations::createTablePreferencesTable()`):

```php check="tablePreferences"
$panel->tablePreferences();
```

> [!NOTE]
> Các endpoint `GET|PUT|DELETE {path}/_table-preferences/{table_key}` luôn khoá cứng theo `(panel_id, user_id, table_key)` lấy từ phiên đang đăng nhập (không nhận `user_id` từ request), kiểm `canViewAny` trước kiểm dữ liệu, giới hạn thân JSON tối đa 16 KB và 30 yêu cầu `PUT`/phút/người dùng. Tên cột cũ đã xoá khỏi mã nguồn sẽ tự được lọc bỏ êm khi đọc `GET`.

:::cards
- tables/columns | Các loại cột | Khai báo các cột dữ liệu và ẩn theo Breakpoint.
- getting-started/installation | Cài đặt | Chạy các migration mặc định của gói `tinovn/tinoleaf`.
:::
