---
title: Tuỳ chỉnh bảng
navTitle: Tuỳ chỉnh bảng
groupTitle: Hướng dẫn
description: Bật ngăn kéo Tuỳ chỉnh bảng trong Go để người dùng ẩn/hiện cột, kéo thả đổi thứ tự cột và chọn mật độ dòng lưu theo tài khoản.
order: 53
---

Tinoleaf cho phép mỗi nhân viên tự điều chỉnh các cột hiển thị, kéo thả sắp xếp thứ tự cột (bằng chuột hoặc bàn phím `Space` + `↑`/`↓`) và chọn mật độ dòng (**Thoáng** hoặc **Gọn**) qua nút **Tuỳ chỉnh bảng** mở ngăn kéo `Drawer` bên phải.

## Bật tuỳ chỉnh trên `Table` {#bat-tuy-chinh-table}

Gọi `.Customizable()` (mật độ mặc định **Thoáng**) hoặc `.CustomizableCompact()` (mật độ mặc định **Gọn**) trên `*tinoleaf.Table`, và liệt kê các cột phụ ẩn sẵn lúc đầu bằng `.DefaultHidden(...)`:

{{go-snippet:order-table-customizable}}

- **Cột cố định (`LockedColumns`):** mặc định Tinoleaf tự ghim cột định danh đầu tiên không phải ảnh (hoặc cột đầu tiên nếu mọi cột là ảnh) để người dùng không thể tắt sạch toàn bộ cột. Có thể ghi đè bằng `.LockedColumns("code", "customer.name")`.
- **Kiểm tra lúc khởi động:** ứng dụng dừng khởi động nếu `.DefaultHidden(..)` hoặc `.LockedColumns(..)` gọi trên bảng chưa bật `.Customizable()`, chứa tên cột không tồn tại trên bảng, có tên trùng lặp, giao nhau giữa cột ghim và cột ẩn mặc định, hoặc bảng khai quá 64 cột.

## Lưu cấu hình theo tài khoản trên máy chủ {#luu-theo-tai-khoan}

Khi panel chưa bật lưu CSDL, cấu hình tự lưu cục bộ trong `localStorage`. Để lưu bền vững theo từng người dùng trong bảng `tinoleaf_table_preferences`, bật `.TablePreferences()` trên `Panel` và đăng ký migration `tinoleaf.CreateTablePreferencesTable`:

```go check="NewPanel,TablePreferences"
panel := tinoleaf.NewPanel[models.User]("admin").
    TablePreferences()
```

```go check="CreateTablePreferencesTable"
var All = []db.Migration{
    {Name: "2026_12_22_000001_create_tinoleaf_table_preferences_table", Run: tinoleaf.CreateTablePreferencesTable},
}
```

> [!NOTE]
> Các endpoint `GET|PUT|DELETE {path}/_table-preferences/{table_key}` luôn khoá cứng theo `(panel_id, user_id, table_key)` lấy từ phiên đang đăng nhập (không nhận `user_id` từ request), kiểm `CanViewAny` trước kiểm dữ liệu, giới hạn thân JSON tối đa 16 KB và 30 yêu cầu `PUT`/phút/người dùng. Tên cột cũ đã xoá khỏi mã nguồn sẽ tự được lọc bỏ êm khi đọc `GET`.

:::cards
- tables/columns | Các loại cột | Khai báo các cột dữ liệu và ẩn theo Breakpoint.
- getting-started/installation | Cài đặt | Đăng ký các migration tuỳ chọn của Tinoleaf.
:::
