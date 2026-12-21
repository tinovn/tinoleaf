---
title: Ngôn ngữ, tiền tệ và múi giờ
navTitle: Ngôn ngữ và tiền tệ
description: Cấu hình ngôn ngữ tiếng Việt và tiếng Anh, tiền VND lưu số nguyên và múi giờ Asia/Ho_Chi_Minh trong bản PHP.
order: 21
---

Tinoleaf bản PHP đặt sẵn tiếng Việt (`Locale::Vi`), tiền tệ `VND` và múi giờ `Asia/Ho_Chi_Minh`, đồng thời hỗ trợ sẵn tiếng Anh (`Locale::En`) cùng mọi mã tiền tệ chuẩn ISO 4217.

## Ngôn ngữ panel và chuyển đổi trên trình duyệt {#ngon-ngu-panel}

Đặt ngôn ngữ mặc định và múi giờ IANA trên `Panel`:

```php file="app/Providers/AdminPanelProvider.php" check="Panel,Locale"
$panel
    ->id('admin')
    ->locale(Locale::Vi)
    ->timezone('Asia/Ho_Chi_Minh');
```

- **Thông báo từ máy chủ:** Tinoleaf dùng `Locale` của panel cho lỗi đăng nhập, lỗi chọn quan hệ ngoài danh sách, thông báo xoá hàng loạt, thông báo kiểm dữ liệu `Validator` mặc định và chip xu hướng số liệu (`+12,1%` khi `Locale::Vi`, `+12.1%` khi `Locale::En`).
- **Đổi ngôn ngữ trên trình duyệt:** người dùng có thể chuyển giữa tiếng Việt và tiếng Anh ngay trên thanh giao diện; trình duyệt tự lưu lựa chọn, còn nhãn resource, cột và trường hiển thị đúng chuỗi bạn viết.
- **Ngôn ngữ mã sinh:** `php artisan tinoleaf:install` và `php artisan make:tinoleaf-resource` nhận `--lang=vi` (mặc định) hoặc `--lang=en` cho chú thích và nhãn sinh ra.

## Tiền số nguyên và mặc định VND {#tien-so-nguyen}

`MoneyColumn`, `MoneyEntry` và `MoneyInput` lưu và trao đổi giá trị dạng **số nguyên** (`int`) theo đơn vị tiền tệ nhỏ nhất:

- **Mặc định VND:** số lưu tính theo đồng (`decimals` để trống / `0`), được renderer hiển thị là `390.000 đ` ở tiếng Việt và `₫390,000` ở tiếng Anh. `MoneyInput` mặc định đặt `min(0)` để chặn số âm trừ khi bạn gọi `->min(-...)`.
- **Ngoại tệ theo chuẩn ISO 4217:** lưu số tiền theo đơn vị nhỏ nhất (ví dụ cent của `USD`) và gọi `->currency('USD')->decimals(2)`:

```php check="MoneyColumn,MoneyInput"
MoneyColumn::make('total')->currency('USD')->decimals(2);
MoneyInput::make('total')->currency('USD')->decimals(2)->min(0);
```

## Múi giờ và trường thời gian {#mui-gio}

- **Múi giờ của panel:** `->timezone('Asia/Ho_Chi_Minh')` (mặc định) quyết định múi giờ hiển thị trên renderer và truyền `CarbonTimeZone` tương ứng vào `WidgetContext::$timezone` và `ActionContext::$timezone` để phép tính kỳ tháng trên bảng điều khiển khớp với bảng dữ liệu.
- **Phân biệt ngày và ngày giờ:** `DateColumn` và `DateEntry` mặc định phát `"datetime"` (chuỗi RFC 3339, hoặc tự suy `"date"` khi cột có cast `'date'` / `'immutable_date'` trên Eloquent model); gọi `->date()` để ép định dạng ngày lịch `YYYY-MM-DD` hoặc `->datetime()` để ép đầy đủ ngày giờ. Trên form, dùng `DatePicker` cho ngày lịch và `DateTimePicker` cho mốc thời gian.

:::cards
- tables/columns | Các loại cột | Định dạng cột tiền tệ, số lượng, nhãn màu và thời gian trong PHP.
- forms/fields | Các loại trường | Cấu hình chi tiết `MoneyInput`, `DatePicker` và `DateTimePicker`.
:::
