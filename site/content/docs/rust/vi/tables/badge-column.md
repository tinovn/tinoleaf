---
title: BadgeColumn
navTitle: BadgeColumn
groupTitle: Cột bảng
description: Cột nhãn trạng thái ngữ nghĩa trong Rust, ánh xạ giá trị chuỗi sang StatusBadge có chữ rõ ràng và 5 sắc thái Color.
order: 50.4
---

`BadgeColumn` ánh xạ giá trị trạng thái thô của bản ghi sang nhãn văn bản rõ nghĩa bên trong `StatusBadge` cùng 5 màu ngữ nghĩa `Color` (`Success`, `Warning`, `Danger`, `Info`, `Neutral`), đảm bảo trạng thái không bao giờ chỉ truyền đạt bằng màu sắc. Giá trị lạ chưa khai báo tự lùi về nhãn xám trung tính.

:::showcase column-badge

## Cách dùng {#cach-dung}

{{snippet:order-badge}}

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo cột nhãn trạng thái gắn với cột trạng thái trên model.

```rust check="BadgeColumn,make"
BadgeColumn::make(Order::status)
```

### `option` {#option}

Đăng ký một ánh xạ `(giá_trị_thô, nhãn_hiển_thị, Color)`. Gọi nối tiếp cho từng trạng thái của nghiệp vụ.

```rust check="BadgeColumn,Color,make,option,Warning,Info,Success,Danger,Neutral"
BadgeColumn::make(Order::status)
    .option("new", "Chờ xử lý", Color::Warning)
    .option("ship", "Đang giao", Color::Info)
    .option("paid", "Đã thanh toán", Color::Success)
    .option("cancel", "Đã huỷ", Color::Danger)
    .option("draft", "Nháp", Color::Neutral)
```

### `label`, `sortable`, `hide_below` {#common}

Đặt tiêu đề cột, bật sắp xếp theo giá trị cột gốc và ẩn dưới điểm ngắt màn hình.

```rust check="BadgeColumn,Breakpoint,make,label,sortable,hide_below"
BadgeColumn::make(Order::status)
    .label("Trạng thái")
    .sortable()
    .hide_below(Breakpoint::Md)
```

### `editable` và `editable_options` {#editable}

Bật đổi trạng thái trực tiếp trong ô bằng hộp chọn trong `Popover`, kế thừa lựa chọn tĩnh từ trường `Select` hoặc `Radio` cùng tên trong `Resource::form()`. Dùng `.editable_options(..)` khi chỉ cho phép chuyển nhanh sang một tập con trạng thái hợp lệ.

```rust check="BadgeColumn,Color,make,option,editable,editable_options,Warning,Info,Success"
BadgeColumn::make(Order::status)
    .option("new", "Chờ xử lý", Color::Warning)
    .option("ship", "Đang giao", Color::Info)
    .option("paid", "Đã thanh toán", Color::Success)
    .editable();

BadgeColumn::make(Order::status)
    .option("new", "Chờ xử lý", Color::Warning)
    .option("ship", "Đang giao", Color::Info)
    .editable_options([("new", "Chờ xử lý"), ("ship", "Đang giao")]);
```

### `plain` {#plain}

Hiện nhãn thành chữ thường, không có nền và màu. Dùng cho loại, nhóm, chu kỳ, là những thứ không phải trạng thái. Bộ lọc, sửa tại chỗ và xuất CSV chạy như với nhãn. `BadgeEntry` có cùng tuỳ chọn.

```rust check="BadgeColumn,Color,make,option,plain,Neutral"
BadgeColumn::make(Product::unit)
    .option("box", "Hộp", Color::Neutral)
    .option("piece", "Cái", Color::Neutral)
    .plain()
```

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok"
let rows = app.get("/admin/_rows/orders?filter[status]=new").acting_as(&admin).await;
rows.assert_ok();
```

:::cards
- tables/inline-editing | Sửa trực tiếp trong ô | Đổi trạng thái ngay trên bảng với kiểm quyền từng dòng.
- tables/select-filter | SelectFilter | Kết hợp `SelectFilter::chips()` để lọc nhanh theo trạng thái.
- reference/icons-and-colors | Biểu tượng, màu và khung | Tra cứu đủ 5 màu `Color` trong Tino Design System v2.
:::
