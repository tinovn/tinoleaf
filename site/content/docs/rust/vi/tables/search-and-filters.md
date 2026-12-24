---
title: Tìm kiếm và bộ lọc
navTitle: Tìm kiếm và bộ lọc
groupTitle: Hướng dẫn
description: Cấu hình tìm kiếm tiếng Việt không dấu trên SQLite, PostgreSQL và MySQL, bộ lọc SelectFilter dạng chip hoặc quan hệ, TernaryFilter và sắp xếp theo danh sách trắng trong Rust.
order: 52
---

Tinoleaf kiểm tra chặt mọi tham số `q`, `filter[name]`, `sort`, `dir` và `per_page` theo danh sách trắng của bảng, luôn bind tham số SQL và trả `422` nếu tên cột chưa được mở hoặc giá trị sai định dạng.

## Tìm kiếm tiếng Việt không dấu {#tim-kiem}

Gắn `.searchable()` lên các `TextColumn` trực tiếp của model để bật ô tìm kiếm trên thanh công cụ (`GET _rows/{slug}?q=...`):

- **Gộp dấu tiếng Việt trên SQLite, PostgreSQL và MySQL:** Tinoleaf chuẩn hoá từ khoá trong Rust (bảng 134 chữ cái tiếng Việt có dấu cùng `đ`/`Đ` và gỡ dấu tổ hợp Unicode `U+0300..U+036F` cho dữ liệu NFD), đồng thời gộp dấu cột SQL bằng cùng bảng trên cả ba hệ — `replace()` lồng trên SQLite và MySQL/MariaDB, một lời gọi `translate(lower(cast(... as text)), ...)` trên PostgreSQL. Gõ `banh mi` hay `dak lak` đều khớp cả chuỗi NFC (`Bánh mì Đắk Lắk`) lẫn NFD (`Ba\u0301nh mi\u0300`).
- **An toàn và giới hạn độ dài:** các ký tự đại diện của `LIKE` (`%`, `_`, `\`) được thoát tự động trên cả ba hệ để khớp đúng ký tự thật; từ khoá `q` giới hạn tối đa 100 ký tự Unicode (dài hơn trả `422`).
- **Cột quan hệ `belongs_to`:** cột gắn `.belongs_to(..)` (hoặc `.relationship(..)`) hỗ trợ đầy đủ `.searchable()` và `.sortable()` thông qua subquery tôn trọng `TargetResource::can_view_any(user)` và `TargetResource::query(user)` (không nhân bản dòng, tự ẩn cờ và bỏ qua khi người dùng thiếu quyền xem resource đích). Xem thêm hướng dẫn Cơ sở dữ liệu và tìm kiếm để đánh chỉ mục khoá ngoại và cột tiêu đề cho bảng lớn.

## Câu tìm của riêng bạn {#cau-tim-rieng}

Bỏ dấu từng cột phải đọc mọi dòng nên chậm trên bảng lớn. `Table::search_using` thay cách đó bằng điều kiện của bạn, ví dụ trên một cột `tsvector` có chỉ mục:

```rust check="search_using"
table.search_using(|query, text| {
    query.filter(raw!("products.search_index @@ websearch_to_tsquery('simple', {text})"))
})
```

- `query` đã có `Resource::query(user)`, trạng thái thùng rác và tab đang mở. Chỉ thêm điều kiện vào đó. Giá trị trong `raw!` luôn được bind, không ghép vào câu SQL.
- `text` đã cắt khoảng trắng, dài 1 đến 100 ký tự. Ô tìm trống thì hàm không được gọi.
- Điều kiện áp cho dòng, tổng số, tổng cột và tệp CSV của bảng, kể cả trong quản lý quan hệ và trang tuỳ biến. Số đếm trên tab không phụ thuộc ô tìm.
- Ô tìm hiện ra dù không cột nào `.searchable()`. Bảng khai cả hai thì ứng dụng không khởi động.
- Đặt chữ trong ô tìm bằng `Table::search_placeholder("Tìm tên hoặc mã")`, 1 đến 100 ký tự.
- Việc bỏ dấu do bạn lo: gộp dấu dữ liệu đã lưu và `text` theo cùng một cách.
- Tìm chung toàn panel (`globally_searchable_columns`) giữ cách tìm riêng.

Cách tìm có thể thất bại, ví dụ bộ tìm đang nạp, thì dùng `Table::try_search_using`, hàm trả về `laravel::Result` (từ `0.4.4`):

```rust check="try_search_using,UserMessage"
table.try_search_using(|query, text| {
    let ids = index::find(text)
        .ok_or_else(|| UserMessage::new("Đang chuẩn bị bộ tìm. Thử lại sau ít phút."))?;
    Ok(query.filter(Product::id.is_in(ids)))
})
```

Lỗi không bao giờ hiện thành "Không có kết quả": danh sách hiện câu trong `UserMessage` cùng nút thử lại, không có dòng, tổng số hay số trang, và xuất CSV dừng lại với cùng câu đó. Mọi lỗi khác hiện câu chung, chi tiết chỉ vào nhật ký.

## Bộ lọc `SelectFilter` và `.chips()` {#select-filter}

`SelectFilter::make(Column)` giữ lại những dòng có giá trị cột khớp lựa chọn:

- **Lựa chọn cố định dạng chip:** `.options([("vip", "Thân thiết"), ...]).chips()` vẽ dải nút chip chọn nhanh ngay trên đầu bảng thay cho menu thả xuống:

{{snippet:customer-table}}

- **Lọc theo quan hệ:** `SelectFilter::make(Product::category_id).label("Danh mục").relationship(Category::name)` tải tối đa 50 lựa chọn qua `_options/{resource}/{field}`, tuân thủ `CategoryResource::query(user)` và `can_view_any`. Gọi thêm `.searchable()` để mở ô tìm ngay trong danh sách thả xuống.

## Bộ lọc ba trạng thái `TernaryFilter` {#ternary-filter}

`TernaryFilter::make(Product::is_visible)` tạo bộ lọc tất cả / đúng / sai cho mọi cột `BoolValue`, cho phép đặt nhãn riêng rõ nghĩa:

```rust check="TernaryFilter,label,true_label,false_label"
TernaryFilter::make(Product::is_visible)
    .label("Trên cửa hàng")
    .true_label("Đang hiện")
    .false_label("Đang ẩn")
```

## Mặc định bộ lọc và tham số rỗng {#mac-dinh-bo-loc}

- Gắn `.default(val)` lên `SelectFilter` (hoặc `.default(bool)` lên `TernaryFilter`) để phát giá trị mặc định trong `_schema`. Nếu `SelectFilter` có `.options(..)` tĩnh, `Panel::check` bắt buộc giá trị mặc định phải nằm trong danh sách lựa chọn.
- Renderer áp mặc định vào URL khi mở trang lần đầu; máy chủ **không** tự áp mặc định cho `_rows` hay `_export`.
- Khi xoá một bộ lọc có mặc định, URL mang tham số rỗng `?filter[<tên>]=` — máy chủ bỏ qua tham số rỗng này (không lọc theo cột đó, không trả `422`) cho cả `SelectFilter` lẫn `TernaryFilter` trên `_rows` và `_export`.

## Lọc khoảng ngày (`DateRangeFilter`) và câu điều kiện nâng cao {#khoang-ngay-va-dieu-kien-nang-cao}

- **`DateRangeFilter`:** lọc khoảng ngày `?filter[<tên>]=YYYY-MM-DD..YYYY-MM-DD` (mở một đầu `from..` / `..to`, mốc chọn nhanh `.presets()`, quy đổi nửa đêm theo `panel.timezone` cho cột `Timestamp`).
- **Câu điều kiện nâng cao (`.advanced_filters()`):** ghép tối đa 10 điều kiện `và` / `hoặc` dạng câu tiếng Việt tự nhiên ngay trong nút **"Bộ lọc"** (`?rules=<JSON FilterQuery>`, ≤ 2048 byte), luôn gom ngoặc kín `AND (rule_1 OR rule_2 ...)` đặt sau `Resource::query(user)` và chặn cột nhạy cảm lúc khởi động.

:::cards
- tables/date-range-filter | DateRangeFilter | Bộ lọc khoảng ngày từ–đến có mốc chọn nhanh và quy đổi nửa đêm theo múi giờ panel.
- tables/advanced-filters | Câu điều kiện nâng cao | Ghép tối đa 10 điều kiện và/hoặc dạng câu tự nhiên trong nút Bộ lọc.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Cấu hình PostgreSQL hoặc MySQL và đánh chỉ mục tìm kiếm tiếng Việt không dấu.
- tables/columns | Các loại cột | Xem lại sáu loại cột và hai cờ `.searchable()` / `.sortable()`.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Đối chiếu chi tiết quy tắc kiểm tham số của `_rows` và `_options`.
:::
