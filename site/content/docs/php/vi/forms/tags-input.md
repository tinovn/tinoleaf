---
title: TagsInput
navTitle: TagsInput
groupTitle: Trường nhập
description: Ô nhập thẻ tự do trong PHP kèm dải chip gợi ý ChipSelect, an toàn bộ gõ tiếng Việt IME và giới hạn số lượng/độ dài thẻ.
order: 40.84
---

`TagsInput::make($name)` lưu danh sách chuỗi tự do trên cột JSON (cast `'array'` trên model Eloquent). Người dùng có thể bấm chọn nhanh từ dải chip gợi ý (`ChipSelect`) hoặc gõ thêm thẻ mới rồi nhấn `Enter` hay dấu phẩy `,` (chặn chốt sớm khi bộ gõ tiếng Việt IME đang tổ hợp dấu), nhấn `Backspace` để gỡ thẻ cuối.

:::showcase field-tags

## Cách dùng {#cach-dung}

```php check="TagsInput,label,suggestions,maxItems,maxTagLength,default"
$options = TagsInput::make('options')
    ->label('Tuỳ chọn kèm theo')
    ->suggestions('Ghi chữ', 'Nến', 'Hộp quà', 'Giao nhanh')
    ->maxItems(6)
    ->maxTagLength(32)
    ->default(['Ghi chữ', 'Nến']);
```

## Các tuỳ chọn {#tuy-chon}

### `TagsInput::make` {#make}

Khởi tạo ô nhập thẻ gắn với tên cột mảng JSON chuỗi trên model.

```php check="TagsInput"
TagsInput::make('options');
```

### `suggestions` {#suggestions}

Khai báo các gợi ý hiển thị thành dải chip `ChipSelect` ngay bên dưới ô nhập để bật/tắt nhanh mà vẫn giữ nguyên các thẻ tự gõ.

```php check="TagsInput,suggestions"
TagsInput::make('options')->suggestions('Ghi chữ', 'Nến', 'Hộp quà', 'Giao nhanh');
```

### `maxItems` và `maxTagLength` {#bounds}

Giới hạn tối đa số thẻ (`1..100`) và độ dài ký tự Unicode tối đa của từng thẻ (`>= 1`). Giữ đồng bộ với luật kiểm tra `'array', 'max:6'` và `'options.*' => ['required', 'string', 'max:32']` trong `Resource::rules()`.

```php check="TagsInput,maxItems,maxTagLength"
TagsInput::make('options')->maxItems(6)->maxTagLength(32);
```

### `default` {#default}

Đặt mảng thẻ khởi tạo trên trang tạo mới.

```php check="TagsInput,default"
TagsInput::make('options')->default(['Ghi chữ', 'Nến']);
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Hỗ trợ đầy đủ các phương thức chung của trường biểu mẫu PHP (`TagsInput` tự động chiếm trọn hàng trong form nhiều cột).

```php check="TagsInput,label,required,disabled,hint,placeholder,columnSpanFull"
TagsInput::make('options')
    ->label('Tuỳ chọn kèm theo')
    ->placeholder('Nhập tuỳ chọn rồi nhấn Enter')
    ->hint('Tối đa 6 thẻ, mỗi thẻ không quá 32 ký tự.')
    ->required()
    ->columnSpanFull();
```

## Kiểm thử {#kiem-thu}

Kiểm tra lược đồ và ràng buộc số thẻ, độ dài từng thẻ:

```php check="TagsInput,suggestions,maxItems,maxTagLength,toSchema"
$schema = TagsInput::make('options')
    ->suggestions('Ghi chữ', 'Nến')
    ->maxItems(6)
    ->maxTagLength(32)
    ->toSchema();
```

:::cards
- forms/multi-select | MultiSelect | Khi giá trị phải nằm trong danh sách cố định hoặc bảng quan hệ.
- forms/validation | Kiểm tra dữ liệu | Đồng bộ luật kiểm tra mảng với `Resource::rules()` trên máy chủ.
:::
