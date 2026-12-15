---
title: Radio
navTitle: Radio
groupTitle: Trường nhập
description: Chọn một giá trị trực quan trong Go dạng danh sách radio hoặc thẻ RadioCards kèm mô tả phụ.
order: 40.83
---

`tinoleaf.NewRadio` giúp người dùng chọn một giá trị duy nhất khi cần nhìn rõ toàn bộ các phương án kèm mô tả. Gọi `.Cards()` để hiển thị bằng `RadioCards` của Tino Design System (tự chiếm trọn hàng trong form hai cột); bỏ qua `.Cards()` để vẽ danh sách radio dọc hỗ trợ phím mũi tên và phím `Space`.

:::showcase field-radio

## Cách dùng {#cach-dung}

```go check="NewRadio,Label,OptionWithDescription,Cards,Default,Required"
tier := tinoleaf.NewRadio(&c.Tier).
	Label("Hạng khách hàng").
	OptionWithDescription("regular", "Thường", "Tích điểm cơ bản 1%").
	OptionWithDescription("vip", "Thân thiết", "Ưu đãi sinh nhật và miễn phí giao gần").
	OptionWithDescription("new", "Mới", "Khách vừa đăng ký trong 30 ngày").
	Cards().
	Default("regular").
	Required()
```

## Các tuỳ chọn {#tuy-chon}

### `NewRadio` {#new-radio}

Khởi tạo trường radio gắn với mọi con trỏ trường đơn trên model (giống `NewSelect`).

```go check="NewRadio"
tinoleaf.NewRadio(&c.Tier)
```

### `Option`, `OptionWithDescription`, `Options`, `OptionsWithDescription` {#options}

Khai báo các phương án chọn một không kèm hoặc có kèm mô tả phụ. Bước kiểm khởi động bắt buộc có ít nhất một phương án.

```go check="NewRadio,Option,OptionWithDescription"
tinoleaf.NewRadio(&c.Tier).
	Option("regular", "Thường").
	Option("vip", "Thân thiết")

tinoleaf.NewRadio(&c.Tier).
	OptionWithDescription("regular", "Thường", "Tích điểm cơ bản 1%").
	OptionWithDescription("vip", "Thân thiết", "Ưu đãi sinh nhật và miễn phí giao gần")
```

### `Cards` {#cards}

Chuyển chế độ hiển thị sang lưới thẻ `RadioCards` của Tino Design System và tự trải trường rộng hết hàng trong biểu mẫu hai cột.

```go check="NewRadio,OptionWithDescription,Cards"
tinoleaf.NewRadio(&c.Tier).
	OptionWithDescription("regular", "Thường", "Tích điểm cơ bản 1%").
	OptionWithDescription("vip", "Thân thiết", "Ưu đãi sinh nhật và miễn phí giao gần").
	Cards()
```

### `Default` {#default}

Đặt khoá phương án chọn sẵn trên trang tạo mới.

```go check="NewRadio,Option,Default"
tinoleaf.NewRadio(&c.Tier).
	Option("regular", "Thường").
	Option("vip", "Thân thiết").
	Default("regular")
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Hỗ trợ đầy đủ các phương thức chung của trường biểu mẫu Go.

```go check="NewRadio,Option,Label,Required,Disabled,Hint,ColumnSpanFull"
tinoleaf.NewRadio(&c.Tier).
	Option("regular", "Thường").
	Option("vip", "Thân thiết").
	Label("Hạng khách hàng").
	Hint("Áp dụng tự động cho đơn hàng kế tiếp.").
	Required().
	ColumnSpanFull()
```

## Kiểm thử {#kiem-thu}

Khởi tạo trường `NewRadio` dạng thẻ với tuỳ chọn bắt buộc:

```go check="NewRadio,Option,Cards,Required"
field := tinoleaf.NewRadio(&c.Tier).
	Option("regular", "Thường").
	Option("vip", "Thân thiết").
	Cards().
	Required()
```

:::cards
- forms/select | Select | Dùng hộp thả xuống gọn hơn khi danh sách dài hoặc tìm theo quan hệ.
- forms/checkbox-list | CheckboxList | Khi người dùng cần chọn nhiều phương án cùng lúc.
:::
