---
title: DateRangeFilter
navTitle: DateRangeFilter
groupTitle: Bộ lọc
description: Bộ lọc khoảng ngày từ–đến cho cột Date hoặc Timestamp trong Rust, hỗ trợ mở một đầu, mốc chọn nhanh và quy đổi nửa đêm theo múi giờ panel.
order: 50.85
---

`DateRangeFilter` lọc bản ghi theo tham số `?filter[<tên_cột>]=<từ>..<đến>` (định dạng `YYYY-MM-DD`). Hỗ trợ cả khoảng đóng (`2026-12-01..2026-12-22`), khoảng mở một đầu (`2026-12-01..` hoặc `..2026-12-22`), mốc chọn nhanh (*Hôm nay / 7 ngày / 30 ngày / Tháng này*), giới hạn biên `min_date` / `max_date` và quy đổi nửa đêm theo `panel.timezone` cho cột `Timestamp`.

:::showcase filter-date-range

## Cách dùng {#cach-dung}

```rust check="Table,DateRangeFilter,make,label,presets,min_date,max_date,filter"
Table::new().filter(
    DateRangeFilter::make(Order::placed_at)
        .label("Ngày đặt")
        .presets()
        .min_date("2025-01-01")
        .max_date("2027-12-31"),
)
```

## Các tuỳ chọn {#tuy-chon}

### `make` và quy đổi múi giờ {#make}

`DateRangeFilter::make(Column)` nhận mọi cột `TemporalValue` (`civil::Date`, `Timestamp` hoặc `Option<...>`):

- **Cột `Date` thuần:** so sánh trực tiếp theo ngày lịch `col >= from AND col <= to`.
- **Cột `Timestamp`:** quy đổi biên nửa đêm theo `panel.timezone` (ví dụ `Asia/Ho_Chi_Minh`) thành nửa khoảng `[from 00:00:00, (to + 1 ngày) 00:00:00)` để không bao giờ bỏ sót đơn đặt trong ngày kết thúc `to`.

```rust check="DateRangeFilter,make,label"
DateRangeFilter::make(Order::placed_at).label("Ngày đặt")
```

### `presets` {#presets}

Hiển thị thêm hộp mốc chọn nhanh (*Hôm nay*, *7 ngày*, *30 ngày*, *Tháng này*) cạnh ô lịch `DateRangeInput` trên thanh lọc, tính theo ngày hiện tại của `panel.timezone`.

```rust check="DateRangeFilter,make,label,presets"
DateRangeFilter::make(Order::placed_at)
    .label("Ngày đặt")
    .presets()
```

### `default_range`, `default_from`, `default_to` {#mac-dinh}

Phát khoảng ngày mặc định trong `_schema` để renderer tự điền vào URL khi người dùng mở trang lần đầu chưa có tham số `filter[<tên>]`. `Panel::check` kiểm tra định dạng `YYYY-MM-DD` có thực và bảo đảm `default_from <= default_to` lúc khởi động.

```rust check="DateRangeFilter,make,default_range"
DateRangeFilter::make(Order::placed_at).default_range("2026-12-01", "2026-12-31")
```

### `min_date` và `max_date` {#gioi-han-bien}

Khoá biên ngày nhỏ nhất / lớn nhất trên cả lịch chọn ngày lẫn tầng kiểm tra tham số HTTP của máy chủ (gửi ngày nằm ngoài biên trả `422` tại `errors["filter.<tên>"]`).

```rust check="DateRangeFilter,make,min_date,max_date"
DateRangeFilter::make(Order::placed_at)
    .min_date("2026-01-01")
    .max_date("2026-12-31")
```

## Quy tắc tham số HTTP (`422`) {#hop-dong-http}

- Chuỗi rỗng `""` hoặc `".."` được bỏ qua (coi như không lọc).
- Ngày sai cú pháp, ngày lịch không tồn tại (`2026-02-30`), hoặc `from > to` trả `422 ValidationError` tại khoá `filter.<tên>` trên cả `GET _rows/{resource}` lẫn `GET _export/{resource}`.

:::cards
- tables/advanced-filters | Câu điều kiện nâng cao | Kết hợp tối đa 10 điều kiện và/hoặc dạng câu tiếng Việt tự nhiên trong nút Bộ lọc.
- tables/select-filter | SelectFilter | Bộ lọc danh sách thả xuống, dải nút chip và quan hệ từ xa.
:::
