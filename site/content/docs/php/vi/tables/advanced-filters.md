---
title: Câu điều kiện nâng cao
navTitle: Câu điều kiện nâng cao
groupTitle: Bộ lọc
description: Ghép tối đa 10 điều kiện và/hoặc dạng câu tiếng Việt tự nhiên ngay trong nút Bộ lọc trên bảng PHP, bọc kín trong RecordScope::narrow sau Resource::query($user).
order: 50.9
---

`Table::advancedFilters()` mở khung dựng câu điều kiện nâng cao (`?rules=<JSON FilterQuery>`) ngay bên trong nút **"Bộ lọc"** của thanh `FilterBar` mà không chiếm cột ngang của bảng. Nhân viên ghép tối đa 10 điều kiện `tất cả (và)` (`all`) hoặc `bất kỳ (hoặc)` (`any`) đọc thành câu tiếng Việt tự nhiên, hiện chip súc tích dưới thanh lọc và giữ trọn trên URL.

:::showcase filter-advanced

## Cách dùng {#cach-dung}

Gọi `->advancedFilters()` để tự suy các trường lọc được từ những cột và bộ lọc không nhạy cảm trên bảng, kết hợp `->advancedFilterField(..)` cho các cột ngoài bảng (như `'note'` trong Shop PHP):

{{php-snippet:order-advanced-filters}}

Khi chỉ muốn mở một danh sách trường cố định (không tự suy từ cột bảng), truyền mảng `AdvancedFilterField` vào `->advancedFilters([...])`:

```php check="Table,AdvancedFilterField,advancedFilters,money,belongsTo,select,option,text,boolean,label"
use App\Models\Customer;
use Tinoleaf\Tables\Filters\AdvancedFilterField;
use Tinoleaf\Tables\Table;

Table::make()->advancedFilters([
    AdvancedFilterField::money('total')->label('Tổng'),
    AdvancedFilterField::belongsTo('customer_id', Customer::class, 'name')->label('Khách hàng'),
    AdvancedFilterField::select('status')
        ->label('Trạng thái')
        ->option('new', 'Chờ xử lý')
        ->option('paid', 'Đã thanh toán'),
    AdvancedFilterField::text('note')->label('Ghi chú'),
    AdvancedFilterField::boolean('is_visible')->label('Hiện'),
]);
```

## Ma trận kiểu trường và toán tử {#ma-tran-toan-tu}

Máy chủ chỉ chấp nhận các trường khai trong `Table.advanced_filters` và các toán tử hợp lệ theo `FilterFieldKind` (`422` tại `errors.rules` nếu sai kiểu):

| Kiểu (`kind`) | Phương thức trên `AdvancedFilterField` | Toán tử cho phép (`op`) |
| --- | --- | --- |
| `text` | `::text`, `::belongsTo` | `eq`, `neq`, `contains` (tìm tiếng Việt không dấu), `is_empty`, `is_not_empty` |
| `number` | `::number` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty` |
| `money` | `::money` (`->currency('VND')`) | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty` |
| `date` | `::date` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty`, `today`, `past`, `upcoming`, `next_days` |
| `select` | `::select` (`->option(..)`) | `eq` (thuộc `options`), `neq`, `is_empty`, `is_not_empty` |
| `boolean` | `::boolean` | `eq` (`true` / `false`) |

### So với hôm nay (`today`, `past`, `upcoming`, `next_days`) {#so-voi-hom-nay}

Trường `date` có thêm bốn toán tử không cần chọn ngày cụ thể, nên một lối tắt đã lưu như "Hết hạn trong 7 ngày tới" luôn đúng theo ngày mở:

| Toán tử | Chữ trên giao diện | Bản ghi khớp |
| --- | --- | --- |
| `today` | hôm nay | Ngày hôm nay |
| `past` | đã qua | Trước hôm nay |
| `upcoming` | sắp tới | Từ hôm nay trở đi |
| `next_days` (`value` từ `1` đến `3650`) | trong N ngày tới | Từ hôm nay đến hết ngày thứ N sau hôm nay |

Trình duyệt chỉ gửi tên toán tử và số ngày. Máy chủ tính "hôm nay" theo múi giờ của panel, nên lúc 01:30 sáng 24/12 ở Việt Nam là ngày 24/12 dù giờ UTC vẫn là 23/12. Với cột có giờ, cả ngày hôm nay thuộc `today` và `upcoming`, kể cả giờ đã trôi qua. Dùng các toán tử này trên trường không phải `date` trả `422`.

## Bảo mật và gom ngoặc `RecordScope::narrow` {#bao-mat}

- **Không bao giờ nới lỏng `Resource::query($user)`:** toàn bộ các dòng `rules` luôn được bọc trong một nhóm ngoặc kín qua `RecordScope::narrow($query, fn (Builder $group) => ...)` đặt sau `Resource::query($user)` và điều kiện thùng rác `SoftDeletes`. Chế độ `match: "any"` (`OR`) không bao giờ trả về bản ghi ngoài phạm vi hoặc bản ghi đã xoá mềm.
- **Chặn cột nhạy cảm và kiểm quyền `belongsTo`:** `Panel::check()` dừng khởi động nếu khai báo cột nhạy cảm (`password`, `remember_token`, `two_factor_*`, ...) hoặc trùng tên; trường `belongsTo` tự ẩn khỏi `_schema` và từ chối `422` khi người dùng không qua được `Policy::viewAny` của resource đích.
- **Giới hạn tài nguyên:** tham số `rules` tối đa `2048` byte, `1..10` điều kiện, chuỗi chữ tối đa `255` ký tự (`contains` tối đa `100` ký tự); áp dụng đồng nhất trên `GET _rows/{resource}` và `GET _export/{resource}`.

:::cards
- tables/date-range-filter | DateRangeFilter | Lọc khoảng ngày từ–đến có mốc chọn nhanh và quy đổi múi giờ panel.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Tổng quan tìm tiếng Việt không dấu, lọc nhanh và kiểm lỗi 422 của bảng.
:::
