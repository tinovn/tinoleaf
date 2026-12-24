---
title: TextColumn
navTitle: TextColumn
groupTitle: Cột bảng
description: Cột văn bản đa năng trong PHP hỗ trợ tìm kiếm không dấu, sắp xếp, dòng phụ description, chữ đơn cách, nút sao chép, liên kết url/download và tiêu đề quan hệ belongs_to.
order: 50.1
---

`TextColumn::make($column)` chiếu bất kỳ cột nào của model Eloquent thành văn bản thuần, hỗ trợ dòng phụ `->description($otherColumn)`, chữ đơn cách `->mono()`, nút sao chép `->copyable()`, cắt ngắn `->limit($chars)`, liên kết `->url(..)` / `->download()`, và cột quan hệ `->belongsTo(..)` (hoặc `->relationship(..)`) có sắp xếp và tìm kiếm không dấu qua phạm vi của resource đích.

:::showcase column-text

## Cách dùng {#cach-dung}

```php check="Table,TextColumn,column,label,searchable,sortable,mono,copyable,relationship,hideBelow,Breakpoint"
Table::make()
    ->column(TextColumn::make('name')->label('Sản phẩm')->searchable()->sortable())
    ->column(
        TextColumn::make('sku')
            ->label('SKU')
            ->mono()
            ->copyable()
            ->searchable()
            ->sortable()
            ->hideBelow(Breakpoint::Md),
    )
    ->column(
        TextColumn::make('category_id')
            ->label('Danh mục')
            ->relationship(Category::class, 'name')
            ->hideBelow(Breakpoint::Md),
    );
```

## Các tuỳ chọn {#tuy-chon}

### `TextColumn::make` {#make}

Khởi tạo cột chữ từ tên cột trên model.

```php check="TextColumn"
TextColumn::make('name');
```

### `label` {#label}

Đặt tiêu đề cột trên đầu bảng và nhãn thẻ trên màn hình di động.

```php check="TextColumn,label"
TextColumn::make('name')->label('Sản phẩm');
```

### `searchable` {#searchable}

Đưa cột vào phạm vi tìm kiếm `?q=` (bỏ dấu tiếng Việt trên SQLite qua `Tinoleaf\Search\SqliteFold`, PostgreSQL và MySQL / MariaDB). Hỗ trợ cả cột trực tiếp của model lẫn cột quan hệ `->belongsTo(..)` trỏ tới cột văn bản trên resource đích.

```php check="TextColumn,searchable"
TextColumn::make('name')->searchable();
```

### `sortable` {#sortable}

Cho phép sắp xếp qua `?sort=<cột>&dir=asc|desc` kèm khoá chính làm thứ tự phụ (với cột `->belongsTo(..)`, các dòng rỗng hoặc ngoài phạm vi luôn nằm cuối danh sách `NULLS LAST` đồng nhất trên cả ba hệ CSDL).

```php check="TextColumn,sortable"
TextColumn::make('name')->sortable();
```

### `description` {#description}

Chiếu thêm một cột thứ hai trên cùng model để vẽ làm dòng phụ bên dưới dòng chính.

```php check="TextColumn,description"
TextColumn::make('name')->description('email');
```

### `mono` {#mono}

Hiển thị giá trị bằng phông chữ đơn cách `JetBrains Mono`.

```php check="TextColumn,mono"
TextColumn::make('sku')->mono();
```

### `copyable` {#copyable}

Thêm nút sao chép nhanh bên cạnh giá trị trong ô.

```php check="TextColumn,copyable"
TextColumn::make('sku')->copyable();
```

### `belongsTo` và `relationship` {#relationship}

Đổi khoá ngoại sang cột tiêu đề của model đích qua `->belongsTo($modelOrRelation, $titleColumn = 'name')` (hoặc bí danh `->relationship(..)`), đồng thời cho phép nối `->sortable()` và `->searchable()` ngay trên cột quan hệ:

{{php-snippet:order-table-columns}}

- **Tôn trọng phạm vi `TargetResource` và không nhân bản dòng:** cả điều kiện tìm kiếm không dấu `fk IN (SELECT ...)` lẫn biểu thức sắp xếp scalar subquery (`NULLS LAST`, kèm khoá chính bảng chính làm thứ tự phụ) đều chạy qua `Policy::viewAny` và `TargetResource::query($user)` (tự loại bản ghi đã xoá mềm khi model đích dùng `SoftDeletes`). Bản ghi liên quan ngoài phạm vi hoặc nằm trong thùng rác không bao giờ khớp `?q=` và được xếp như giá trị `NULL`.
- **Chống dò tên qua kênh phụ:** khi người dùng không có quyền `viewAny` trên resource đích, `_schema` tự hạ `sortable: false` và `searchable: false` trên cột đó, còn `_rows`, `_relations` và `_export` bỏ qua cột này khi thực thi `?q=` và `?sort=` (rơi về `defaultSort` / khoá chính thay vì trả `403`).

### `hideBelow` {#hide-below}

Ẩn cột dưới điểm ngắt `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`) hoặc `Breakpoint::Xl` (`1280 px`).

```php check="TextColumn,hideBelow,Breakpoint"
TextColumn::make('sku')->hideBelow(Breakpoint::Md);
```

### `limit` {#limit}

Cắt ngắn hiển thị ô ở tối đa `$chars` ký tự (`1..500`, `Panel::check()` dừng khởi động nếu ngoài khoảng này) kèm tooltip xem đủ nội dung khi rê chuột hoặc focus. Máy chủ luôn giữ nguyên toàn bộ văn bản trong `_rows`, `TableWidget` và xuất CSV.

{{php-snippet:order-note-limit}}

### `lines` {#lines}

Cho cột phải đọc được cả nội dung, như nội dung chuyển khoản: từ bề rộng `md` trở lên chữ xuống dòng theo từ, tối đa `2` tới `4` dòng, quá thì kết thúc bằng "…" và rê chuột, chạm hoặc focus sẽ thấy đủ. Không khai thì cột chữ giữ một dòng. Ở điện thoại, thẻ của dòng luôn hiện đủ. `Panel::check()` dừng khởi động khi `->lines($n)` ngoài khoảng này.

```php check="TextColumn,make,label,lines"
TextColumn::make('content')->label('Nội dung')->lines(2)
```

### `minWidth` {#min-width}

Giữ phần chữ của cột rộng ít nhất chừng đó px (`80` tới `600`), không kể ô icon hay ảnh đứng trước. Dòng mô tả dài (`description`), như email dưới tên, không tự làm cột rộng ra: hãy khai bề rộng mà dòng đó cần. Thẻ của dòng ở điện thoại bỏ qua giá trị này. `Panel::check()` dừng khởi động khi `->minWidth($px)` ngoài khoảng này.

```php check="TextColumn,make,description,minWidth"
TextColumn::make('name')->description('email')->minWidth(280)
```

### `url` và `download` {#url-download}

Gắn liên kết cho từng ô bằng `->url(fn (Model $record): ?string)` (trả `''` hoặc `null` để bỏ liên kết ở dòng đó), áp dụng đồng nhất cho `_rows`, bảng của `RelationManager` và `TableWidget`. Gọi thêm `->download()` để đánh dấu `link: "download"` (bộ hiển thị vẽ thẻ `<a href download>` và biểu tượng tải xuống). Bộ hiển thị luôn vẽ thẻ `<a href>` thường đi thẳng không qua router SPA để đường tải tệp hay đường có tiền tố `_` hoạt động tự nhiên.

{{php-snippet:order-code-link}}

- **Luật URL:** chuỗi phải bắt đầu bằng `/`, ký tự thứ hai không phải `/` (chặn `//evil`), không chứa `\`, không chứa khoảng trắng hay ký tự điều khiển, và dài tối đa `2048` ký tự. URL sai luật bị máy chủ bỏ khỏi `_urls` (ghi `warn` tối đa một lần cho mỗi cột trong một request) và bộ hiển thị kiểm lại trước khi vẽ.
- **Kiểm lúc khởi động:** gọi `->download()` mà không có `->url(..)` sẽ dừng khởi động tại `Panel::check()`.
- **Xuất CSV:** luôn chỉ xuất giá trị văn bản của ô như cũ, không xuất URL.

### `externalUrl` {#external-url}

Đi cùng `->url(..)` để mở trang của nơi khác: giá trị thành liên kết mở thẻ mới (`rel="noopener noreferrer"`), có biểu tượng nhỏ và chữ cho người dùng trình đọc màn hình báo là mở ra ngoài. Địa chỉ dài được rút gọn, rê chuột vào thì thấy đủ.

```php check="TextColumn,label,url,externalUrl"
TextColumn::make('link')
    ->label('Bài viết')
    ->url(fn (Post $post): string => $post->link)
    ->externalUrl();
```

- Chỉ nhận địa chỉ `https://` đầy đủ. `->externalUrlWithHttp()` nhận thêm `http://`.
- `javascript:`, `data:`, đường dẫn trong ứng dụng, địa chỉ hỏng hoặc có tên người dùng, mật khẩu thì hiện chữ thường. Máy chủ ghi nhật ký tên cột và luật, mỗi lượt gọi một lần, không ghi địa chỉ vì có thể chứa mật khẩu. Trình duyệt kiểm lại lần nữa.
- `->externalUrl()` thay cho `->download()`, và ứng dụng không khởi động nếu thiếu `->url(..)`. Tệp CSV vẫn giữ nguyên chữ đầy đủ của ô.

### `editable` {#editable}

Bật sửa trực tiếp trong ô bằng `Popover` điều khiển (gửi `PATCH {path}/_records/{resource}/{key}/_cell`). Cột không được gắn `->belongsTo(..)` hay `->url(..)`, và phải có một `TextInput` cùng tên không khoá tĩnh trong `Resource::form()` để kế thừa `required`, `maxLength`, `disabledWhen` / `visibleWhen` và luật `Resource::rules($record)`.

```php check="TextColumn,label,editable"
TextColumn::make('name')->label('Sản phẩm')->editable();
```

## Kiểm thử {#kiem-thu}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/products?q=banh&sort=name&dir=asc')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- tables/inline-editing | Sửa trực tiếp trong ô | Cơ chế `Popover`, `row._can.editable_columns` và bảo mật `PATCH /_cell`.
- forms/text-input | TextInput | Ô nhập chữ một dòng trên biểu mẫu PHP.
- tables/sqlitefold | Lớp SqliteFold và Fold | Cơ chế hàm SQL `tinoleaf_fold` tìm tiếng Việt không dấu.
:::
