---
title: BadgeEntry
navTitle: BadgeEntry
groupTitle: Mục xem chi tiết
description: Mục nhãn trạng thái ngữ nghĩa trong Rust, ánh xạ giá trị chuỗi sang StatusBadge có chữ rõ nghĩa và 5 sắc thái Color.
order: 55.4
---

`BadgeEntry` ánh xạ giá trị trạng thái thô của bản ghi sang nhãn văn bản rõ nghĩa bên trong `StatusBadge` cùng năm màu ngữ nghĩa `Color` (`Success`, `Warning`, `Danger`, `Info`, `Neutral`), đảm bảo trạng thái luôn có chữ kèm màu. Giá trị chưa nằm trong danh sách ánh xạ tự lùi về nhãn trung tính với văn bản gốc, còn `null` hiển thị `—`.

:::showcase entry-badge

## Cách dùng {#cach-dung}

```rust check="BadgeEntry,Color,make,label,option,Warning,Info,Success,Danger,Neutral"
BadgeEntry::make(Order::status)
    .label("Trạng thái")
    .option("new", "Chờ xử lý", Color::Warning)
    .option("ship", "Đang giao", Color::Info)
    .option("done", "Hoàn tất", Color::Success)
    .option("cancel", "Đã huỷ", Color::Danger)
    .option("draft", "Nháp", Color::Neutral)
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo mục nhãn trạng thái gắn với bất kỳ cột nào trên model; giá trị cột được so khớp dạng chuỗi với danh sách `option`.

```rust check="BadgeEntry,make"
BadgeEntry::make(Order::status)
```

### `option` {#option}

Đăng ký một ánh xạ `(giá_trị_thô, nhãn_hiển_thị, Color)`. Gọi nối tiếp cho từng trạng thái nghiệp vụ.

```rust check="BadgeEntry,Color,make,option,Warning,Success"
BadgeEntry::make(Order::status)
    .option("new", "Chờ xử lý", Color::Warning)
    .option("done", "Hoàn tất", Color::Success)
```

### `label`, `column_span_full` {#common}

Đặt nhãn hiển thị của mục và tuỳ chọn chiếm trọn hàng trong section nhiều cột.

```rust check="BadgeEntry,make,label,column_span_full"
BadgeEntry::make(Order::status)
    .label("Trạng thái")
    .column_span_full()
```

:::cards
- tables/badge-column | BadgeColumn | Cột nhãn trạng thái tương ứng trên bảng danh sách.
- reference/icons-and-colors | Biểu tượng, màu và khung | Tra cứu đủ năm sắc thái `Color`.
:::
