---
title: TextColumn
navTitle: TextColumn
groupTitle: Cột bảng
description: Cột văn bản đa năng trong PHP hỗ trợ tìm kiếm không dấu, sắp xếp, dòng phụ description, chữ đơn cách, nút sao chép, liên kết url/download và tiêu đề quan hệ belongs_to.
order: 50.1
---

`TextColumn::make($column)` chiếu bất kỳ cột nào của model Eloquent thành văn bản thuần, hỗ trợ dòng phụ `->description($otherColumn)`, chữ đơn cách `->mono()`, nút sao chép `->copyable()`, cắt ngắn `->limit($chars)`, liên kết `->url(..)` / `->download()`, và nạp tiêu đề quan hệ `->relationship(..)` qua phạm vi của resource đích.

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

Đưa cột vào phạm vi tìm kiếm `?q=` (bỏ dấu tiếng Việt trên SQLite qua `Tinoleaf\Search\SqliteFold`, PostgreSQL và MySQL / MariaDB). Không dùng trên cột gắn `->relationship(..)`.

```php check="TextColumn,searchable"
TextColumn::make('name')->searchable();
```

### `sortable` {#sortable}

Cho phép sắp xếp qua `?sort=<cột>&dir=asc|desc` kèm khoá chính làm thứ tự phụ. Không dùng trên cột gắn `->relationship(..)`.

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

### `relationship` {#relationship}

Đổi khoá ngoại sang cột tiêu đề của model đích qua `->relationship($modelOrRelation, $titleColumn = 'name')`, truy vấn qua `query($user)` và `Policy::viewAny` của resource đích.

```php check="TextColumn,relationship"
TextColumn::make('category_id')->relationship(Category::class, 'name');
```

### `hideBelow` {#hide-below}

Ẩn cột dưới điểm ngắt `Breakpoint::Md` (`768 px`) hoặc `Breakpoint::Lg` (`1024 px`).

```php check="TextColumn,hideBelow,Breakpoint"
TextColumn::make('sku')->hideBelow(Breakpoint::Md);
```

### `limit` {#limit}

Cắt ngắn hiển thị ô ở tối đa `$chars` ký tự (`1..500`, `Panel::check()` dừng khởi động nếu ngoài khoảng này) kèm tooltip xem đủ nội dung khi rê chuột hoặc focus. Máy chủ luôn giữ nguyên toàn bộ văn bản trong `_rows`, `TableWidget` và xuất CSV.

```php file="php/examples/shop/app/Tinoleaf/Warehouse/Resources/WarehouseOrderResource.php" check="TextColumn,label,limit,hideBelow,Breakpoint"
TextColumn::make('note')
    ->label('Ghi chú')
    ->limit(40)
    ->hideBelow(Breakpoint::Md);
```

### `url` và `download` {#url-download}

Gắn liên kết cho từng ô bằng `->url(fn (Model $record): ?string)` (trả `''` hoặc `null` để bỏ liên kết ở dòng đó), áp dụng đồng nhất cho `_rows`, bảng của `RelationManager` và `TableWidget`. Gọi thêm `->download()` để đánh dấu `link: "download"` (bộ hiển thị vẽ thẻ `<a href download>` và biểu tượng tải xuống). Bộ hiển thị luôn vẽ thẻ `<a href>` thường đi thẳng không qua router SPA để đường tải tệp hay đường có tiền tố `_` hoạt động tự nhiên.

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/OrderResource.php" check="TextColumn,label,mono,searchable,sortable,url"
TextColumn::make('code')
    ->label('Đơn')
    ->mono()
    ->searchable()
    ->sortable()
    ->url(static fn (Order $order): string => "/admin/orders/{$order->id}");
```

- **Luật URL:** chuỗi phải bắt đầu bằng `/`, ký tự thứ hai không phải `/` (chặn `//evil`), không chứa `\`, không chứa khoảng trắng hay ký tự điều khiển, và dài tối đa `2048` ký tự. URL sai luật bị máy chủ bỏ khỏi `_urls` (ghi `warn` tối đa một lần cho mỗi cột trong một request) và bộ hiển thị kiểm lại trước khi vẽ.
- **Kiểm lúc khởi động:** gọi `->download()` mà không có `->url(..)` sẽ dừng khởi động tại `Panel::check()`.
- **Xuất CSV:** luôn chỉ xuất giá trị văn bản của ô như cũ, không xuất URL.

## Kiểm thử {#kiem-thu}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/products?q=banh&sort=name&dir=asc')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- forms/text-input | TextInput | Ô nhập chữ một dòng trên biểu mẫu PHP.
- tables/sqlitefold | Lớp SqliteFold và Fold | Cơ chế hàm SQL `tinoleaf_fold` tìm tiếng Việt không dấu.
:::
