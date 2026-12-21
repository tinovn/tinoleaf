---
title: DateRangeFilter
navTitle: DateRangeFilter
groupTitle: Bộ lọc
description: Bộ lọc khoảng ngày từ–đến cho trường date.Date hoặc time.Time trong Go, hỗ trợ mở một đầu, mốc chọn nhanh và quy đổi nửa đêm theo múi giờ panel.
order: 50.85
---

`tinoleaf.NewDateRangeFilter` lọc bản ghi theo tham số `?filter[<tên_trường>]=<từ>..<đến>` (`YYYY-MM-DD`). Hỗ trợ cả khoảng đóng (`2026-12-01..2026-12-22`), khoảng mở một đầu (`2026-12-01..` hoặc `..2026-12-22`), mốc chọn nhanh (*Hôm nay / 7 ngày / 30 ngày / Tháng này*), giới hạn biên `MinDate` / `MaxDate` và quy đổi nửa đêm theo `panel.timezone` cho trường `time.Time`.

:::showcase filter-date-range

## Cách dùng {#cach-dung}

```go check="NewTable,Filter,NewDateRangeFilter,Label,Presets,MinDate,MaxDate"
tinoleaf.NewTable().Filter(
	tinoleaf.NewDateRangeFilter(&o.PlacedAt).
		Label("Ngày đặt").
		Presets().
		MinDate("2025-01-01").
		MaxDate("2027-12-31"),
)
```

## Các tuỳ chọn {#tuy-chon}

### `NewDateRangeFilter` và quy đổi múi giờ {#new-date-range-filter}

`tinoleaf.NewDateRangeFilter(&m.Field)` nhận con trỏ trường `TemporalValue` (`date.Date`, `*date.Date`, `time.Time` hoặc `*time.Time`):

- **Trường `date.Date` thuần:** so sánh trực tiếp theo ngày lịch `col >= from AND col <= to`.
- **Trường `time.Time`:** quy đổi biên nửa đêm theo `panel.timezone` (ví dụ `Asia/Ho_Chi_Minh`) thành nửa khoảng `[from 00:00:00, (to + 1 ngày) 00:00:00)` để không bỏ sót bản ghi phát sinh trong ngày `to`.

```go check="NewDateRangeFilter,Label"
tinoleaf.NewDateRangeFilter(&o.PlacedAt).Label("Ngày đặt")
```

### `Presets` {#presets}

Hiển thị thêm hộp mốc chọn nhanh (*Hôm nay*, *7 ngày*, *30 ngày*, *Tháng này*) cạnh ô lịch `DateRangeInput` trên thanh lọc.

```go check="NewDateRangeFilter,Label,Presets"
tinoleaf.NewDateRangeFilter(&o.PlacedAt).
	Label("Ngày đặt").
	Presets()
```

### `DefaultRange`, `DefaultFrom`, `DefaultTo` {#mac-dinh}

Phát khoảng ngày mặc định trong `_schema` để renderer tự điền vào URL khi mở trang lần đầu chưa có tham số `filter[<tên>]`. `tinoleaf.New` kiểm tra định dạng `YYYY-MM-DD` có thực và `default_from <= default_to` lúc khởi động.

```go check="NewDateRangeFilter,DefaultRange"
tinoleaf.NewDateRangeFilter(&o.PlacedAt).DefaultRange("2026-12-01", "2026-12-31")
```

### `MinDate` và `MaxDate` {#gioi-han-bien}

Khoá biên ngày nhỏ nhất / lớn nhất trên lịch chọn ngày và bộ kiểm tra tham số HTTP của máy chủ (`422` tại `errors["filter.<tên>"]` nếu vượt biên).

```go check="NewDateRangeFilter,MinDate,MaxDate"
tinoleaf.NewDateRangeFilter(&o.PlacedAt).
	MinDate("2026-01-01").
	MaxDate("2026-12-31")
```

## Quy tắc tham số HTTP (`422`) {#hop-dong-http}

- Chuỗi rỗng `""` hoặc `".."` được bỏ qua (không lọc).
- Ngày sai cú pháp, ngày lịch không có thực (`2026-02-30`), hoặc `from > to` trả `422 ValidationError` tại khoá `filter.<tên>` trên cả `GET _rows/{resource}` lẫn `GET _export/{resource}`.

:::cards
- tables/advanced-filters | Câu điều kiện nâng cao | Kết hợp tối đa 10 điều kiện và/hoặc dạng câu tiếng Việt tự nhiên trong nút Bộ lọc.
- tables/select-filter | SelectFilter | Bộ lọc danh sách thả xuống, dải nút chip và quan hệ từ xa.
:::
