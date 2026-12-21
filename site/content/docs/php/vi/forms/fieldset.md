---
title: Fieldset
navTitle: Fieldset
groupTitle: Bố cục
description: Khung gom nhóm phẳng có tiêu đề phụ và lưới 1–4 cột riêng bên trong Section của PHP, không tạo thẻ nổi lồng nhau.
order: 40.94
---

`Fieldset::make($title)` gom một nhóm trường liên quan bên trong `Section` bằng thẻ HTML ngữ nghĩa `<fieldset>` và `<legend>` với nền phẳng viền mảnh (không lồng thêm bóng đổ `Card` trong `Card`). Mỗi `Fieldset` có thể đặt lưới cột riêng từ `1` đến `4` cột, còn dữ liệu `_records` vẫn giữ dạng đối tượng JSON phẳng.

:::showcase layout-fieldset

## Cách dùng {#cach-dung}

```php check="Section,Fieldset,TextInput,MoneyInput,NumberInput,columns,field,fieldset,columnSpan"
Section::make('Thông tin sản phẩm')
    ->columns(3)
    ->field(TextInput::make('name')->label('Tên')->columnSpan(2)->required())
    ->field(TextInput::make('sku')->label('SKU')->mono()->required())
    ->fieldset(
        Fieldset::make('Giá & Tồn kho')
            ->columns(3)
            ->field(MoneyInput::make('price')->label('Giá bán')->required())
            ->field(MoneyInput::make('compare_price')->label('Giá so sánh'))
            ->field(NumberInput::make('stock')->label('Tồn kho')->min(0)->suffix('cái')),
    );
```

## Các tuỳ chọn {#tuy-chon}

### `Fieldset::make` {#make}

Khởi tạo khung nhóm có tiêu đề bắt buộc (`<legend>`). Bước kiểm lúc khởi động từ chối tiêu đề rỗng.

```php check="Fieldset"
Fieldset::make('Giá & Tồn kho');
```

### `columns` {#columns}

Đặt số cột từ `1` đến `4` riêng cho lưới bên trong `Fieldset`. Khi bỏ qua, `Fieldset` kế thừa số cột của `Section` hoặc `Form` chứa nó; trên màn hình nhỏ (`390 px`), mọi lưới tự thu về 1 cột.

```php check="Fieldset,MoneyInput,NumberInput,columns,field"
Fieldset::make('Giá & Tồn kho')
    ->columns(3)
    ->field(MoneyInput::make('price')->label('Giá bán')->required())
    ->field(MoneyInput::make('compare_price')->label('Giá so sánh'))
    ->field(NumberInput::make('stock')->label('Tồn kho')->min(0)->suffix('cái'));
```

### `field`, `fields` và `Section::fieldset` {#field-va-section-fieldset}

`Fieldset::field(..)` (hoặc `->fields([...])`) thêm từng trường theo thứ tự xuất hiện (hỗ trợ cả `->columnSpan(1..4)` và `->columnSpanFull()`). `Section::fieldset(..)` chèn khung vào đúng thứ tự khai báo xen kẽ với các trường khác của `Section`; khi một `Section` có dùng `Fieldset`, lược đồ v1.3 phát `fields: []` và đặt thứ tự kết hợp trong `items`.

```php check="Section,Fieldset,TextInput,field,fieldset"
Section::make('Chi tiết')
    ->field(TextInput::make('name')->label('Tên'))
    ->fieldset(Fieldset::make('Định danh')->field(TextInput::make('sku')->label('SKU')->mono()));
```

## Kiểm tra lúc khởi động {#kiem-tra-khoi-dong}

- `Fieldset::columns(..)` ngoài `1..4` bị từ chối lúc khởi động.
- `Fieldset` không có trường nào hoặc có tiêu đề rỗng bị từ chối lúc khởi động.
- Trường bên trong `Fieldset` được phẳng hoá khi biên dịch form để `_records` và `_options` đọc, ghi và kiểm tra phạm vi quan hệ như trường cấp gốc.

## Kiểm thử {#kiem-thu}

```php check="Json,Page"
$response = $this->actingAs($admin)
    ->getJson('/admin/_schema?page=products/create')
    ->assertOk();
$page = Json::decode(Page::class, $response->getContent());
```

:::cards
- forms/tabs | Tabs | Kết hợp `Fieldset` bên trong biểu mẫu nhiều tab ngang.
- forms/sections-and-layout | Khối và bố cục form | Tổng quan lưới 1–4 cột, `columnSpan` và quy tắc bố cục.
:::
