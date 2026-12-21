---
title: MultiSelect
navTitle: MultiSelect
groupTitle: Trường nhập
description: Ô chọn nhiều giá trị từ danh sách tĩnh, bản ghi của resource khác (cột JSON hoặc bảng nối belongsToMany), hoặc lựa chọn động tính trên máy chủ (optionsUsing / dependsOn) trong PHP.
order: 40.81
---

`MultiSelect::make($name)` cho phép chọn nhiều giá trị dạng mảng chuỗi (lưu trên cột JSON được cast `'array'`, hoặc đồng bộ bảng nối qua `->belongsToMany(..)`), với lựa chọn từ danh sách tĩnh, bản ghi của một resource khác, hoặc danh sách tính động trên máy chủ bằng `->optionsUsing(..)` và `->dependsOn(..)`. Bộ hiển thị vẽ danh sách nổi nhiều lựa chọn với các thẻ đã chọn có nút gỡ nhanh và phím `Backspace`.

:::showcase field-multi-select

## Cách dùng {#cach-dung}

```php check="MultiSelect,relationship,belongsToMany,label,option,searchable,minItems,maxItems,default"
$allergens = MultiSelect::make('allergens')
    ->label('Chất gây dị ứng')
    ->option('milk', 'Sữa')
    ->option('egg', 'Trứng')
    ->option('nut', 'Hạt')
    ->option('gluten', 'Gluten')
    ->searchable()
    ->maxItems(5)
    ->default(['milk']);

$tags = MultiSelect::make('tag_ids')
    ->belongsToMany('tags', 'name')
    ->label('Nhãn phân loại')
    ->searchable()
    ->minItems(1)
    ->maxItems(10);
```

## Các tuỳ chọn {#tuy-chon}

### `MultiSelect::make` {#make}

Khởi tạo ô chọn nhiều gắn với tên cột mảng JSON hoặc tên trường gửi lên cho quan hệ `belongsToMany`.

```php check="MultiSelect"
MultiSelect::make('allergens');
```

### `relationship` {#relationship}

Lấy lựa chọn là bản ghi của resource khác, hiện theo cột tiêu đề, tải từ `GET {path}/_options/{resource}/{name}`. Cột JSON lưu mảng khoá của các bản ghi đã chọn. Khi lưu, máy chủ kiểm từng khoá phải là bản ghi người dùng được xem trong `Resource::query($user)` của resource đích; một khoá ngoài phạm vi trả `422` trên trường đó và không ghi gì. Khi đọc bản ghi, tiêu đề của từng khoá trả trong `multi_labels`, chỉ gồm bản ghi người dùng được xem.

```php check="MultiSelect,relationship"
MultiSelect::make('tag_ids')->relationship(Tag::class, 'name');
```

### `belongsToMany` {#belongs-to-many}

Chọn nhiều bản ghi qua một quan hệ `BelongsToMany` trên model Eloquent: trường không phải cột, khoá được đọc và đồng bộ thẳng vào bảng nối. Tham số thứ nhất là tên phương thức quan hệ trên model (ví dụ `'tags'`), tham số thứ hai là cột tiêu đề của model đích (mặc định `'name'`).

```php check="MultiSelect,belongsToMany,label"
MultiSelect::make('tag_ids')->belongsToMany('tags', 'name')->label('Nhãn');
```

- Mở form sửa: giá trị là khoá các bản ghi đã gắn mà người dùng được xem trong `query($user)` của resource đích.
- Lưu: chỉ thêm và gỡ trong phạm vi đó, trong cùng giao dịch với bản ghi. Bản ghi đã gắn mà người dùng không được xem vẫn giữ nguyên. Khoá mới ngoài phạm vi trả `422` trên trường và không ghi gì.
- Thân gửi không có trường này thì bảng nối giữ nguyên.
- `Panel::check()` báo lỗi lúc khởi động khi model không có quan hệ `BelongsToMany` tên đó, khi trường gắn `disabledWhen`, hoặc khi trường nằm trong hộp thoại action.

### `option` và `options` {#options}

Thêm từng lựa chọn tĩnh `($value, $label)` hoặc truyền danh sách `Choice` / mảng kết hợp vào `->options([...])`. Bước khởi động bắt buộc mỗi `MultiSelect` phải có lựa chọn tĩnh, quan hệ (`relationship` / `belongsToMany`), hoặc `optionsUsing`.

```php check="MultiSelect,option,options,Choice"
MultiSelect::make('allergens')
    ->option('milk', 'Sữa')
    ->option('egg', 'Trứng');

MultiSelect::make('allergens')
    ->options([new Choice('milk', 'Sữa'), new Choice('egg', 'Trứng')]);
```

### `optionsUsing` và `dependsOn` {#options-using}

Tính danh sách lựa chọn động trên máy chủ cho `MultiSelect` qua `POST {path}/_options/{resource}/{field_path}`:

```php check="MultiSelect,optionsUsing,OptionsContext,Choice,dependsOn,searchable"
MultiSelect::make('related_codes')
    ->label('Mã liên quan')
    ->searchable()
    ->optionsUsing(static fn (OptionsContext $oc): array => [
        new Choice('c_1', 'Nhóm cơ bản'),
        new Choice('c_2', 'Nhóm mở rộng'),
    ])
    ->dependsOn('state');
```

- **Ngữ cảnh `OptionsContext`:** chứa `$oc->user`, `$oc->locale`, `$oc->record` (chỉ khác `null` sau khi qua `Policy::update` hoặc `canRun` trên action bản ghi), `$oc->form`, `$oc->item`, `$oc->itemIndex` và `$oc->q`. Máy chủ lọc tiếp theo `$oc->q` không phân biệt hoa thường/dấu tiếng Việt trên `label`, giới hạn tối đa `200` lựa chọn, và ẩn chi tiết lỗi callback sau mã `500` có ghi log.
- **Nơi dùng được & kiểm khởi động:** hỗ trợ trên biểu mẫu chính, trong phần tử Repeater (2 tầng) và hộp thoại action; không hỗ trợ trong biểu mẫu `RelationManager`. Không được kết hợp với `relationship`, `belongsToMany` hoặc `option`/`options` tĩnh; `dependsOn` chỉ trỏ trường anh em cùng phạm vi (tối đa 10, không trùng, không tự trỏ).
- **Kiểm lại khi lưu:** khi lưu bản ghi hoặc chạy action, mọi phần tử gửi lên của trường `MultiSelect` đang hiện và không bị khoá đều phải nằm trong danh sách trả về từ callback (`$oc->q` rỗng); chỉ cần một phần tử ngoài danh sách sẽ trả `422` tại đường dẫn của ô. Mảng rỗng để luật `required` / `minItems` quyết định.

### `searchable` {#searchable}

Bật ô gõ lọc không cần dấu tại chỗ cho danh sách tĩnh hoặc gọi `_options?q=` có trễ 300 ms an toàn bộ gõ tiếng Việt cho quan hệ.

```php check="MultiSelect,option,searchable"
MultiSelect::make('allergens')
    ->option('milk', 'Sữa')
    ->option('egg', 'Trứng')
    ->searchable();
```

### `minItems`, `maxItems` và `default` {#bounds}

Giới hạn số mục được chọn trong khoảng `1..100` và đặt mảng giá trị chọn sẵn cho trang tạo mới.

```php check="MultiSelect,option,minItems,maxItems,default"
MultiSelect::make('allergens')
    ->option('milk', 'Sữa')
    ->option('egg', 'Trứng')
    ->option('nut', 'Hạt')
    ->minItems(1)
    ->maxItems(3)
    ->default(['milk']);
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Hỗ trợ đầy đủ các phương thức cấu hình chung của trường biểu mẫu PHP.

```php check="MultiSelect,option,label,required,disabled,hint,placeholder,columnSpanFull"
MultiSelect::make('allergens')
    ->option('milk', 'Sữa')
    ->option('egg', 'Trứng')
    ->label('Chất gây dị ứng')
    ->placeholder('Chọn chất gây dị ứng')
    ->hint('Hiển thị cảnh báo trên trang chi tiết bánh.')
    ->required()
    ->columnSpanFull();
```

## Kiểm thử {#kiem-thu}

Kiểm tra lược đồ sinh ra và ràng buộc `minItems` / `maxItems`:

```php check="MultiSelect,option,minItems,maxItems,toSchema"
$schema = MultiSelect::make('allergens')
    ->option('milk', 'Sữa')
    ->option('egg', 'Trứng')
    ->minItems(1)
    ->maxItems(2)
    ->toSchema();
```

:::cards
- forms/checkbox-list | CheckboxList | Danh sách ô đánh dấu chọn nhiều có mô tả và nút chọn tất cả.
- forms/tags-input | TagsInput | Nhập thẻ tự do an toàn bộ gõ tiếng Việt kèm dải gợi ý.
:::
