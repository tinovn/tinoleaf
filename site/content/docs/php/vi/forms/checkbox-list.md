---
title: CheckboxList
navTitle: CheckboxList
groupTitle: Trường nhập
description: Danh sách ô đánh dấu chọn nhiều trong PHP xếp 1–3 cột, có mô tả phụ cho từng lựa chọn và nút chọn tất cả.
order: 40.82
---

`CheckboxList::make($name)` hiển thị toàn bộ lựa chọn ngay trên biểu mẫu để người dùng quét nhanh bằng mắt và chọn nhiều mục cùng lúc. Mặc định trường chiếm trọn hàng trong lưới form nhiều cột, hỗ trợ 1–3 cột đáp ứng, điều hướng phím mũi tên và nút "Chọn tất cả / Bỏ chọn tất cả".

:::showcase field-checkbox-list

## Cách dùng {#cach-dung}

```php check="CheckboxList,label,optionWithDescription,columns,bulkToggleable,minItems,maxItems,default"
$channels = CheckboxList::make('channels')
    ->label('Kênh mở bán')
    ->optionWithDescription('web', 'Website cửa hàng', 'Đặt giao tận nơi trong ngày')
    ->optionWithDescription('pos', 'Quầy tại tiệm', 'Bán trực tiếp tại quầy')
    ->optionWithDescription('delivery', 'Ứng dụng giao hàng', 'Đồng bộ thực đơn đối tác giao nhận')
    ->columns(2)
    ->bulkToggleable()
    ->minItems(1)
    ->maxItems(3)
    ->default(['web', 'pos']);
```

## Các tuỳ chọn {#tuy-chon}

### `CheckboxList::make` {#make}

Khởi tạo danh sách ô đánh dấu gắn với tên cột mảng JSON chuỗi trên model.

```php check="CheckboxList"
CheckboxList::make('channels');
```

### `option`, `optionWithDescription` và `options` {#options}

Thêm từng lựa chọn không kèm hoặc có kèm mô tả phụ, hoặc truyền mảng `Choice` / `ChoiceWithDescription` / mảng kết hợp vào `->options([...])`. Bước kiểm khởi động yêu cầu danh sách có ít nhất một lựa chọn.

```php check="CheckboxList,option,optionWithDescription"
CheckboxList::make('channels')
    ->option('web', 'Website')
    ->option('pos', 'Quầy tại tiệm');

CheckboxList::make('channels')
    ->optionWithDescription('web', 'Website cửa hàng', 'Đặt giao tận nơi trong ngày')
    ->optionWithDescription('pos', 'Quầy tại tiệm', 'Bán trực tiếp tại quầy');
```

### `columns` {#columns}

Chia danh sách thành `1`, `2` hoặc `3` cột trên màn hình rộng (tự xếp 1 cột trên điện thoại). Giá trị ngoài `1..3` bị chặn lúc khởi động panel.

```php check="CheckboxList,option,columns"
CheckboxList::make('channels')
    ->option('web', 'Website')
    ->option('pos', 'Quầy tại tiệm')
    ->columns(2);
```

### `bulkToggleable` {#bulk-toggleable}

Hiện nút "Chọn tất cả" / "Bỏ chọn tất cả" ngay phía trên danh sách.

```php check="CheckboxList,option,bulkToggleable"
CheckboxList::make('channels')
    ->option('web', 'Website')
    ->option('pos', 'Quầy tại tiệm')
    ->bulkToggleable();
```

### `minItems`, `maxItems` và `default` {#bounds}

Giới hạn số mục được đánh dấu trong khoảng `1..100` và đặt mảng giá trị chọn sẵn khi tạo mới.

```php check="CheckboxList,option,minItems,maxItems,default"
CheckboxList::make('channels')
    ->option('web', 'Website')
    ->option('pos', 'Quầy tại tiệm')
    ->minItems(1)
    ->maxItems(2)
    ->default(['web']);
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Hỗ trợ đầy đủ các phương thức chung của trường biểu mẫu PHP.

```php check="CheckboxList,option,label,required,disabled,hint,columnSpanFull"
CheckboxList::make('channels')
    ->option('web', 'Website')
    ->option('pos', 'Quầy tại tiệm')
    ->label('Kênh mở bán')
    ->hint('Chọn ít nhất một kênh để khách đặt mua.')
    ->required()
    ->columnSpanFull();
```

## Kiểm thử {#kiem-thu}

Khởi tạo trường `CheckboxList` với tuỳ chọn cột và nút chọn tất cả:

```php check="CheckboxList,option,columns,bulkToggleable,toSchema"
$schema = CheckboxList::make('channels')
    ->option('web', 'Website')
    ->option('pos', 'Quầy tại tiệm')
    ->columns(2)
    ->bulkToggleable()
    ->toSchema();
```

:::cards
- forms/multi-select | MultiSelect | Ô chọn nhiều gọn hơn khi có nhiều lựa chọn hoặc cần tìm kiếm.
- forms/radio | Radio | Chọn duy nhất một giá trị dạng danh sách hoặc thẻ RadioCards.
:::
