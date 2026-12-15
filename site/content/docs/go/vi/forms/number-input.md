---
title: NumberInput
navTitle: NumberInput
groupTitle: Trường nhập
description: Ô nhập số nguyên hoặc số thập phân cho trường NumberValue trong Go, định dạng dấu phân cách theo ngôn ngữ panel, có ngưỡng và đơn vị.
order: 40.5
---

`tinoleaf.NewNumberInput` nhận con trỏ trường `NumberValue` (số nguyên có dấu/không dấu, `float32`, `float64` và con trỏ tương ứng). Bộ hiển thị định dạng dấu nhóm và dấu thập phân theo ngôn ngữ panel (`1.500,5` ở `tinoleaf.Vi`, `1,500.5` ở `tinoleaf.En`) và chặn dấu âm khi `.Min(0)` không âm.

:::showcase field-number

## Cách dùng {#cach-dung}

```go check="NewNumberInput,Label,Min,Max,Step,Suffix,Default"
tinoleaf.NewNumberInput(&p.Stock).
	Label("Tồn kho").
	Min(0).
	Max(10_000).
	Step(1).
	Suffix("cái").
	Default(0)
```

## Các tuỳ chọn {#tuy-chon}

### `NewNumberInput` {#new-number-input}

Khởi tạo ô nhập số gắn với địa chỉ trường số nguyên hoặc số thực trên model.

```go check="NewNumberInput"
tinoleaf.NewNumberInput(&p.Stock)
```

### `Min`, `Max` {#bounds}

Đặt cận dưới và cận trên generic `NumberLiteral` (truyền `NaN` hoặc `Inf` sẽ panic ngay khi khởi tạo để bắt lỗi cấu hình sớm).

```go check="NewNumberInput,Min,Max"
tinoleaf.NewNumberInput(&p.Stock).Min(0).Max(10_000)
```

### `Step` {#step}

Đặt bước nhảy số học (`1` cho số lượng nguyên, `0.5` cho khối lượng thập phân).

```go check="NewNumberInput,Step"
tinoleaf.NewNumberInput(&p.Stock).Step(1)
```

### `Suffix` {#suffix}

Hiển thị đơn vị đo lường (`"cái"`, `"kg"`, `"%"`) bên phải ô nhập.

```go check="NewNumberInput,Suffix"
tinoleaf.NewNumberInput(&p.Stock).Suffix("cái")
```

### `Default` {#default}

Điền sẵn số khởi tạo trên trang tạo mới.

```go check="NewNumberInput,Default"
tinoleaf.NewNumberInput(&p.Stock).Default(0)
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Đầy đủ các phương thức cấu hình chung của trường biểu mẫu Go.

```go check="NewNumberInput,Label,Required,Disabled,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewNumberInput(&p.Stock).
	Label("Tồn kho hiện tại").
	Hint("Dưới 10 cái sẽ tính vào thẻ sắp hết hàng.").
	Required()
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,PostJSON,AssertStatus"
client.ActingAs(adminUser).
	PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh",
		"sku":         "BK-0999",
		"price":       50_000,
		"stock":       -1,
		"category_id": 1,
	}).
	AssertStatus(422)
```

:::cards
- forms/money-input | MoneyInput | Ô nhập tiền tệ số nguyên mặc định VND.
- tables/number-column | NumberColumn | Cột số căn phải đều chữ số trên bảng danh sách Go.
:::
