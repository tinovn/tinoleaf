---
title: Ngôn ngữ, tiền tệ và múi giờ
navTitle: Ngôn ngữ và tiền tệ
description: Cấu hình ngôn ngữ tiếng Việt và tiếng Anh, tiền VND lưu số nguyên và múi giờ Asia/Ho_Chi_Minh trong bản Go.
order: 21
---

Tinoleaf bản Go đặt sẵn tiếng Việt (`tinoleaf.Vi`), tiền tệ `VND` và múi giờ `Asia/Ho_Chi_Minh`, đồng thời hỗ trợ sẵn tiếng Anh (`tinoleaf.En`) cùng mọi mã tiền tệ chuẩn ISO 4217.

## Ngôn ngữ panel và chuyển đổi trên trình duyệt {#ngon-ngu-panel}

Đặt ngôn ngữ mặc định và múi giờ IANA trên `NewPanel`:

```go file="admin/panel.go" check="NewPanel,Vi,Locale,Timezone"
tinoleaf.NewPanel[models.User]("admin").
	Locale(tinoleaf.Vi).
	Timezone("Asia/Ho_Chi_Minh")
```

- **Thông báo từ máy chủ:** Tinoleaf dùng `Locale` của panel cho lỗi đăng nhập, lỗi chọn quan hệ ngoài danh sách, thông báo xoá hàng loạt và chip xu hướng số liệu (`+12,1%` khi `tinoleaf.Vi`, `+12.1%` khi `tinoleaf.En`).
- **Đổi ngôn ngữ trên trình duyệt:** người dùng có thể chuyển giữa tiếng Việt và tiếng Anh ngay trên thanh giao diện; trình duyệt tự lưu lựa chọn, còn nhãn resource, cột và trường hiển thị đúng chuỗi bạn viết.
- **Ngôn ngữ mã sinh:** `tinoleaf:install` và `make:tinoleaf-resource` nhận `--lang=vi` (mặc định) hoặc `--lang=en` cho chú thích và thông báo kiểm tra dữ liệu.

## Tiền số nguyên và mặc định VND {#tien-so-nguyen}

`NewMoneyColumn` và `NewMoneyInput` giới hạn tham số kiểu generic ở `IntegerValue` (số nguyên có dấu/không dấu của Go và con trỏ tới chúng), trao đổi nguyên giá trị số nguyên trong JSON:

- **Mặc định VND:** số lưu tính theo đồng (`Decimals` để trống / `0`), được renderer hiển thị là `390.000 đ` ở tiếng Việt và `₫390,000` ở tiếng Anh. `NewMoneyInput` mặc định đặt `Min(0)` để chặn số âm trừ khi bạn gọi `.Min(-...)`.
- **Ngoại tệ theo chuẩn ISO 4217:** lưu số tiền theo đơn vị nhỏ nhất (ví dụ cent của `USD`) và gọi `.Currency("USD").Decimals(2)`:

```go check="NewMoneyColumn,NewMoneyInput,Currency,Decimals,Min"
tinoleaf.NewMoneyColumn(&o.Total).Currency("USD").Decimals(2)
tinoleaf.NewMoneyInput(&o.Total).Currency("USD").Decimals(2).Min(0)
```

## Múi giờ và trường thời gian {#mui-gio}

- **Múi giờ của panel:** `.Timezone("Asia/Ho_Chi_Minh")` (mặc định) quyết định múi giờ hiển thị trên renderer và truyền `*time.Location` tương ứng vào `WidgetContext.Timezone` để phép tính kỳ tháng trên dashboard khớp với bảng dữ liệu.
- **Phân biệt ngày và ngày giờ:** `NewDateColumn` nhận `TemporalValue` và tự chọn `"date"` (`YYYY-MM-DD`) cho `date.Date` / `*date.Date`, hoặc `"datetime"` (RFC 3339) cho `time.Time` / `*time.Time`. Trên form, dùng `NewDatePicker` cho `date.Date` và `NewDateTimePicker` cho `time.Time`.

:::cards
- tables/columns | Các loại cột | Định dạng cột tiền tệ, số lượng, nhãn màu và thời gian trong Go.
- forms/fields | Các loại trường | Cấu hình chi tiết `NewMoneyInput`, `NewDatePicker` và `NewDateTimePicker`.
:::
