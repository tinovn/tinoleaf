---
title: MoneyEntry
navTitle: MoneyEntry
groupTitle: Mục xem chi tiết
description: Mục tiền tệ chỉ đọc cho trường IntegerValue trong Go, mặc định định dạng VND (450.000 đ / ₫450,000) và hỗ trợ tiền tệ ISO 4217 có số lẻ.
order: 55.3
---

`tinoleaf.NewMoneyEntry` nhận con trỏ trường số nguyên (`IntegerValue`) lưu giá trị theo đơn vị nhỏ nhất của tiền tệ (đồng đối với `VND`, cent đối với `USD`) để tránh sai số dấu phẩy động. Mặc định hiển thị `VND` không phần lẻ (`450.000 đ` tiếng Việt, `₫450,000` tiếng Anh).

:::showcase entry-money

## Cách dùng {#cach-dung}

```go check="NewInfolistSection,NewMoneyEntry,Aside,Entry,Label,Currency,Decimals"
tinoleaf.NewInfolistSection("Giá trị đơn").
	Aside().
	Entry(tinoleaf.NewMoneyEntry(&o.Total).Label("Tổng tiền")).
	Entry(tinoleaf.NewMoneyEntry(&o.Total).Label("Quy đổi USD").Currency("USD").Decimals(2))
```

## Các tuỳ chọn {#tuy-chon}

### `NewMoneyEntry` {#new-money-entry}

Khởi tạo mục tiền tệ từ trường số nguyên `IntegerValue`, mặc định tiền tệ `"VND"` và `0` chữ số thập phân.

```go check="NewMoneyEntry"
tinoleaf.NewMoneyEntry(&o.Total)
```

### `Label` {#label}

Đặt nhãn hiển thị cho mục tiền tệ.

```go check="NewMoneyEntry,Label"
tinoleaf.NewMoneyEntry(&o.Total).Label("Tổng tiền")
```

### `Currency` {#currency}

Chọn mã tiền tệ ISO 4217 (mặc định `"VND"`).

```go check="NewMoneyEntry,Currency"
tinoleaf.NewMoneyEntry(&o.Total).Currency("USD")
```

### `Decimals` {#decimals}

Số chữ số phần lẻ của đơn vị nhỏ nhất (`uint8`, ví dụ `2` khi cột lưu số cent). Mặc định bỏ trống (`0` chữ số cho `VND`).

```go check="NewMoneyEntry,Currency,Decimals"
tinoleaf.NewMoneyEntry(&o.Total).Currency("USD").Decimals(2)
```

### `ColumnSpanFull` {#column-span-full}

Cho mục chiếm trọn một hàng ngang trong section nhiều cột.

```go check="NewMoneyEntry,ColumnSpanFull"
tinoleaf.NewMoneyEntry(&o.Total).ColumnSpanFull()
```

:::cards
- infolists/number-entry | NumberEntry | Mục số kèm hậu tố đơn vị.
- tables/money-column | MoneyColumn | Cột tiền tệ tương ứng trên bảng danh sách Go.
:::
