---
title: NumberEntry
navTitle: NumberEntry
groupTitle: Mục xem chi tiết
description: Mục số chỉ đọc cho trường NumberValue trong Go, định dạng phân nhóm hàng nghìn theo ngôn ngữ panel kèm số chữ số thập phân và hậu tố đơn vị.
order: 55.2
---

`tinoleaf.NewNumberEntry` nhận con trỏ trường thuộc ràng buộc `NumberValue` (số nguyên, `float32`, `float64` hoặc con trỏ tới các kiểu đó) và định dạng chữ số đều nhau (`tabular-nums`) theo ngôn ngữ panel (`1.240 món` tiếng Việt, `1,240 items` tiếng Anh). Giá trị `null` hiển thị `—` màu mờ.

:::showcase entry-number

## Cách dùng {#cach-dung}

```go check="NewInfolistSection,NewNumberEntry,Aside,Entry,Label,Decimals,Suffix"
tinoleaf.NewInfolistSection("Giá trị đơn").
	Aside().
	Entry(tinoleaf.NewNumberEntry(&o.ItemsCount).Label("Số món").Suffix("món")).
	Entry(tinoleaf.NewNumberEntry(&o.ItemsCount).Label("Tỷ lệ").Decimals(2).Suffix("%"))
```

## Các tuỳ chọn {#tuy-chon}

### `NewNumberEntry` {#new-number-entry}

Khởi tạo mục số từ con trỏ trường `NumberValue`. Truyền trường chữ hay `bool` sẽ không biên dịch được ở bước `go build`.

```go check="NewNumberEntry"
tinoleaf.NewNumberEntry(&o.ItemsCount)
```

### `Label` {#label}

Đặt nhãn hiển thị cho mục số.

```go check="NewNumberEntry,Label"
tinoleaf.NewNumberEntry(&o.ItemsCount).Label("Số món")
```

### `Decimals` {#decimals}

Cố định số chữ số hiển thị sau dấu thập phân (`uint8`). Bỏ qua để hiển thị số nguyên.

```go check="NewNumberEntry,Decimals"
tinoleaf.NewNumberEntry(&o.ItemsCount).Decimals(2)
```

### `Suffix` {#suffix}

Thêm đơn vị tính phía sau con số (tự chèn khoảng trắng không ngắt dòng).

```go check="NewNumberEntry,Suffix"
tinoleaf.NewNumberEntry(&o.ItemsCount).Suffix("món")
```

### `ColumnSpanFull` {#column-span-full}

Cho mục chiếm trọn hàng trong section nhiều cột.

```go check="NewNumberEntry,ColumnSpanFull"
tinoleaf.NewNumberEntry(&o.ItemsCount).ColumnSpanFull()
```

:::cards
- infolists/money-entry | MoneyEntry | Định dạng số tiền lưu bằng đơn vị nhỏ nhất.
- tables/number-column | NumberColumn | Cột số tương ứng trên bảng danh sách Go.
:::
