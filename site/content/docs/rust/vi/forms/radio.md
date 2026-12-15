---
title: Radio
navTitle: Radio
groupTitle: Trường nhập
description: Chọn một giá trị trực quan trong Rust dạng danh sách radio hoặc thẻ RadioCards kèm mô tả phụ.
order: 40.83
---

`Radio` giúp người dùng chọn một giá trị duy nhất khi cần nhìn rõ toàn bộ các phương án kèm mô tả. Bật `.cards()` để hiển thị bằng `RadioCards` của Tino Design System (tự chiếm trọn hàng trong form hai cột); tắt `.cards()` để vẽ danh sách radio dọc hỗ trợ điều hướng bằng phím mũi tên và phím `Space`.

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
