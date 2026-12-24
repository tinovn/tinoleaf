---
title: TextColumn
navTitle: TextColumn
groupTitle: Cột bảng
description: Cột văn bản đa năng trong Go hỗ trợ tìm kiếm không dấu, sắp xếp, dòng phụ Description, chữ đơn cách, nút sao chép, liên kết URL/Download và tiêu đề quan hệ belongs_to.
order: 50.1
---

`tinoleaf.NewTextColumn` chiếu bất kỳ trường struct nào thành văn bản thuần, hỗ trợ dòng phụ `.Description(&p.Other)`, chữ đơn cách `.Mono()`, nút sao chép `.Copyable()`, liên kết `.URL(..)` / `.Download()`, và cột quan hệ `tinoleaf.BelongsTo(..)` (hoặc `.BelongsTo(..)` / `.Relationship(..)`) có sắp xếp và tìm kiếm không dấu qua phạm vi của resource đích.

:::showcase column-text

## Cách dùng {#cach-dung}

```go check="NewTable,NewTextColumn,Column,Label,Searchable,Sortable,Mono,Copyable,Relationship,HideBelow,BreakpointMd"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm").Searchable().Sortable()).
	Column(
		tinoleaf.NewTextColumn(&p.SKU).
			Label("SKU").
			Mono().
			Copyable().
			Searchable().
			Sortable().
			HideBelow(schema.BreakpointMd),
	).
	Column(
		tinoleaf.NewTextColumn(&p.CategoryID).
			Label("Danh mục").
			Relationship(func(c *models.Category) *string { return &c.Name }).
			HideBelow(schema.BreakpointMd),
	)
```

## Các tuỳ chọn {#tuy-chon}

### `NewTextColumn` {#new-text-column}

Khởi tạo cột chữ từ con trỏ trường trên bản ghi mẫu `p`.

```go check="NewTextColumn"
tinoleaf.NewTextColumn(&p.Name)
```

### `Label` {#label}

Đặt tiêu đề cột trên đầu bảng và nhãn thẻ trên màn hình di động.

```go check="NewTextColumn,Label"
tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm")
```

### `Searchable` {#searchable}

Đưa cột vào phạm vi tìm kiếm `?q=` (bỏ dấu tiếng Việt trên SQLite qua `go/sqlitefold`, PostgreSQL và MySQL / MariaDB). Hỗ trợ cả cột trực tiếp của model lẫn cột quan hệ `BelongsTo` trỏ tới trường chuỗi (`string` / `*string`) trên resource đích.

```go check="NewTextColumn,Searchable"
tinoleaf.NewTextColumn(&p.Name).Searchable()
```

### `Sortable` {#sortable}

Cho phép sắp xếp qua `?sort=<cột>&dir=asc|desc` kèm khoá chính làm thứ tự phụ (với cột `BelongsTo`, các dòng rỗng hoặc ngoài phạm vi luôn nằm cuối danh sách `NULLS LAST` đồng nhất trên cả ba hệ CSDL).

```go check="NewTextColumn,Sortable"
tinoleaf.NewTextColumn(&p.Name).Sortable()
```

### `Description` {#description}

Chiếu thêm một trường thứ hai trên cùng model để vẽ làm dòng phụ bên dưới dòng chính.

```go check="NewTextColumn,Description"
tinoleaf.NewTextColumn(&c.Name).Description(&c.Email)
```

### `Mono` {#mono}

Hiển thị giá trị bằng phông chữ đơn cách `JetBrains Mono`.

```go check="NewTextColumn,Mono"
tinoleaf.NewTextColumn(&p.SKU).Mono()
```

### `Copyable` {#copyable}

Thêm nút sao chép nhanh bên cạnh giá trị trong ô.

```go check="NewTextColumn,Copyable"
tinoleaf.NewTextColumn(&p.SKU).Copyable()
```

### `BelongsTo` và `Relationship` {#relationship}

Đổi khoá ngoại sang trường tiêu đề của model đích bằng hàm generic `tinoleaf.BelongsTo(col, title)` (hoặc phương thức `.BelongsTo(..)` / `.Relationship(..)`), đồng thời cho phép nối `.Sortable()` và `.Searchable()` ngay trên cột quan hệ:

{{go-snippet:order-table-columns}}

- **Tôn trọng phạm vi `TargetResource` và không nhân bản dòng:** cả điều kiện tìm kiếm không dấu `fk IN (SELECT ...)` lẫn biểu thức sắp xếp scalar subquery (`NULLS LAST`, kèm khoá chính bảng chính làm thứ tự phụ) đều chạy qua `CanViewAny` và `Query(ctx, user)` của resource đích (tự lọc `deleted_at IS NULL` khi resource đích dùng xoá mềm). Bản ghi liên quan ngoài phạm vi hoặc đã xoá mềm không bao giờ khớp `?q=` và được xếp như giá trị `NULL`.
- **Chống dò tên qua kênh phụ:** khi `!targetRes.CanViewAny(ctx, user)`, `_schema` tự hạ `sortable: false` và `searchable: false` trên cột đó, còn `_rows`, `_relations` và `_export` bỏ qua cột này khi thực thi `?q=` và `?sort=` (rơi về `DefaultSort` / khoá chính thay vì trả `403`).

### `HideBelow` {#hide-below}

Ẩn cột dưới điểm ngắt `schema.BreakpointMd` (`768 px`), `schema.BreakpointLg` (`1024 px`) hoặc `schema.BreakpointXl` (`1280 px`).

```go check="NewTextColumn,HideBelow,BreakpointMd"
tinoleaf.NewTextColumn(&p.SKU).HideBelow(schema.BreakpointMd)
```

### `Limit` {#limit}

Cắt ngắn hiển thị ô ở tối đa `n` ký tự (`1..=500`, `tinoleaf.New` dừng khởi động nếu ngoài khoảng này) kèm tooltip xem đủ nội dung khi rê chuột hoặc focus. Máy chủ luôn giữ nguyên toàn bộ văn bản trong `_rows`, `TableWidget` và xuất CSV.

{{go-snippet:order-note-limit}}

### `Lines` {#lines}

Cho cột phải đọc được cả nội dung, như nội dung chuyển khoản: từ bề rộng `md` trở lên chữ xuống dòng theo từ, tối đa `2` tới `4` dòng, quá thì kết thúc bằng "…" và rê chuột, chạm hoặc focus sẽ thấy đủ. Không khai thì cột chữ giữ một dòng. Ở điện thoại, thẻ của dòng luôn hiện đủ. `tinoleaf.New` dừng khởi động khi `.Lines(n)` ngoài khoảng này.

```go check="NewTextColumn,Label,Lines"
tinoleaf.NewTextColumn(&p.Content).Label("Nội dung").Lines(2)
```

### `MinWidth` {#min-width}

Giữ phần chữ của cột rộng ít nhất chừng đó px (`80` tới `600`), không kể ô icon hay ảnh đứng trước. Dòng mô tả dài (`Description`), như email dưới tên, không tự làm cột rộng ra: hãy khai bề rộng mà dòng đó cần. Thẻ của dòng ở điện thoại bỏ qua giá trị này. `tinoleaf.New` dừng khởi động khi `.MinWidth(px)` ngoài khoảng này.

```go check="NewTextColumn,Description,MinWidth"
tinoleaf.NewTextColumn(&m.Name).Description(&m.Email).MinWidth(280)
```

### `URL` và `Download` {#url-download}

Gắn liên kết cho từng ô bằng `.URL(func(*M) string)` (trả chuỗi rỗng `""` để bỏ liên kết ở dòng đó), áp dụng đồng nhất cho `_rows`, bảng của `RelationManager` và `TableWidget`. Gọi thêm `.Download()` để đánh dấu `link: "download"` (bộ hiển thị vẽ thẻ `<a href download>` và biểu tượng tải xuống). Bộ hiển thị luôn vẽ thẻ `<a href>` thường đi thẳng không qua router SPA để đường tải tệp hay đường có tiền tố `_` hoạt động tự nhiên.

{{go-snippet:order-code-link}}

- **Luật URL:** chuỗi phải bắt đầu bằng `/`, ký tự thứ hai không phải `/` (chặn `//evil`), không chứa `\`, không chứa khoảng trắng hay ký tự điều khiển, và dài tối đa `2048` ký tự. URL sai luật bị máy chủ bỏ khỏi `_urls` (ghi `warn` tối đa một lần cho mỗi cột trong một request) và bộ hiển thị kiểm lại trước khi vẽ.
- **Kiểm lúc khởi động:** gọi `.Download()` mà không có `.URL(..)` hoặc truyền sai kiểu model `*M` sẽ dừng khởi động.
- **Xuất CSV:** luôn chỉ xuất giá trị văn bản của ô như cũ, không xuất URL.

### `ExternalURL` {#external-url}

Đi cùng `.URL(..)` để mở trang của nơi khác: giá trị thành liên kết mở thẻ mới (`rel="noopener noreferrer"`), có biểu tượng nhỏ và chữ cho người dùng trình đọc màn hình báo là mở ra ngoài. Địa chỉ dài được rút gọn, rê chuột vào thì thấy đủ.

```go check="TextColumn,Label,URL,ExternalURL"
tinoleaf.NewTextColumn(&p.Link).
	Label("Bài viết").
	URL(func(p *Post) string { return p.Link }).
	ExternalURL()
```

- Chỉ nhận địa chỉ `https://` đầy đủ. `.ExternalURLWithHTTP()` nhận thêm `http://`.
- `javascript:`, `data:`, đường dẫn trong ứng dụng, địa chỉ hỏng hoặc có tên người dùng, mật khẩu thì hiện chữ thường. Máy chủ ghi nhật ký tên cột và luật, mỗi lượt gọi một lần, không ghi địa chỉ vì có thể chứa mật khẩu. Trình duyệt kiểm lại lần nữa.
- `.ExternalURL()` thay cho `.Download()`, và ứng dụng không khởi động nếu thiếu `.URL(..)`. Tệp CSV vẫn giữ nguyên chữ đầy đủ của ô.

### `Editable` {#editable}

Bật sửa trực tiếp trong ô bằng `Popover` điều khiển (gửi `PATCH {path}/_records/{resource}/{key}/_cell`). Cột không được dùng `BelongsTo` hay `.URL(..)`, và phải có một `TextInput` cùng tên không khoá tĩnh trong `Resource.Form` để kế thừa `Required`, `MaxLength`, `DisabledWhen` / `VisibleWhen` và luật `Update`.

```go check="NewTextColumn,Label,Editable"
tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm").Editable()
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/products?q=banh&sort=name&dir=asc").
	AssertOK()
```

:::cards
- tables/inline-editing | Sửa trực tiếp trong ô | Cơ chế `Popover`, `row._can.editable_columns` và bảo mật `PATCH /_cell`.
- forms/text-input | TextInput | Ô nhập chữ một dòng trên biểu mẫu Go.
- tables/sqlitefold | Gói sqlitefold và fold | Cơ chế hàm SQL `tinoleaf_fold` tìm tiếng Việt không dấu.
:::
