---
title: Section
navTitle: Section
groupTitle: Bố cục
description: Thẻ gom nhóm các trường biểu mẫu trong PHP, hỗ trợ tiêu đề, dòng mô tả phụ, lưới 1–4 cột và bố cục hai cột chính / phụ (aside()).
order: 40.9
---

`Section::make($title)` gom các trường nhập liệu liên quan vào chung một thẻ `Card` (hỗ trợ lưới 1 đến 4 cột qua `->columns(1..4)`). Khi kết hợp với các khu gắn `->aside()`, bộ hiển thị xếp cột chính rộng bên trái và cột phụ hẹp bên phải.

:::showcase layout-section

## Cách dùng {#cach-dung}

```php check="Form,Section,TextInput,MoneyInput,Toggle,columns,section,description,aside,field"
Form::make()
    ->columns(2)
    ->section(
        Section::make('Thông tin sản phẩm')
            ->description('Tên, mã SKU và mô tả hiển thị trên cửa hàng.')
            ->field(TextInput::make('name')->label('Tên')->required())
            ->field(TextInput::make('sku')->label('SKU')->mono()->required()),
    )
    ->section(
        Section::make('Giá & hiển thị')
            ->aside()
            ->field(MoneyInput::make('price')->label('Giá bán')->required())
            ->field(Toggle::make('is_visible')->label('Hiện trên cửa hàng')->default(true)),
    );
```

## Các tuỳ chọn {#tuy-chon}

### `Section::make` {#make}

Khởi tạo thẻ khu vực có tiêu đề; bỏ trống hoặc truyền `''` để tạo khu không có tiêu đề.

```php check="Section"
$main = Section::make('Thông tin sản phẩm');
$plain = Section::make('');
```

### `description` {#description}

Thêm dòng giải thích ngắn ngay bên dưới tiêu đề của thẻ `Section`.

```php check="Section,description"
Section::make('Thông tin sản phẩm')
    ->description('Tên, mã SKU và mô tả hiển thị trên cửa hàng.');
```

### `aside` {#aside}

Đưa thẻ `Section` sang cột phụ bên phải trên màn hình rộng.

```php check="Section,aside"
Section::make('Giá & tồn kho')->aside();
```

### `field` và `fields` {#field}

Thêm từng trường nhập liệu bằng `->field(..)` hoặc danh sách bằng `->fields([...])` theo đúng thứ tự xuất hiện.

```php check="Section,field,TextInput"
Section::make('Thông tin')->field(TextInput::make('name'));
```

### `Form::columns` và `Form::section` {#form-columns}

`Form::columns` nhận số từ `1` đến `4` (mặc định `1`; bước khởi động từ chối giá trị ngoài `1..4`). `Form::section` hoặc `Form::sections([...])` nối từng `Section` vào biểu mẫu.

```php check="Form,Section,columns,section,aside"
Form::make()
    ->columns(2)
    ->section(Section::make('Chính'))
    ->section(Section::make('Phụ')->aside());
```

## Kiểm thử {#kiem-thu}

```php check="Json,Page"
$response = $this->actingAs($admin)
    ->getJson('/admin/_schema?page=products/create')
    ->assertOk();
$page = Json::decode(Page::class, $response->getContent());
```

:::cards
- forms/sections-and-layout | Khối và bố cục form | Hướng dẫn chi tiết quy tắc lưới 1–4 cột và trường trải rộng.
- forms/text-input | TextInput | Bắt đầu thêm trường nhập liệu vào bên trong `Section`.
:::
