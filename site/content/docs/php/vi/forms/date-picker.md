---
title: DatePicker
navTitle: DatePicker
groupTitle: Trường nhập
description: Ô chọn ngày lịch chuẩn YYYY-MM-DD trong PHP, không bị dịch chuyển theo múi giờ trình duyệt.
order: 40.7
---

`DatePicker::make($name)` gắn với cột ngày trên model Eloquent (nên khai `'date'` hoặc `'immutable_date'` trong `$casts`). Giá trị trao đổi trong JSON `schema/v1` luôn là chuỗi `YYYY-MM-DD` (hoặc `null` khi xoá trống).

:::showcase field-date

## Cách dùng {#cach-dung}

```php check="DatePicker,label,hint,required"
DatePicker::make('starts_on')
    ->label('Ngày bắt đầu')
    ->hint('Tính trọn ngày theo lịch cửa hàng.')
    ->required();
```

## Các tuỳ chọn {#tuy-chon}

### `DatePicker::make` {#make}

Khởi tạo ô chọn ngày từ tên cột ngày trên model.

```php check="DatePicker"
DatePicker::make('starts_on');
```

### `default` {#default}

Điền sẵn chuỗi ngày `YYYY-MM-DD` khi mở trang tạo mới.

```php check="DatePicker,default"
DatePicker::make('starts_on')->default('2026-12-20');
```

### `label`, `required`, `disabled` {#state}

Đặt nhãn hiển thị, đánh dấu bắt buộc hoặc khoá chỉ đọc.

```php check="DatePicker,label,required,disabled"
DatePicker::make('starts_on')->label('Ngày áp dụng')->required();
DatePicker::make('ends_on')->disabled();
```

### `hint`, `placeholder`, `columnSpanFull` {#assist}

Gắn chú thích trợ năng, gợi ý và cờ trải rộng toàn hàng.

```php check="DatePicker,hint,placeholder,columnSpanFull"
DatePicker::make('starts_on')
    ->placeholder('YYYY-MM-DD')
    ->hint('Định dạng chuẩn ISO 8601.')
    ->columnSpanFull();
```

## Kiểm thử {#kiem-thu}

```php check="Json,Saved"
$response = $this->actingAs($admin)
    ->patchJson('/admin/_records/promotions/1', ['starts_on' => '2026-12-20'])
    ->assertOk();
Json::decode(Saved::class, $response->getContent());
```

:::cards
- forms/date-time-picker | DateTimePicker | Ô chọn ngày kèm giờ phút theo múi giờ panel.
- tables/date-column | DateColumn | Cột hiển thị ngày `15/12/2026` trên bảng danh sách PHP.
:::
