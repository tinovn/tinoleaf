---
title: BooleanEntry
navTitle: BooleanEntry
groupTitle: Mục xem chi tiết
description: Mục đúng/sai chỉ đọc cho cột BoolValue trong Rust, hiển thị nhãn trạng thái Có/Không hoặc cặp nhãn nghiệp vụ tuỳ chỉnh.
order: 55.5
---

`BooleanEntry` gắn với cột boolean (`BoolValue`: `bool` hoặc `Option<bool>`) và hiển thị nhãn trạng thái chỉ đọc `StatusBadge` màu xanh (`ok`) khi đúng và trung tính (`off`) khi sai. Mặc định dùng chữ theo ngôn ngữ panel (`Có` / `Không` tiếng Việt, `Yes` / `No` tiếng Anh) và có thể thay bằng nhãn nghiệp vụ qua `.true_label(..)` và `.false_label(..)`.

:::showcase entry-boolean

## Cách dùng {#cach-dung}

```rust check="InfolistSection,BooleanEntry,make,entry,label,true_label,false_label"
InfolistSection::make("Trạng thái")
    .entry(
        BooleanEntry::make(Product::is_visible)
            .label("Hiển thị cửa hàng")
            .true_label("Đang hiện")
            .false_label("Đang ẩn"),
    )
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo mục boolean từ cột `BoolValue` trên model `M`. Truyền cột không phải `bool` sẽ báo lỗi ngay lúc biên dịch.

```rust check="BooleanEntry,make"
BooleanEntry::make(Product::is_visible)
```

### `true_label` và `false_label` {#nhan-tuy-chinh}

Đặt văn bản hiển thị tương ứng khi giá trị là `true` hoặc `false`. Bỏ trống để dùng cặp mặc định `Có` / `Không` (`Yes` / `No`).

```rust check="BooleanEntry,make,true_label,false_label"
BooleanEntry::make(Product::is_visible)
    .true_label("Đang hiện")
    .false_label("Đang ẩn")
```

### `label`, `column_span_full` {#common}

Đặt nhãn mục và cho phép chiếm trọn hàng ngang trong section nhiều cột.

```rust check="BooleanEntry,make,label,column_span_full"
BooleanEntry::make(Product::is_visible)
    .label("Cửa hàng")
    .column_span_full()
```

:::cards
- tables/toggle-column | ToggleColumn | Cột công tắc chỉ đọc tương ứng trên bảng danh sách.
- forms/toggle | Toggle | Công tắc bật tắt tương ứng trên biểu mẫu.
:::
