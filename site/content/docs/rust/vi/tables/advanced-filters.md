---
title: Câu điều kiện nâng cao
navTitle: Câu điều kiện nâng cao
groupTitle: Bộ lọc
description: Ghép tối đa 10 điều kiện và/hoặc dạng câu tiếng Việt tự nhiên ngay trong nút Bộ lọc trên bảng Rust, gom ngoặc kín sau phạm vi query(user) và chống lộ cột nhạy cảm.
order: 50.9
---

`Table::advanced_filters()` mở khung dựng câu điều kiện nâng cao (`?rules=<JSON FilterQuery>`) ngay bên trong nút **"Bộ lọc"** của thanh `FilterBar` mà không chiếm cột ngang của bảng. Nhân viên ghép tối đa 10 điều kiện `tất cả (và)` (`all`) hoặc `bất kỳ (hoặc)` (`any`) đọc thành câu tiếng Việt tự nhiên, hiển thị thành chip súc tích bên dưới thanh lọc và chia sẻ trọn trạng thái qua URL.

:::showcase filter-advanced

## Cách dùng {#cach-dung}

Gọi `.advanced_filters()` để Tinoleaf tự suy danh sách trường lọc được từ các cột và bộ lọc không nhạy cảm trên bảng, kết hợp `.advanced_filter_field(..)` cho các cột không hiển thị trên bảng (như `Order::note` trong Shop):

{{snippet:order-advanced-filters}}

Khi chỉ muốn mở đúng một tập trường cố định (không tự suy từ cột bảng), dùng `.advanced_filter_fields([...])`:

```rust check="Table,FilterField,advanced_filter_fields,money,text,belongs_to,select,options,boolean,label"
Table::new().advanced_filter_fields([
    FilterField::money(Order::total).label("Tổng"),
    FilterField::belongs_to(Order::customer_id, Customer::name).label("Khách hàng"),
    FilterField::select(Order::status)
        .label("Trạng thái")
        .options([("new", "Chờ xử lý"), ("paid", "Đã thanh toán")]),
    FilterField::text(Order::note).label("Ghi chú"),
    FilterField::boolean(Product::is_visible).label("Hiện"),
])
```

## Ma trận kiểu trường và toán tử {#ma-tran-toan-tu}

Máy chủ chỉ chấp nhận các trường có trong `Table.advanced_filters` và các toán tử hợp lệ theo `FilterFieldKind` (`422` tại `errors.rules` nếu sai kiểu):

| Kiểu (`kind`) | Builder trên `FilterField<M>` | Toán tử cho phép (`op`) |
| --- | --- | --- |
| `text` | `FilterField::text`, `FilterField::belongs_to` | `eq`, `neq`, `contains` (tìm tiếng Việt không dấu), `is_empty`, `is_not_empty` |
| `number` | `FilterField::number` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty` |
| `money` | `FilterField::money` (`.currency("VND")`) | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty` |
| `date` | `FilterField::date` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty`, `today`, `past`, `upcoming`, `next_days` |
| `select` | `FilterField::select` (`.options(..)`) | `eq` (thuộc `options`), `neq`, `is_empty`, `is_not_empty` |
| `boolean` | `FilterField::boolean` | `eq` (`true` / `false`) |

### So với hôm nay (`today`, `past`, `upcoming`, `next_days`) {#so-voi-hom-nay}

Trường `date` có thêm bốn toán tử không cần chọn ngày cụ thể, nên một lối tắt đã lưu như "Hết hạn trong 7 ngày tới" luôn đúng theo ngày mở:

| Toán tử | Chữ trên giao diện | Bản ghi khớp |
| --- | --- | --- |
| `today` | hôm nay | Ngày hôm nay |
| `past` | đã qua | Trước hôm nay |
| `upcoming` | sắp tới | Từ hôm nay trở đi |
| `next_days` (`value` từ `1` đến `3650`) | trong N ngày tới | Từ hôm nay đến hết ngày thứ N sau hôm nay |

Trình duyệt chỉ gửi tên toán tử và số ngày. Máy chủ tính "hôm nay" theo múi giờ của panel, nên lúc 01:30 sáng 24/12 ở Việt Nam là ngày 24/12 dù giờ UTC vẫn là 23/12. Với cột có giờ, cả ngày hôm nay thuộc `today` và `upcoming`, kể cả giờ đã trôi qua. Dùng các toán tử này trên trường không phải `date` trả `422`.

### Điều kiện "chứa" của riêng bạn (`contains_using`) {#contains-using}

Bỏ dấu cả cột phải đọc mọi dòng nên chậm trên bảng lớn. `.contains_using(..)` thay phép `contains` của một trường `FilterField::text` bằng điều kiện của bạn (chỉ bản Rust), ví dụ trên cột `tsvector` có chỉ mục:

```rust check="FilterField,text,label,contains_using"
FilterField::text(Payment::content)
    .label("Nội dung")
    .contains_using(|text| raw!("payments.search_index @@ websearch_to_tsquery('simple', {text})"))
```

- `text` đã cắt khoảng trắng, dài 1 đến 200 ký tự, giữ nguyên `%` và `_` như người dùng gõ. Giá trị trong `raw!` luôn được bind.
- Điều kiện nằm trong ngoặc riêng, sau `R::query(user)`, kể cả khi ghép bằng "hoặc". Áp cho dòng và tệp CSV.
- Các phép khác (`eq`, `neq`, `is_empty`, `is_not_empty`) giữ nguyên.
- Khai trên trường `belongs_to` hoặc trường không phải chữ thì ứng dụng không khởi động.
- Ô tìm của bảng có `Table::search_using` riêng.

## Bảo mật và gom ngoặc SQL {#bao-mat}

- **Không bao giờ nới lỏng phạm vi `Resource::query(user)`:** toàn bộ các dòng `rules` luôn được gom vào một nhóm ngoặc riêng `AND (rule_1 OR rule_2 ...)` đặt sau `R::query(user)` và điều kiện thùng rác `deleted_at`. Chế độ `match: "any"` (`hoặc`) tuyệt đối không lôi bản ghi ngoài chi nhánh hoặc bản ghi đã xoá mềm ra màn hình.
- **Chặn cột nhạy cảm và kiểm quyền `belongs_to`:** `Panel::check` dừng khởi động nếu khai báo cột nhạy cảm (`password`, `remember_token`, `two_factor_*`, ...) hoặc trùng tên trường; trường `belongs_to` bị ẩn khỏi `_schema` và từ chối `422` nếu `!TargetResource::can_view_any(user)`.
- **Giới hạn tài nguyên:** tham số `rules` tối đa `2048` byte, `1..=10` điều kiện, chuỗi chữ tối đa `255` ký tự (`contains` tối đa `100` ký tự); áp dụng đồng nhất trên cả `GET _rows/{resource}` và `GET _export/{resource}`.

:::cards
- tables/date-range-filter | DateRangeFilter | Lọc khoảng ngày từ–đến có mốc chọn nhanh và quy đổi múi giờ panel.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Tổng quan các tầng tìm kiếm, lọc nhanh và kiểm lỗi 422 của bảng.
:::
