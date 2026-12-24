---
title: TextColumn
navTitle: TextColumn
groupTitle: Cột bảng
description: Cột văn bản đa năng trong Rust hỗ trợ tìm kiếm không dấu, sắp xếp, dòng phụ description, chữ đơn cách, nút sao chép, liên kết url/download và tiêu đề quan hệ belongs_to.
order: 50.1
---

`TextColumn` chiếu bất kỳ cột model nào thành văn bản thuần (không bao giờ chèn HTML thô), đồng thời hỗ trợ dòng phụ `.description(..)`, chữ đơn cách `.mono()`, nút sao chép nhanh `.copyable()` và cột quan hệ `.belongs_to(..)` (hoặc `.relationship(..)`) có sắp xếp và tìm kiếm không dấu qua phạm vi của resource đích.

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

Đưa cột vào phạm vi tìm kiếm `?q=` (bỏ dấu tiếng Việt tự động trên SQLite, PostgreSQL và MySQL / MariaDB). Hỗ trợ cả cột trực tiếp của model lẫn cột quan hệ `.belongs_to(..)` trỏ tới cột chuỗi trên resource đích.

```rust check="TextColumn,make,searchable"
TextColumn::make(Product::name).searchable()
```

### `sortable` {#sortable}

Cho phép sắp xếp tăng/giảm qua `?sort=<cột>&dir=asc|desc` (luôn kèm khoá chính làm tiêu chí phụ; cột quan hệ `.belongs_to(..)` luôn xếp các dòng rỗng hoặc ngoài phạm vi xuống cuối danh sách trên cả ba hệ CSDL).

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

### `belongs_to` và `relationship` {#relationship}

Đổi khoá ngoại sang cột tiêu đề của model đích bằng `.belongs_to(..)` (hoặc bí danh `.relationship(..)`), đồng thời cho phép nối `.sortable()` và `.searchable()` ngay trên cột quan hệ:

{{snippet:order-table-columns}}

- **Tôn trọng phạm vi `TargetResource` và không nhân bản dòng:** cả điều kiện tìm kiếm không dấu `fk IN (SELECT ...)` lẫn biểu thức sắp xếp scalar subquery (`NULLS LAST`, kèm khoá chính bảng chính làm tiêu chí phụ) đều chạy qua `TargetResource::can_view_any(user)` và `TargetResource::query(user)` (tự loại bản ghi đã xoá mềm khi resource đích bật xoá mềm). Bản ghi liên quan ngoài phạm vi hoặc đã xoá mềm không bao giờ khớp `?q=` và được xếp như giá trị `NULL`.
- **Chống dò tên qua kênh phụ:** khi `!TargetResource::can_view_any(user)`, `_schema` tự hạ `sortable: false` và `searchable: false` trên cột đó, còn `_rows`, `_relations` và `_export` bỏ qua cột này khi thực thi `?q=` và `?sort=` (rơi về `default_sort` / khoá chính thay vì trả `403`).

### `hide_below` {#hide-below}

Ẩn cột dưới điểm ngắt `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`) hoặc `Breakpoint::Xl` (`1280 px`).

```rust check="TextColumn,Breakpoint,make,hide_below"
TextColumn::make(Product::sku).hide_below(Breakpoint::Md)
```

### `month` {#month}

Dùng cho cột chữ lưu tháng dạng `2026-11`. Ô hiện `11/2026` ở tiếng Việt và `Nov 2026` ở tiếng Anh, còn sắp xếp và xuất CSV giữ giá trị gốc. `MonthFilter` thêm bộ chọn tháng cho cùng cột đó, gửi lên dạng `?filter[<cột>]=2026-11`:

```rust check="Table,TextColumn,month,sortable,MonthFilter,make,label"
Table::new()
    .column(TextColumn::make(Payslip::month).label("Tháng").month().sortable())
    .filter(MonthFilter::make(Payslip::month).label("Tháng"))
```

`.month()` không dùng chung với `.relationship(..)`, `.editable()` hay `.mask*(..)`; `Panel::check()` sẽ từ chối.

### `limit` {#limit}

Cắt ngắn hiển thị ô ở tối đa `n` ký tự (`1..=500`, `Panel::check` dừng khởi động nếu ngoài khoảng này) kèm tooltip xem đủ nội dung khi rê chuột hoặc focus. Máy chủ luôn giữ nguyên toàn bộ văn bản trong `_rows`, `TableWidget` và xuất CSV.

{{snippet:order-note-limit}}

### `lines` {#lines}

Cho cột phải đọc được cả nội dung, như nội dung chuyển khoản: từ bề rộng `md` trở lên chữ xuống dòng theo từ, tối đa `2` tới `4` dòng, quá thì kết thúc bằng "…" và rê chuột, chạm hoặc focus sẽ thấy đủ. Không khai thì cột chữ giữ một dòng. Ở điện thoại, thẻ của dòng luôn hiện đủ. `Panel::check` dừng khởi động khi `.lines(n)` ngoài khoảng này.

```rust check="TextColumn,make,label,lines"
TextColumn::make(Payment::content).label("Nội dung").lines(2)
```

### `min_width` {#min-width}

Giữ phần chữ của cột rộng ít nhất chừng đó px (`80` tới `600`), không kể ô icon hay ảnh đứng trước. Dòng mô tả dài (`description`), như email dưới tên, không tự làm cột rộng ra: hãy khai bề rộng mà dòng đó cần. Thẻ của dòng ở điện thoại bỏ qua giá trị này. `Panel::check` dừng khởi động khi `.min_width(px)` ngoài khoảng này.

```rust check="TextColumn,make,description,min_width"
TextColumn::make(Member::name).description(Member::email).min_width(280)
```

### `url` và `download` {#url}

Biến giá trị ô thành thẻ `<a href>` thường đi thẳng qua trình duyệt (không qua router SPA, kể cả đường dẫn có `_` như `/admin/_files/...`). Thêm `.download()` để đặt thuộc tính `download` và biểu tượng tải xuống (`Panel::check` chặn gọi `.download()` mà không có `.url(..)`). Hoạt động thống nhất trên `_rows`, bảng quan hệ và `TableWidget` thông qua `Row._urls`; xuất CSV vẫn chỉ xuất văn bản thuần, không xuất URL.

{{snippet:order-code-link}}

**Luật URL an toàn** (máy chủ kiểm trước khi gửi và bộ hiển thị kiểm lại):

- phải bắt đầu bằng `/` và ký tự thứ hai không phải `/` (chặn `//host`, `http://`, `javascript:`);
- không chứa `\`, khoảng trắng hay ký tự điều khiển;
- dài tối đa `2048` ký tự.

URL sai luật hoặc closure trả `None` sẽ bị bỏ khỏi `_urls` (ô vẽ chữ thường như cũ) và máy chủ ghi `warn` tối đa một lần cho mỗi cột trong một request.

### `external_url` {#external-url}

Đi cùng `.url(..)` để mở trang của nơi khác: giá trị thành liên kết mở thẻ mới (`rel="noopener noreferrer"`), có biểu tượng nhỏ và chữ cho người dùng trình đọc màn hình báo là mở ra ngoài. Địa chỉ dài được rút gọn, rê chuột vào thì thấy đủ.

```rust check="TextColumn,make,label,url,external_url"
TextColumn::make(Post::link)
    .label("Bài viết")
    .url(|post: &Post| Some(post.link.clone()))
    .external_url()
```

- Chỉ nhận địa chỉ `https://` đầy đủ. `.external_url_with_http()` nhận thêm `http://`.
- `javascript:`, `data:`, đường dẫn trong ứng dụng, địa chỉ hỏng hoặc có tên người dùng, mật khẩu thì hiện chữ thường. Máy chủ ghi nhật ký tên cột và luật, mỗi lượt gọi một lần, không ghi địa chỉ vì có thể chứa mật khẩu. Trình duyệt kiểm lại lần nữa.
- `.external_url()` thay cho `.download()`, và ứng dụng không khởi động nếu thiếu `.url(..)`. Tệp CSV vẫn giữ nguyên chữ đầy đủ của ô.

### `editable` {#editable}

Bật sửa trực tiếp trong ô bằng `Popover` điều khiển (gửi `PATCH {path}/_records/{resource}/{key}/_cell`). Cột không được gắn `.belongs_to(..)` hay `.url(..)`, và phải có một `TextInput` cùng tên không khoá tĩnh trong `Resource::form()` để kế thừa `required`, `max_length`, `disabled_when` / `visible_when` và luật `UpdateInput`.

```rust check="TextColumn,make,label,editable"
TextColumn::make(Product::name).label("Sản phẩm").editable()
```

### `note` {#note}

Hiện một chữ phụ ngắn dưới mỗi ô, tính theo từng bản ghi. `today` là ngày hôm nay theo múi giờ của panel, nên "còn 3 ngày" đúng với người dùng. Trả `None` thì không hiện gì. Mọi loại cột đều có `note`; tệp CSV không xuất chữ này.

```rust check="DateColumn,make,note,CellNote,Color,Danger"
DateColumn::make(Order::due_on).note(|order: &Order, today| {
    (order.due_on < today).then(|| CellNote::new("Quá hạn").color(Color::Danger))
})
```

### `description_related` {#description-related}

Lấy tên của một bản ghi `belongs_to` khác làm dòng hai. Tên nạp bằng một truy vấn cho cả trang. Người không được xem resource đó thì dòng hai để trống.

```rust check="TextColumn,make,relationship,description_related"
TextColumn::make(Order::customer_id)
    .relationship(Customer::name)
    .description_related(Order::company_id, Company::name)
```

### `tile` {#tile}

Đặt một ô icon trước mỗi ô, chỉ ở cột đầu của bảng. `Hue` để phân biệt loại; trạng thái thì dùng nhãn.

```rust check="TextColumn,make,tile,Icon,Hue,Cube,Blue"
TextColumn::make(Product::name).tile(|_: &Product, _| Some((Icon::Cube, Hue::Blue)))
```

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok"
let rows = app.get("/admin/_rows/products?q=banh&sort=name&dir=asc").acting_as(&admin).await;
rows.assert_ok();
```

:::cards
- tables/inline-editing | Sửa trực tiếp trong ô | Cơ chế `Popover`, `row._can.editable_columns` và bảo mật `PATCH /_cell`.
- forms/text-input | TextInput | Ô nhập chữ một dòng trên biểu mẫu tạo và sửa.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Cơ chế tìm tiếng Việt không dấu và danh sách trắng `sort`.
:::
