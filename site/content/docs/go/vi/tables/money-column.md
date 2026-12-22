---
title: MoneyColumn
navTitle: MoneyColumn
groupTitle: Cột bảng
description: Cột tiền tệ số nguyên cho trường IntegerValue trong Go, mặc định VND (390.000 đ / ₫390,000) và hỗ trợ mọi đồng tiền ISO 4217.
order: 50.3
---

`tinoleaf.NewMoneyColumn` chỉ chấp nhận con trỏ trường `IntegerValue` để số tiền luôn chính xác theo đơn vị nhỏ nhất. Với mặc định `VND`, giá trị `390_000` vẽ thành `390.000 đ` ở giao diện tiếng Việt và `₫390,000` ở giao diện tiếng Anh.

:::showcase column-money

## Cách dùng {#cach-dung}

```go check="NewMoneyColumn,Label,Sortable,Currency,Decimals"
price := tinoleaf.NewMoneyColumn(&p.Price).Label("Giá").Sortable()

export := tinoleaf.NewMoneyColumn(&o.Total).
	Label("Xuất khẩu").
	Currency("USD").
	Decimals(2).
	Sortable()
```

## Các tuỳ chọn {#tuy-chon}

### `NewMoneyColumn` {#new-money-column}

Khởi tạo cột tiền tệ từ con trỏ trường số nguyên (mặc định `Currency("VND")`, `Decimals(0)`).

```go check="NewMoneyColumn"
tinoleaf.NewMoneyColumn(&p.Price)
```

### `Currency` {#currency}

Đặt mã tiền tệ ISO 4217 3 chữ hoa (`"VND"`, `"USD"`, `"EUR"`).

```go check="NewMoneyColumn,Currency"
tinoleaf.NewMoneyColumn(&o.Total).Currency("USD")
```

### `Decimals` {#decimals}

Số chữ số lẻ mà đơn vị nhỏ nhất biểu diễn (`2` cho xu USD nên `1599` hiện thành `$15.99` / `15,99 US$`).

```go check="NewMoneyColumn,Currency,Decimals"
tinoleaf.NewMoneyColumn(&o.Total).Currency("USD").Decimals(2)
```

### `Label`, `Sortable`, `HideBelow` {#common}

Đặt tiêu đề cột, cho phép sắp xếp theo số nguyên gốc và ẩn dưới điểm ngắt màn hình.

```go check="NewMoneyColumn,Label,Sortable,HideBelow,BreakpointMd"
tinoleaf.NewMoneyColumn(&p.Price).
	Label("Giá bán").
	Sortable().
	HideBelow(schema.BreakpointMd)
```

### `Editable` {#editable}

Bật sửa số tiền trực tiếp trong ô bằng `Popover` có đơn vị tiền tệ, tự động kế thừa `Required`, `Min`, `Max`, `DisabledWhen` / `VisibleWhen` từ `MoneyInput` tương ứng trong `Resource.Form` và kiểm qua `Update`.

```go check="NewMoneyColumn,Label,Sortable,Editable"
tinoleaf.NewMoneyColumn(&p.Price).
	Label("Giá bán").
	Sortable().
	Editable()
```

### `Sum`, `Avg`, `Min`, `Max`, `Summarize` {#summaries}

Bật thanh tổng hợp kiểu Excel ở chân bảng (tổng hợp toàn truy vấn đã lọc khi chưa chọn dòng và đổi tức thì theo các dòng được đánh dấu).

```go check="NewMoneyColumn,Label,Sum,Avg,Summarize,SummaryAvg,SummaryMin,SummaryMax"
tinoleaf.NewMoneyColumn(&o.Total).
	Label("Tổng tiền").
	Sum().
	Avg()

tinoleaf.NewMoneyColumn(&p.Price).
	Label("Giá bán").
	Summarize(schema.SummaryAvg, schema.SummaryMin, schema.SummaryMax)
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/products?sort=price&dir=asc").
	AssertOK()
```

:::cards
- tables/summaries | Thanh tổng theo lựa chọn | Đối soát Tổng và Trung bình theo bộ lọc hoặc theo các dòng đang tick kiểu Excel.
- tables/inline-editing | Sửa trực tiếp trong ô | Sửa giá nhanh bằng `Popover` có kiểm lỗi `422` tại chỗ.
- forms/money-input | MoneyInput | Ô nhập tiền tệ số nguyên trên biểu mẫu Go.
- core-concepts/localization-and-money | Tiếng Việt, tiền VND và múi giờ | Quy ước lưu số nguyên tiền tệ trong `schema/v1`.
:::
