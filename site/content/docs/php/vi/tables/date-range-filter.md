---
title: DateRangeFilter
navTitle: DateRangeFilter
groupTitle: Bộ lọc
description: Bộ lọc khoảng ngày từ–đến cho cột DATE hoặc DATETIME/TIMESTAMP trong PHP, hỗ trợ mở một đầu, mốc chọn nhanh và quy đổi nửa đêm theo múi giờ panel.
order: 50.85
---

`DateRangeFilter::make($column)` lọc bản ghi theo tham số `?filter[<tên_cột>]=<từ>..<đến>` (`YYYY-MM-DD`). Hỗ trợ cả khoảng đóng (`2026-12-01..2026-12-22`), khoảng mở một đầu (`2026-12-01..` hoặc `..2026-12-22`), mốc chọn nhanh (*Hôm nay / 7 ngày / 30 ngày / Tháng này*), giới hạn biên `minDate` / `maxDate` và quy đổi nửa đêm theo `panel->getTimezone()` cho cột `DATETIME`/`TIMESTAMP`.

:::showcase filter-date-range

## Cách dùng {#cach-dung}

```php check="Table,DateRangeFilter,filter,label,presets,minDate,maxDate"
use Tinoleaf\Tables\Filters\DateRangeFilter;
use Tinoleaf\Tables\Table;

Table::make()->filter(
    DateRangeFilter::make('placed_at')
        ->label('Ngày đặt')
        ->presets()
        ->minDate('2025-01-01')
        ->maxDate('2027-12-31'),
);
```

## Các tuỳ chọn {#tuy-chon}

### `DateRangeFilter::make` và quy đổi múi giờ {#make}

Tinoleaf tự nhận diện kiểu cột từ `DateColumn` cùng tên hoặc `$casts` trên Eloquent model (hoặc chỉ định tường minh qua `->date()` / `->datetime()`):

- **Cột `DATE` thuần:** so sánh theo ngày lịch (`whereDate >= from` và `whereDate <= to`).
- **Cột `DATETIME` / `TIMESTAMP`:** quy đổi biên nửa đêm theo múi giờ của panel (ví dụ `Asia/Ho_Chi_Minh`) thành nửa khoảng `[from 00:00:00, (to + 1 ngày) 00:00:00)` trước khi truy vấn CSDL.

```php check="DateRangeFilter,label,datetime"
DateRangeFilter::make('placed_at')
    ->label('Ngày đặt')
    ->datetime();
```

### `presets` {#presets}

Hiển thị thêm hộp mốc chọn nhanh (*Hôm nay*, *7 ngày*, *30 ngày*, *Tháng này*) cạnh ô lịch `DateRangeInput` trên thanh lọc.

```php check="DateRangeFilter,label,presets"
DateRangeFilter::make('placed_at')
    ->label('Ngày đặt')
    ->presets();
```

### `defaultRange`, `defaultFrom`, `defaultTo` {#mac-dinh}

Phát khoảng ngày mặc định trong `_schema` để bộ hiển thị tự điền vào URL khi mở trang lần đầu chưa có tham số `filter[<tên>]`. `Panel::check()` kiểm tra định dạng `YYYY-MM-DD` có thực và `default_from <= default_to`.

```php check="DateRangeFilter,defaultRange"
DateRangeFilter::make('placed_at')->defaultRange('2026-12-01', '2026-12-31');
```

### `minDate` và `maxDate` {#gioi-han-bien}

Khoá biên ngày nhỏ nhất / lớn nhất trên lịch chọn ngày và bộ kiểm tra tham số HTTP (`422` tại `errors["filter.<tên>"]` nếu nằm ngoài biên).

```php check="DateRangeFilter,minDate,maxDate"
DateRangeFilter::make('placed_at')
    ->minDate('2026-01-01')
    ->maxDate('2026-12-31');
```

## Quy tắc tham số HTTP (`422`) {#hop-dong-http}

- Chuỗi rỗng `''` hoặc `'..'` được bỏ qua (không lọc).
- Ngày sai cú pháp, ngày lịch không tồn tại (`2026-02-30`), hoặc `from > to` trả `422 ValidationError` tại khoá `filter.<tên>` trên cả `GET _rows/{resource}` lẫn `GET _export/{resource}`.

:::cards
- tables/advanced-filters | Câu điều kiện nâng cao | Kết hợp tối đa 10 điều kiện và/hoặc dạng câu tiếng Việt tự nhiên trong nút Bộ lọc.
- tables/select-filter | SelectFilter | Bộ lọc danh sách thả xuống, dải nút chip và quan hệ từ xa.
:::
