---
title: NumberInput
navTitle: NumberInput
groupTitle: Trường nhập
description: Ô nhập số nguyên hoặc số thập phân trong PHP, định dạng dấu phân cách theo ngôn ngữ panel, có ngưỡng min/max, step và đơn vị.
order: 40.5
---

`NumberInput::make($name)` gắn với cột số nguyên hoặc số thực trên model. Bộ hiển thị định dạng dấu nhóm và dấu thập phân theo ngôn ngữ panel (`1.500,5` ở `Locale::Vi`, `1,500.5` ở `Locale::En`) và chặn dấu âm khi `->min(0)` không âm.

:::showcase field-number

## Cách dùng {#cach-dung}

```php check="NumberInput,label,min,max,step,suffix,default"
NumberInput::make('stock')
    ->label('Tồn kho')
    ->min(0)
    ->max(10_000)
    ->step(1)
    ->suffix('cái')
    ->default(0);
```

## Các tuỳ chọn {#tuy-chon}

### `NumberInput::make` {#make}

Khởi tạo ô nhập số gắn với tên cột số nguyên hoặc số thực trên model.

```php check="NumberInput"
NumberInput::make('stock');
```

### `min`, `max` {#bounds}

Đặt cận dưới và cận trên (`int|float`; truyền `NAN` hoặc `INF` sẽ ném ngoại lệ ngay khi khởi tạo để bắt lỗi cấu hình sớm).

```php check="NumberInput,min,max"
NumberInput::make('stock')->min(0)->max(10_000);
```

### `step` {#step}

Đặt bước nhảy số học (`1` cho số lượng nguyên, `0.5` cho khối lượng thập phân).

```php check="NumberInput,step"
NumberInput::make('stock')->step(1);
```

### `suffix` {#suffix}

Hiển thị đơn vị đo lường (`'cái'`, `'kg'`, `'%'`) bên phải ô nhập.

```php check="NumberInput,suffix"
NumberInput::make('stock')->suffix('cái');
```

### `default` {#default}

Điền sẵn số khởi tạo trên trang tạo mới.

```php check="NumberInput,default"
NumberInput::make('stock')->default(0);
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Đầy đủ các phương thức cấu hình chung của trường biểu mẫu PHP.

```php check="NumberInput,label,required,disabled,hint,placeholder,columnSpanFull"
NumberInput::make('stock')
    ->label('Tồn kho hiện tại')
    ->hint('Dưới 10 cái sẽ tính vào thẻ sắp hết hàng.')
    ->required();
```

## Kiểm thử {#kiem-thu}

```php check="Json,ValidationError"
$response = $this->actingAs($admin)
    ->postJson('/admin/_records/products', [
        'name' => 'Bánh',
        'sku' => 'BK-0999',
        'price' => 50_000,
        'stock' => -1,
        'category_id' => 1,
    ])
    ->assertUnprocessable();
Json::decode(ValidationError::class, $response->getContent());
```

:::cards
- forms/money-input | MoneyInput | Ô nhập tiền tệ số nguyên mặc định VND.
- tables/number-column | NumberColumn | Cột số căn phải đều chữ số trên bảng danh sách PHP.
:::
