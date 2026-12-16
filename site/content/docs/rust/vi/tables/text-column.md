---
title: TextColumn
navTitle: TextColumn
groupTitle: Cột bảng
description: Cột văn bản đa năng trong Rust hỗ trợ tìm kiếm không dấu, sắp xếp, dòng phụ description, chữ đơn cách, nút sao chép, liên kết url/download và tiêu đề quan hệ belongs_to.
order: 50.1
---

`TextColumn` chiếu bất kỳ cột model nào thành văn bản thuần (không bao giờ chèn HTML thô), đồng thời hỗ trợ dòng phụ `.description(..)`, chữ đơn cách `.mono()`, nút sao chép nhanh `.copyable()` và nạp tiêu đề quan hệ `.relationship(..)` qua phạm vi của resource đích.

:::showcase column-text

## Cách dùng {#cach-dung}

```rust check="Table,TextColumn,Breakpoint,make,label,searchable,sortable,mono,copyable,relationship,hide_below"
Table::new()
    .column(TextColumn::make(Product::name).label("Sản phẩm").searchable().sortable())
    .column(
        TextColumn::make(Product::sku)
            .label("SKU")
            .mono()
            .copyable()
            .searchable()
            .sortable()
            .hide_below(Breakpoint::Md),
    )
    .column(
        TextColumn::make(Product::category_id)
            .label("Danh mục")
            .relationship(Category::name)
            .hide_below(Breakpoint::Md),
    )
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo cột chữ gắn với một cột có kiểu của model `M`.

```rust check="TextColumn,make"
TextColumn::make(Product::name)
```

### `label` {#label}

Đặt tiêu đề cột trên đầu bảng và nhãn thẻ trên màn hình hẹp.

```rust check="TextColumn,make,label"
TextColumn::make(Product::name).label("Sản phẩm")
```

### `searchable` {#searchable}

Đưa cột vào phạm vi tìm kiếm `?q=` (bỏ dấu tiếng Việt tự động trên SQLite, PostgreSQL và MySQL / MariaDB). Không áp dụng cho cột gắn `.relationship(..)`.

```rust check="TextColumn,make,searchable"
TextColumn::make(Product::name).searchable()
```

### `sortable` {#sortable}

Cho phép sắp xếp tăng/giảm qua `?sort=<cột>&dir=asc|desc` (luôn kèm khoá chính làm tiêu chí phụ). Không áp dụng cho cột gắn `.relationship(..)`.

```rust check="TextColumn,make,sortable"
TextColumn::make(Product::name).sortable()
```

### `description` {#description}

Chiếu thêm một cột thứ hai của cùng model để vẽ thành dòng chữ nhỏ nằm dưới dòng chính của ô.

```rust check="TextColumn,make,description"
TextColumn::make(Customer::name).description(Customer::email)
```

### `mono` {#mono}

Hiển thị giá trị bằng phông chữ đơn cách `JetBrains Mono`.

```rust check="TextColumn,make,mono"
TextColumn::make(Product::sku).mono()
```

### `copyable` {#copyable}

Thêm nút sao chép nhanh bên cạnh giá trị ô kèm nhãn trợ năng rõ nghĩa.

```rust check="TextColumn,make,copyable"
TextColumn::make(Product::sku).copyable()
```

### `relationship` {#relationship}

Đổi khoá ngoại sang cột tiêu đề của model đích, truy vấn qua `TargetResource::query(user)` và `can_view_any` (ô trả rỗng nếu người dùng không có quyền liệt kê resource đích).

```rust check="TextColumn,make,relationship"
TextColumn::make(Product::category_id).relationship(Category::name)
```

### `hide_below` {#hide-below}

Ẩn cột dưới điểm ngắt `Breakpoint::Md` (`768 px`) hoặc `Breakpoint::Lg` (`1024 px`).

```rust check="TextColumn,Breakpoint,make,hide_below"
TextColumn::make(Product::sku).hide_below(Breakpoint::Md)
```

### `limit` {#limit}

Cắt ngắn hiển thị ô ở tối đa `n` ký tự (`1..=500`, `Panel::check` dừng khởi động nếu ngoài khoảng này) kèm tooltip xem đủ nội dung khi rê chuột hoặc focus. Máy chủ luôn giữ nguyên toàn bộ văn bản trong `_rows`, `TableWidget` và xuất CSV.

{{snippet:order-note-limit}}

### `url` và `download` {#url}

Biến giá trị ô thành thẻ `<a href>` thường đi thẳng qua trình duyệt (không qua router SPA, kể cả đường dẫn có `_` như `/admin/_files/...`). Thêm `.download()` để đặt thuộc tính `download` và biểu tượng tải xuống (`Panel::check` chặn gọi `.download()` mà không có `.url(..)`). Hoạt động thống nhất trên `_rows`, bảng quan hệ và `TableWidget` thông qua `Row._urls`; xuất CSV vẫn chỉ xuất văn bản thuần, không xuất URL.

{{snippet:order-code-link}}

**Luật URL an toàn** (máy chủ kiểm trước khi gửi và bộ hiển thị kiểm lại):

- phải bắt đầu bằng `/` và ký tự thứ hai không phải `/` (chặn `//host`, `http://`, `javascript:`);
- không chứa `\`, khoảng trắng hay ký tự điều khiển;
- dài tối đa `2048` ký tự.

URL sai luật hoặc closure trả `None` sẽ bị bỏ khỏi `_urls` (ô vẽ chữ thường như cũ) và máy chủ ghi `warn` tối đa một lần cho mỗi cột trong một request.

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok"
let rows = app.get("/admin/_rows/products?q=banh&sort=name&dir=asc").acting_as(&admin).await;
rows.assert_ok();
```

:::cards
- forms/text-input | TextInput | Ô nhập chữ một dòng trên biểu mẫu tạo và sửa.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Cơ chế tìm tiếng Việt không dấu và danh sách trắng `sort`.
:::
