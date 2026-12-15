---
title: Ngôn ngữ, tiền tệ và múi giờ
navTitle: Ngôn ngữ và tiền tệ
description: Cấu hình ngôn ngữ tiếng Việt và tiếng Anh, tiền VND lưu số nguyên và múi giờ Asia/Ho_Chi_Minh trong bản Rust.
order: 21
---

Tinoleaf đặt sẵn tiếng Việt (`Locale::Vi`), tiền tệ `VND` và múi giờ `Asia/Ho_Chi_Minh` ngay khi khởi tạo panel, đồng thời hỗ trợ sẵn tiếng Anh (`Locale::En`) và mọi mã tiền tệ chuẩn ISO 4217.

## Ngôn ngữ panel và chuyển đổi trên trình duyệt {#ngon-ngu-panel}

Đặt ngôn ngữ mặc định cho panel bằng `.locale(Locale::Vi)` hoặc `.locale(Locale::En)`:

```rust file="src/admin/mod.rs" check="Panel,Locale,Vi,timezone"
Panel::make("admin")
    .locale(Locale::Vi)
    .timezone("Asia/Ho_Chi_Minh")
```

- **Thông báo từ máy chủ:** Tinoleaf dùng `Locale` của panel cho các thông báo do lõi phát ra (lỗi đăng nhập, lỗi chọn quan hệ ngoài danh sách, thông báo kết quả xoá hàng loạt) và định dạng chip xu hướng (`+12,1%` khi `Locale::Vi`, `+12.1%` khi `Locale::En`).
- **Đổi ngôn ngữ trên trình duyệt:** người dùng trong panel có thể tự chuyển giữa tiếng Việt và tiếng Anh và trình duyệt ghi nhớ lựa chọn đó; riêng nhãn của resource, cột và trường hiển thị đúng chuỗi bạn khai báo.
- **Ngôn ngữ mã sinh:** `tinoleaf:install` và `make:tinoleaf-resource` nhận `--lang vi` (mặc định) hoặc `--lang en` cho chú thích và thông báo kiểm tra dữ liệu.

## Tiền số nguyên và mặc định VND {#tien-so-nguyen}

`MoneyColumn` và `MoneyInput` chỉ nhận cột số nguyên của model (`IntegerValue`: số nguyên có dấu, không dấu và `Option<T>`), trao đổi nguyên giá trị số nguyên qua JSON:

- **Mặc định VND:** số lưu tính theo đồng (`decimals` bằng `0`), được renderer hiển thị thành `390.000 đ` ở tiếng Việt và `₫390,000` ở tiếng Anh. `MoneyInput::make` mặc định đặt `.min(0)` để chặn số âm; nếu nghiệp vụ cần số âm (như bút toán hoàn tiền), gọi tường minh `.min(-...)`.
- **Ngoại tệ theo chuẩn ISO 4217:** lưu số tiền theo đơn vị nhỏ nhất (như cent của `USD`) và khai báo `.currency("USD").decimals(2)` trên cả cột lẫn ô nhập:

```rust check="MoneyColumn,MoneyInput,currency,decimals,min"
MoneyColumn::make(Order::total).currency("USD").decimals(2)
MoneyInput::make(Order::total).currency("USD").decimals(2).min(0)
```

## Múi giờ và cột thời gian {#mui-gio}

- **Múi giờ của panel:** `.timezone("Asia/Ho_Chi_Minh")` (mặc định) quyết định múi giờ IANA mà renderer dùng để hiển thị mốc thời gian, đồng thời được truyền vào `WidgetContext.timezone` để phép tính "tháng này" trên dashboard khớp hoàn toàn với ngày giờ quản trị viên nhìn thấy.
- **Phân biệt ngày và ngày giờ:** `DateColumn::make` tự chọn định dạng `"date"` (`YYYY-MM-DD`) khi cột có kiểu `civil::Date` và `"datetime"` (chuỗi RFC 3339 có múi giờ) khi cột có kiểu `Timestamp`. Trên form, dùng `DatePicker` cho `civil::Date` và `DateTimePicker` cho `Timestamp`.

:::cards
- tables/columns | Các loại cột | Định dạng cột tiền tệ, số lượng, nhãn màu và thời gian.
- forms/fields | Các loại trường | Cấu hình chi tiết `MoneyInput`, `DatePicker` và `DateTimePicker`.
:::
