---
title: NumberColumn
navTitle: NumberColumn
groupTitle: Cột bảng
description: Cột số căn phải đều chữ số cho trường NumberValue trong Go, định dạng dấu phân cách theo ngôn ngữ panel, có chữ số lẻ và đơn vị.
order: 50.2
---

`tinoleaf.NewNumberColumn` nhận con trỏ trường `NumberValue`, căn phải đều chữ số (`tabular-nums`), định dạng dấu nhóm theo ngôn ngữ panel (`1.204` ở `tinoleaf.Vi`, `1,204` ở `tinoleaf.En`) và nối đơn vị sau khoảng trắng không ngắt (`32 cái`).

:::showcase column-number

## Cách dùng {#cach-dung}

```go check="NewNumberColumn,Label,Suffix,Decimals,Sortable,HideBelow,BreakpointMd"
stock := tinoleaf.NewNumberColumn(&p.Stock).
	Label("Tồn kho").
	Suffix("cái").
	Sortable()

items := tinoleaf.NewNumberColumn(&o.ItemsCount).
	Label("Số món").
	Decimals(0).
	Suffix("món").
	HideBelow(schema.BreakpointMd)
```

## Các tuỳ chọn {#tuy-chon}

### `NewNumberColumn` {#new-number-column}

Khởi tạo cột số từ con trỏ trường `NumberValue`.

```go check="NewNumberColumn"
tinoleaf.NewNumberColumn(&p.Stock)
```

### `Decimals` {#decimals}

Cố định số chữ số thập phân hiển thị.

```go check="NewNumberColumn,Decimals"
tinoleaf.NewNumberColumn(&p.Stock).Decimals(2)
```

### `Suffix` {#suffix}

Thêm đơn vị đo (`"cái"`, `"món"`, `"kg"`) sau khoảng trắng không ngắt `\u00a0`.

```go check="NewNumberColumn,Suffix"
tinoleaf.NewNumberColumn(&p.Stock).Suffix("cái")
```

### `Label`, `Sortable`, `HideBelow` {#common}

Đặt tiêu đề cột, bật sắp xếp số học và ẩn dưới ngưỡng màn hình.

```go check="NewNumberColumn,Label,Sortable,HideBelow,BreakpointLg"
tinoleaf.NewNumberColumn(&p.Stock).
	Label("Tồn kho").
	Sortable().
	HideBelow(schema.BreakpointLg)
```

### `Editable` {#editable}

Bật sửa số trực tiếp trong ô bằng `Popover` điều khiển, tự động kế thừa `Required`, `Min`, `Max`, `Step`, `DisabledWhen` / `VisibleWhen` từ `NumberInput` tương ứng trong `Resource.Form` và kiểm qua `Update`.

```go check="NewNumberColumn,Label,Suffix,Sortable,Editable"
tinoleaf.NewNumberColumn(&p.Stock).
	Label("Tồn kho").
	Suffix("cái").
	Sortable().
	Editable()
```

### `Sum`, `Avg`, `Min`, `Max`, `Summarize` {#summaries}

Hiển thị tổng hợp cột số ở chân bảng và đối soát nhanh theo các dòng được đánh dấu.

```go check="NewNumberColumn,Label,Suffix,Sum,Avg,Summarize,SummarySum,SummaryMax"
tinoleaf.NewNumberColumn(&p.Stock).
	Label("Tồn kho").
	Suffix("cái").
	Sum().
	Avg()

tinoleaf.NewNumberColumn(&o.ItemsCount).
	Label("Số món").
	Summarize(schema.SummarySum, schema.SummaryMax)
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_rows/products?sort=stock&dir=desc").
	AssertOK()
```

:::cards
- tables/summaries | Thanh tổng theo lựa chọn | Tổng hợp trên toàn truy vấn đã lọc và đổi tức thì khi đánh dấu dòng.
- tables/inline-editing | Sửa trực tiếp trong ô | Sửa nhanh ô số bằng `Popover` và hợp đồng bảo mật `PATCH /_cell`.
- forms/number-input | NumberInput | Ô nhập số có ngưỡng và đơn vị trên biểu mẫu Go.
- tables/money-column | MoneyColumn | Cột tiền tệ số nguyên mặc định VND.
:::
