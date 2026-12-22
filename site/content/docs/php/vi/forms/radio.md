---
title: Radio
navTitle: Radio
groupTitle: Trường nhập
description: Chọn một giá trị trực quan trong PHP dạng danh sách radio, thẻ RadioCards hoặc dải nút ChoiceButtons có biểu tượng và màu ngữ nghĩa.
order: 40.83
---

`Radio::make($name)` giúp người dùng chọn một giá trị duy nhất khi cần nhìn rõ toàn bộ các phương án ngay trên màn hình. Gọi `->cards()` để hiển thị bằng `RadioCards` của Tino Design System (tự chiếm trọn hàng trong form nhiều cột), gọi `->buttons()` để vẽ dải nút gọn `ChoiceButtons` có biểu tượng và màu ngữ nghĩa (`1..6` phương án), hoặc để mặc định cho danh sách radio dọc hỗ trợ phím mũi tên và phím `Space`.

:::showcase field-radio

## Cách dùng {#cach-dung}

```php check="Radio,label,optionWithDescription,cards,default,required"
$tier = Radio::make('tier')
    ->label('Hạng khách hàng')
    ->optionWithDescription('regular', 'Thường', 'Tích điểm cơ bản 1%')
    ->optionWithDescription('vip', 'Thân thiết', 'Ưu đãi sinh nhật và miễn phí giao gần')
    ->optionWithDescription('new', 'Mới', 'Khách vừa đăng ký trong 30 ngày')
    ->cards()
    ->default('regular')
    ->required();
```

## Các tuỳ chọn {#tuy-chon}

### `Radio::make` {#make}

Khởi tạo trường radio gắn với tên cột đơn trên model (giống `Select`).

```php check="Radio"
Radio::make('tier');
```

### `option`, `optionWithDescription` và `options` {#options}

Khai báo các phương án chọn một không kèm hoặc có kèm mô tả phụ, hoặc truyền mảng `Choice` / `ChoiceWithDescription` / mảng kết hợp vào `->options([...])`. Bước kiểm khởi động bắt buộc có ít nhất một phương án.

```php check="Radio,option,optionWithDescription"
Radio::make('tier')
    ->option('regular', 'Thường')
    ->option('vip', 'Thân thiết');

Radio::make('tier')
    ->optionWithDescription('regular', 'Thường', 'Tích điểm cơ bản 1%')
    ->optionWithDescription('vip', 'Thân thiết', 'Ưu đãi sinh nhật và miễn phí giao gần');
```

### `cards` {#cards}

Chuyển chế độ hiển thị sang lưới thẻ `RadioCards` của Tino Design System và tự trải trường rộng hết hàng trong biểu mẫu nhiều cột.

```php check="Radio,optionWithDescription,cards"
Radio::make('tier')
    ->optionWithDescription('regular', 'Thường', 'Tích điểm cơ bản 1%')
    ->optionWithDescription('vip', 'Thân thiết', 'Ưu đãi sinh nhật và miễn phí giao gần')
    ->cards();
```

### `buttons`, `optionButton`, `icons` và `colors` {#buttons}

Gọi `->buttons()` để vẽ các phương án bằng `ChoiceButtons` của Tino Design System kèm biểu tượng `Icon` và màu ngữ nghĩa `Color` (`1..6` phương án, loại trừ lẫn nhau với `->cards()`, kiểm tra bởi `Panel::check()` lúc khởi động và giữ nguyên kiểm tra giá trị phía máy chủ). Khai báo từng nút bằng `->optionButton(..)` hoặc gắn bản đồ `->icons([..])->colors([..])`:

```php check="Radio,buttons,optionButton,options,icons,colors,Icon,Color"
$display = Radio::make('display')
    ->buttons()
    ->optionButton('buttons', 'Nút chọn', Icon::Blocks, Color::Info)
    ->optionButton('dropdown', 'Danh sách thả', Icon::List, Color::Neutral)
    ->optionButton('swatch', 'Ô màu', Icon::Tag, Color::Warning);

$mode = Radio::make('display_mode')
    ->buttons()
    ->options([
        'featured' => 'Nổi bật',
        'standard' => 'Thông thường',
    ])
    ->icons([
        'featured' => Icon::Crown,
        'standard' => Icon::Cube,
    ])
    ->colors([
        'featured' => Color::Warning,
        'standard' => Color::Neutral,
    ]);
```

### `default` {#default}

Đặt khoá phương án chọn sẵn trên trang tạo mới.

```php check="Radio,option,default"
Radio::make('tier')
    ->option('regular', 'Thường')
    ->option('vip', 'Thân thiết')
    ->default('regular');
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Hỗ trợ đầy đủ các phương thức chung của trường biểu mẫu PHP.

```php check="Radio,option,label,required,disabled,hint,columnSpanFull"
Radio::make('tier')
    ->option('regular', 'Thường')
    ->option('vip', 'Thân thiết')
    ->label('Hạng khách hàng')
    ->hint('Áp dụng tự động cho đơn hàng kế tiếp.')
    ->required()
    ->columnSpanFull();
```

## Kiểm thử {#kiem-thu}

Khởi tạo trường `Radio` dạng thẻ với tuỳ chọn bắt buộc:

```php check="Radio,option,cards,required,toSchema"
$schema = Radio::make('tier')
    ->option('regular', 'Thường')
    ->option('vip', 'Thân thiết')
    ->cards()
    ->required()
    ->toSchema();
```

:::cards
- forms/select | Select | Dùng hộp thả xuống gọn hơn khi danh sách dài hoặc tìm theo quan hệ.
- forms/checkbox-list | CheckboxList | Khi người dùng cần chọn nhiều phương án cùng lúc.
:::
