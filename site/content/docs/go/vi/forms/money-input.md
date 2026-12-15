---
title: MoneyInput
navTitle: MoneyInput
groupTitle: Trường nhập
description: Ô nhập tiền tệ số nguyên an toàn với bộ gõ cho trường IntegerValue trong Go, mặc định VND (Min 0) và hỗ trợ mọi mã tiền tệ ISO 4217.
order: 40.6
---

`tinoleaf.NewMoneyInput` chỉ chấp nhận con trỏ trường `IntegerValue` (các kiểu số nguyên Go và con trỏ tới số nguyên) để tiền tệ luôn truyền dưới dạng **số nguyên theo đơn vị nhỏ nhất**, tránh sai số dấu phẩy động. Mặc định là `Currency("VND")`, `Decimals(0)` và `Min(0)`.

:::showcase field-money

## Cách dùng {#cach-dung}

```go check="NewMoneyInput,Label,Min,Max,Required,Currency,Decimals,Default"
vndPrice := tinoleaf.NewMoneyInput(&p.Price).
	Label("Giá bán").
	Min(0).
	Max(500_000_000).
	Required()

usdPrice := tinoleaf.NewMoneyInput(&o.Total).
	Label("Giá xuất khẩu").
	Currency("USD").
	Decimals(2).
	Default(1999)
```

## Các tuỳ chọn {#tuy-chon}

### `NewMoneyInput` {#new-money-input}

Khởi tạo ô tiền tệ từ con trỏ trường số nguyên (mặc định `VND`, `0` chữ số lẻ, `Min(0)`). Gắn lên trường `float64` hoặc `string` sẽ không biên dịch được.

```go check="NewMoneyInput"
tinoleaf.NewMoneyInput(&p.Price)
```

### `Currency` {#currency}

Đặt mã tiền tệ ISO 4217 gồm 3 chữ cái in hoa (`"VND"`, `"USD"`, `"EUR"`).

```go check="NewMoneyInput,Currency"
tinoleaf.NewMoneyInput(&o.Total).Currency("USD")
```

### `Decimals` {#decimals}

Số chữ số lẻ mà đơn vị nguyên biểu diễn (`0` cho VND; `2` cho xu USD để `1999` hiển thị thành `19,99` / `19.99`).

```go check="NewMoneyInput,Currency,Decimals"
tinoleaf.NewMoneyInput(&o.Total).Currency("USD").Decimals(2)
```

### `Min`, `Max` {#bounds}

Đặt cận dưới và cận trên `int64` theo đơn vị nhỏ nhất (`NewMoneyInput` mặc định `Min(0)`; gọi `.Min(-100_000_000)` khi cần cho phép nhập số âm).

```go check="NewMoneyInput,Min,Max"
tinoleaf.NewMoneyInput(&p.Price).Min(0).Max(100_000_000)
```

### `Default` {#default}

Điền sẵn số tiền nguyên `int64` mặc định trên trang tạo mới.

```go check="NewMoneyInput,Default"
tinoleaf.NewMoneyInput(&p.Price).Default(45_000)
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Đầy đủ các phương thức chung của trường biểu mẫu Go.

```go check="NewMoneyInput,Label,Required,Disabled,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewMoneyInput(&p.Price).
	Label("Giá niêm yết").
	Hint("Tính bằng đồng, đã gồm VAT.").
	Required()
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,PostJSON,AssertStatus"
client.ActingAs(adminUser).
	PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh",
		"sku":         "BK-0999",
		"price":       -1,
		"category_id": 1,
	}).
	AssertStatus(422)
```

:::cards
- tables/money-column | MoneyColumn | Cột hiển thị tiền tệ `390.000 đ` / `₫390,000` trên bảng Go.
- core-concepts/localization-and-money | Tiếng Việt, tiền VND và múi giờ | Quy ước lưu số nguyên đơn vị nhỏ nhất trong `schema/v1`.
:::
