---
title: Radio
navTitle: Radio
groupTitle: Trường nhập
description: Chọn một giá trị trực quan trong Rust dạng danh sách radio, thẻ RadioCards hoặc dải nút ChoiceButtons có biểu tượng và màu ngữ nghĩa.
order: 40.83
---

`Radio` giúp người dùng chọn một giá trị duy nhất khi cần nhìn rõ toàn bộ các phương án ngay trên màn hình. Gọi `.cards()` để hiển thị bằng `RadioCards` của Tino Design System (tự chiếm trọn hàng trong form hai cột), gọi `.buttons()` để vẽ dải nút gọn `ChoiceButtons` có biểu tượng và màu ngữ nghĩa (`1..=6` phương án), hoặc để mặc định cho danh sách radio dọc hỗ trợ phím mũi tên và phím `Space`.

:::showcase field-radio

## Cách dùng {#cach-dung}

```rust check="Radio,make,label,options_with_description,cards,default,required"
let tier = Radio::make(Customer::tier)
    .label("Hạng khách hàng")
    .options_with_description([
        ("regular", "Thường", "Tích điểm cơ bản 1%"),
        ("vip", "Thân thiết", "Ưu đãi sinh nhật và miễn phí giao gần"),
        ("new", "Mới", "Khách vừa đăng ký trong 30 ngày"),
    ])
    .cards()
    .default("regular")
    .required();
```

## Các tuỳ chọn {#tuy-chon}

### `make` {#make}

Khởi tạo trường radio gắn với mọi cột giá trị đơn trên model (giống `Select::make`).

```rust check="Radio,make"
Radio::make(Customer::tier)
```

### `options` và `options_with_description` {#options}

Khai báo các phương án chọn một dạng `(giá_trị, nhãn)` hoặc kèm mô tả `(giá_trị, nhãn, mô_tả)`. `Panel::check` bắt buộc có ít nhất một phương án.

```rust check="Radio,make,options,options_with_description"
Radio::make(Customer::tier).options([("regular", "Thường"), ("vip", "Thân thiết")]);

Radio::make(Customer::tier).options_with_description([
    ("regular", "Thường", "Tích điểm cơ bản 1%"),
    ("vip", "Thân thiết", "Ưu đãi sinh nhật và miễn phí giao gần"),
]);
```

### `cards` {#cards}

Chuyển chế độ hiển thị sang lưới thẻ `RadioCards` của Tino Design System. Khi bật `.cards()`, bộ hiển thị tự động trải trường rộng hết hàng (`FormGrid.Full`).

```rust check="Radio,make,options_with_description,cards"
Radio::make(Customer::tier)
    .options_with_description([
        ("regular", "Thường", "Tích điểm cơ bản 1%"),
        ("vip", "Thân thiết", "Ưu đãi sinh nhật và miễn phí giao gần"),
    ])
    .cards()
```

### `buttons`, `option_button` và `choice_options` {#buttons}

Bật `.buttons()` để vẽ các phương án bằng `ChoiceButtons` của Tino Design System kèm biểu tượng `Icon` và màu ngữ nghĩa `Color` (tối đa `6` phương án, không dùng chung với `.cards()`; `Panel::check` kiểm tra ngay lúc khởi động và máy chủ vẫn kiểm chặt tập giá trị cho phép). Dùng `.option_button(..)` cho từng nút hoặc `.choice_options(..)` khi cần thêm cả mô tả phụ trên `ChoiceWithDescription`:

```rust check="Radio,make_untyped,buttons,option_button,Icon,Blocks,List,Tag,Color,Info,Neutral,Warning,ChoiceWithDescription,choice_options,new,description,icon,color"
let display = Radio::make_untyped("display")
    .buttons()
    .option_button("buttons", "Nút chọn", Icon::Blocks, Color::Info)
    .option_button("dropdown", "Danh sách thả", Icon::List, Color::Neutral)
    .option_button("swatch", "Ô màu", Icon::Tag, Color::Warning);

let mode = Radio::make(Product::sku)
    .buttons()
    .choice_options([
        ChoiceWithDescription::new("featured", "Nổi bật")
            .description("Ưu tiên đầu danh sách")
            .icon(Icon::Crown)
            .color(Color::Warning),
        ChoiceWithDescription::new("standard", "Thông thường")
            .icon(Icon::Cube)
            .color(Color::Neutral),
    ]);
```

### `default` {#default}

Đặt khoá phương án chọn sẵn trên trang tạo mới.

```rust check="Radio,make,options,default"
Radio::make(Customer::tier)
    .options([("regular", "Thường"), ("vip", "Thân thiết")])
    .default("regular")
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Hỗ trợ đầy đủ các phương thức chung của trường biểu mẫu Tinoleaf.

```rust check="Radio,make,options,label,required,disabled,hint,column_span_full"
Radio::make(Customer::tier)
    .options([("regular", "Thường"), ("vip", "Thân thiết")])
    .label("Hạng khách hàng")
    .hint("Áp dụng tự động cho đơn hàng kế tiếp.")
    .required()
    .column_span_full()
```

## Kiểm thử {#kiem-thu}

Khởi tạo trường `Radio` với `.cards()` và xác nhận `Panel::check` chặn cấu hình thiếu lựa chọn:

```rust check="Radio,make,options,cards,required"
let field = Radio::make(Customer::tier)
    .options([("regular", "Thường"), ("vip", "Thân thiết")])
    .cards()
    .required();
```

:::cards
- forms/select | Select | Dùng hộp thả xuống gọn hơn khi danh sách dài hoặc tìm theo quan hệ.
- forms/checkbox-list | CheckboxList | Khi người dùng cần chọn nhiều phương án cùng lúc.
:::
