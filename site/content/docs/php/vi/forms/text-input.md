---
title: TextInput
navTitle: TextInput
groupTitle: Trường nhập
description: Ô nhập chữ một dòng trong PHP, hỗ trợ email, số điện thoại, URL, chữ đơn cách, giới hạn ký tự và hậu tố đơn vị.
order: 40.1
---

`TextInput::make($name)` gắn với cột chuỗi trên model. Trên trình duyệt, bộ hiển thị vẽ điều khiển `TextInput` của Tino Design System v2; chuỗi rỗng gửi lên thành `null` để luật `Resource::rules()` ở máy chủ kiểm tra rõ ràng.

:::showcase field-text

## Cách dùng {#cach-dung}

```php check="Form,Section,TextInput,label,placeholder,required,maxLength,mono,hint"
Form::make()->section(
    Section::make('Thông tin cơ bản')
        ->field(
            TextInput::make('name')
                ->label('Tên sản phẩm')
                ->placeholder('Nhập tên bánh')
                ->required()
                ->maxLength(160),
        )
        ->field(
            TextInput::make('sku')
                ->label('SKU')
                ->mono()
                ->hint('Mã viết hoa không khoảng trắng, tối đa 40 ký tự.')
                ->required()
                ->maxLength(40),
        ),
);
```

## Các tuỳ chọn {#tuy-chon}

### `TextInput::make` {#make}

Khởi tạo ô chữ gắn với tên cột chuỗi trên model.

```php check="TextInput"
TextInput::make('name');
```

### `label` {#label}

Đặt nhãn hiển thị phía trên ô nhập và tên trợ năng `aria-label`.

```php check="TextInput,label"
TextInput::make('name')->label('Tên sản phẩm');
```

### `required` {#required}

Đánh dấu bắt buộc trên giao diện (`aria-required="true"`). Kết hợp với `'required'` trong `Resource::rules()`.

```php check="TextInput,required"
TextInput::make('name')->required();
```

### `disabled` {#disabled}

Khoá ô nhập trên trình duyệt; máy chủ cũng tự động bỏ qua giá trị gửi lên cho trường gắn `->disabled()`.

```php check="TextInput,disabled"
TextInput::make('sku')->disabled();
```

### `hint` {#hint}

Hiển thị chú thích hướng dẫn bên dưới ô nhập, gắn qua `aria-describedby`.

```php check="TextInput,hint"
TextInput::make('sku')->hint('Định dạng BK-XXXX, giữ cố định sau khi mở bán.');
```

### `placeholder` {#placeholder}

Đặt chữ gợi ý mờ khi ô đang để trống.

```php check="TextInput,placeholder"
TextInput::make('name')->placeholder('Ví dụ: Bánh kem dâu 20 cm');
```

### `columnSpanFull` {#column-span-full}

Cho trường trải rộng hết hàng trong lưới của `Section`.

```php check="TextInput,columnSpanFull"
TextInput::make('name')->columnSpanFull();
```

### `email`, `tel`, `url` {#input-modes}

Đổi kiểu ô HTML sang `email`, `tel` hoặc `url` (riêng `url()` tự trải rộng hết chiều ngang lưới).

```php check="TextInput,email,tel,url"
$email = TextInput::make('email')->email();
$phone = TextInput::make('phone')->tel();
$website = TextInput::make('website')->url();
```

### `maxLength` và `characterCount` {#max-length}

Giới hạn số ký tự Unicode tối đa và tự động hiển thị bộ đếm trực tiếp `{đã gõ} / {tối đa}` ở góc trên bên phải trường (chuyển màu cảnh báo khi vượt ngưỡng mà không cắt cụt chuỗi vừa dán để người dùng tiện biên tập lại). Gọi `->characterCount(false)` khi muốn ẩn bộ đếm:

```php check="TextInput,maxLength,characterCount"
TextInput::make('name')->maxLength(120);
TextInput::make('sku')->maxLength(40)->characterCount(false);
```

### `mono` {#mono}

Hiển thị nội dung bằng phông đơn cách `JetBrains Mono`.

```php check="TextInput,mono"
TextInput::make('sku')->mono();
```

### `suffix` {#suffix}

Đặt đơn vị hoặc hậu tố cố định ở mép phải ô nhập.

```php check="TextInput,suffix"
TextInput::make('slug')->suffix('.vn');
```

### `default` {#default}

Điền sẵn chuỗi khởi tạo khi mở trang tạo mới `{path}/{slug}/create`.

```php check="TextInput,default"
TextInput::make('sku')->default('BK-');
```

## Kiểm thử {#kiem-thu}

Kiểm tra schema biểu mẫu và lỗi `422` theo từng trường bằng PHPUnit:

```php check="Json,Page,ValidationError"
$schema = $this->actingAs($admin)->getJson('/admin/_schema?page=products/create')->assertOk();
Json::decode(Page::class, $schema->getContent());

$invalid = $this->actingAs($admin)
    ->postJson('/admin/_records/products', ['name' => '', 'sku' => 'BK-0142'])
    ->assertUnprocessable();
Json::decode(ValidationError::class, $invalid->getContent());
```

:::cards
- forms/textarea | Textarea | Ô nhập văn bản nhiều dòng kèm bộ đếm ký tự.
- forms/validation | Kiểm tra dữ liệu | Khai báo luật kiểm dữ liệu trong `Resource::rules()`.
:::
