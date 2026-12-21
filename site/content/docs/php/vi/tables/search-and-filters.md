---
title: Tìm kiếm và bộ lọc
navTitle: Tìm kiếm và bộ lọc
groupTitle: Hướng dẫn
description: Cấu hình tìm kiếm tiếng Việt không dấu trên SQLite, PostgreSQL và MySQL, bộ lọc SelectFilter dạng chip hoặc quan hệ, TernaryFilter và sắp xếp theo danh sách trắng trong PHP.
order: 52
---

Tinoleaf kiểm tra chặt mọi tham số `q`, `filter[name]`, `sort`, `dir` và `per_page` theo danh sách trắng của bảng, luôn bind tham số SQL và trả `422` khi gặp cột chưa khai báo hoặc giá trị sai kiểu.

## Tìm kiếm tiếng Việt không dấu {#tim-kiem}

Gắn `->searchable()` lên các `TextColumn` trực tiếp của model để mở ô tìm kiếm trên đầu bảng (`GET _rows/{slug}?q=...`):

- **Gộp dấu tiếng Việt trên SQLite, PostgreSQL và MySQL:** Tinoleaf luôn gấp từ khoá bằng `Fold::contains(Fold::fold($q))` và gấp cột SQL bằng cùng bảng trên cả ba hệ qua `Search::apply(...)` — `tinoleaf_fold(col)` (hoặc `replace()` lồng) trên SQLite, một lời gọi `translate(lower(cast(... as text)), ...)` trên PostgreSQL, và `replace()` lồng quanh `lower(cast(... as char))` trích dẫn bằng dấu huyền trên MySQL/MariaDB. Gõ `banh mi` hay `dak lak` đều khớp cả chuỗi NFC (`Bánh mì Đắk Lắk`) lẫn NFD (`Ba\u0301nh mi\u0300`).
- **An toàn và giới hạn độ dài:** `Fold::contains` thoát đầy đủ `\`, `%` và `_` trên mọi hệ cơ sở dữ liệu (`escape '\'` trên SQLite và PostgreSQL, `escape '\\'` trên MySQL/MariaDB); từ khoá `q` tối đa 100 ký tự Unicode (vượt quá trả `422`).
- **Cột quan hệ `belongs_to`:** cột gắn `->belongsTo(..)` (hoặc `->relationship(..)`) hỗ trợ đầy đủ `->searchable()` và `->sortable()` thông qua subquery tôn trọng `Policy::viewAny` và `TargetResource::query($user)` (không nhân bản dòng, tự ẩn cờ và bỏ qua khi người dùng thiếu quyền xem resource đích). Xem thêm hướng dẫn Cơ sở dữ liệu và tìm kiếm để đánh chỉ mục khoá ngoại và cột tiêu đề cho bảng lớn.

## Bộ lọc `SelectFilter` và `->chips()` {#select-filter}

`SelectFilter::make($column)` giữ lại các dòng có giá trị cột khớp lựa chọn:

- **Lựa chọn cố định dạng chip:** `->option('vip', 'Thân thiết')...->chips()` hiển thị dải chip bấm chọn nhanh trên đầu bảng:

{{php-snippet:customer-table}}

- **Lọc theo quan hệ:** `SelectFilter::make('category_id')->label('Danh mục')->relationship(Category::class, 'name')` tải tối đa 50 lựa chọn qua `_options/{resource}/{field}`, tuân thủ `CategoryResource::query($user)` và `Policy::viewAny`. Gọi thêm `->searchable()` để mở ô tìm trong danh sách thả xuống.

## Bộ lọc ba trạng thái `TernaryFilter` {#ternary-filter}

`TernaryFilter::make('is_visible')` tạo bộ lọc tất cả / đúng / sai cho mọi cột boolean, cho phép đặt nhãn riêng:

```php check="TernaryFilter,label,trueLabel,falseLabel"
TernaryFilter::make('is_visible')
    ->label('Trên cửa hàng')
    ->trueLabel('Đang hiện')
    ->falseLabel('Đang ẩn');
```

## Mặc định bộ lọc và tham số rỗng {#mac-dinh-bo-loc}

- Gắn `->default($val)` lên `SelectFilter` (hoặc `->default(bool)` lên `TernaryFilter`) để phát giá trị mặc định trong `_schema`. Nếu `SelectFilter` có `->option(..)` tĩnh, `Panel::check()` bắt buộc giá trị mặc định phải nằm trong danh sách lựa chọn.
- Bộ hiển thị áp mặc định vào URL khi mở trang lần đầu; máy chủ **không** tự áp mặc định cho `_rows` hay `_export`.
- Khi xoá một bộ lọc có mặc định, URL mang tham số rỗng `?filter[<tên>]=` — máy chủ bỏ qua tham số rỗng này (không lọc theo cột đó, không trả `422`) cho cả `SelectFilter` lẫn `TernaryFilter` trên `_rows` và `_export`.

## Lọc khoảng ngày (`DateRangeFilter`) và câu điều kiện nâng cao {#khoang-ngay-va-dieu-kien-nang-cao}

- **`DateRangeFilter`:** lọc khoảng ngày `?filter[<tên>]=YYYY-MM-DD..YYYY-MM-DD` (mở một đầu `from..` / `..to`, mốc chọn nhanh `->presets()`, quy đổi nửa đêm theo `panel->getTimezone()` cho cột `DATETIME`/`TIMESTAMP`).
- **Câu điều kiện nâng cao (`->advancedFilters()`):** ghép tối đa 10 điều kiện `và` / `hoặc` dạng câu tiếng Việt tự nhiên ngay trong nút **"Bộ lọc"** (`?rules=<JSON FilterQuery>`, ≤ 2048 byte), luôn bọc trong `RecordScope::narrow(...)` sau `Resource::query($user)` và chặn cột nhạy cảm lúc khởi động.

:::cards
- tables/date-range-filter | DateRangeFilter | Bộ lọc khoảng ngày từ–đến có mốc chọn nhanh và quy đổi nửa đêm theo múi giờ panel.
- tables/advanced-filters | Câu điều kiện nâng cao | Ghép tối đa 10 điều kiện và/hoặc dạng câu tự nhiên trong nút Bộ lọc.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Cấu hình PostgreSQL hoặc MySQL và đánh chỉ mục tìm kiếm tiếng Việt không dấu.
- tables/sqlitefold | Lớp SqliteFold và Fold | Kiến trúc chi tiết của `Tinoleaf\Search\SqliteFold`, `Fold` và `Search`.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Đối chiếu quy tắc kiểm tham số của `_rows` và `_options`.
:::
