---
title: DateTimePicker
navTitle: DateTimePicker
groupTitle: Trường nhập
description: Ô chọn ngày giờ trong PHP, hiển thị theo múi giờ panel và gửi chuỗi RFC 3339 có độ lệch múi giờ.
order: 40.8
---

`DateTimePicker::make($name)` gắn với cột thời gian trên model Eloquent (nên khai `'datetime'` hoặc `'immutable_datetime'` trong `$casts`). Bộ hiển thị trình bày giờ địa phương theo `Panel::timezone` (mặc định `'Asia/Ho_Chi_Minh'`) và gửi lên máy chủ chuỗi RFC 3339 kèm độ lệch (`'2026-12-15T09:30:00+07:00'`), không phụ thuộc múi giờ máy tính của quản trị viên.

:::showcase field-datetime

## Cách dùng {#cach-dung}

```php check="DateTimePicker,label,hint,required"
DateTimePicker::make('placed_at')
    ->label('Thời điểm đặt đơn')
    ->hint('Tính theo giờ Việt Nam (Asia/Ho_Chi_Minh).')
    ->required();
```

## Các tuỳ chọn {#tuy-chon}

### `DateTimePicker::make` {#make}

Khởi tạo ô ngày giờ từ tên cột thời gian trên model.

```php check="DateTimePicker"
DateTimePicker::make('placed_at');
```

### `default` {#default}

Điền sẵn chuỗi thời gian RFC 3339 trên trang tạo mới.

```php check="DateTimePicker,default"
DateTimePicker::make('placed_at')->default('2026-12-15T09:30:00+07:00');
```

### `label`, `required`, `disabled` {#state}

Đặt nhãn hiển thị, đánh dấu bắt buộc hoặc khoá chỉ đọc.

```php check="DateTimePicker,label,required,disabled"
DateTimePicker::make('placed_at')->label('Giờ tạo đơn')->required();
DateTimePicker::make('placed_at')->disabled();
```

### `hint`, `placeholder`, `columnSpanFull` {#assist}

Gắn chú thích trợ năng, gợi ý và cờ trải rộng toàn hàng.

```php check="DateTimePicker,hint,placeholder,columnSpanFull"
DateTimePicker::make('placed_at')
    ->hint('Hiển thị theo múi giờ cấu hình trên Panel.')
    ->columnSpanFull();
```

## Kiểm thử {#kiem-thu}

```php check="Json,Saved"
$response = $this->actingAs($admin)
    ->patchJson('/admin/_records/orders/1', ['placed_at' => '2026-12-15T09:30:00+07:00'])
    ->assertOk();
Json::decode(Saved::class, $response->getContent());
```

:::cards
- forms/date-picker | DatePicker | Ô chọn ngày lịch không giờ phút.
- core-concepts/localization-and-money | Tiếng Việt, tiền VND và múi giờ | Cách `Panel::timezone` điều phối hiển thị ngày giờ.
:::
