---
title: MoneyInput
navTitle: MoneyInput
groupTitle: Trường nhập
description: Ô nhập tiền tệ số nguyên an toàn với bộ gõ trong PHP, mặc định VND (min 0) và hỗ trợ mọi mã tiền tệ ISO 4217.
order: 40.6
---

`MoneyInput::make($name)` gắn với cột số nguyên lưu theo **đơn vị nhỏ nhất của tiền tệ**, tránh sai số dấu phẩy động. Mặc định là `currency('VND')`, `0` chữ số lẻ và `min(0)`.

:::showcase field-money

## Cách dùng {#cach-dung}

```php check="MoneyInput,label,min,max,required,currency,decimals,default"
$vndPrice = MoneyInput::make('price')
    ->label('Giá bán')
    ->min(0)
    ->max(500_000_000)
    ->required();

$usdPrice = MoneyInput::make('total')
    ->label('Giá xuất khẩu')
    ->currency('USD')
    ->decimals(2)
    ->default(1999);
```

## Các tuỳ chọn {#tuy-chon}

### `MoneyInput::make` {#make}

Khởi tạo ô tiền tệ từ tên cột số nguyên (mặc định `'VND'`, `0` chữ số lẻ, `min(0)`).

```php check="MoneyInput"
MoneyInput::make('price');
```

### `currency` {#currency}

Đặt mã tiền tệ ISO 4217 gồm 3 chữ cái in hoa (`'VND'`, `'USD'`, `'EUR'`).

```php check="MoneyInput,currency"
MoneyInput::make('total')->currency('USD');
```

### `decimals` {#decimals}

Số chữ số lẻ mà đơn vị nguyên biểu diễn (`0` cho VND; `2` cho xu USD để `1999` hiển thị thành `19,99` / `19.99`).

```php check="MoneyInput,currency,decimals"
MoneyInput::make('total')->currency('USD')->decimals(2);
```

### `min`, `max` {#bounds}

Đặt cận dưới và cận trên `int` theo đơn vị nhỏ nhất (`MoneyInput` mặc định `min(0)`; gọi `->min(-100_000_000)` khi cần cho phép nhập số âm).

```php check="MoneyInput,min,max"
MoneyInput::make('price')->min(0)->max(100_000_000);
```

### `default` {#default}

Điền sẵn số tiền nguyên `int` mặc định trên trang tạo mới.

```php check="MoneyInput,default"
MoneyInput::make('price')->default(45_000);
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Đầy đủ các phương thức chung của trường biểu mẫu PHP.

```php check="MoneyInput,label,required,disabled,hint,placeholder,columnSpanFull"
MoneyInput::make('price')
    ->label('Giá niêm yết')
    ->hint('Tính bằng đồng, đã gồm VAT.')
    ->required();
```

## Kiểm thử {#kiem-thu}

```php check="Json,ValidationError"
$response = $this->actingAs($admin)
    ->postJson('/admin/_records/products', [
        'name' => 'Bánh',
        'sku' => 'BK-0999',
        'price' => -1,
        'category_id' => 1,
    ])
    ->assertUnprocessable();
Json::decode(ValidationError::class, $response->getContent());
```

:::cards
- tables/money-column | MoneyColumn | Cột hiển thị tiền tệ `390.000 đ` / `₫390,000` trên bảng PHP.
- core-concepts/localization-and-money | Tiếng Việt, tiền VND và múi giờ | Quy ước lưu số nguyên đơn vị nhỏ nhất trong `schema/v1`.
:::
