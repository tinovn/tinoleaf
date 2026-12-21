---
title: NumberEntry
navTitle: NumberEntry
groupTitle: Mục xem chi tiết
description: Mục số chỉ đọc cho cột số trong PHP, định dạng phân nhóm hàng nghìn theo ngôn ngữ panel kèm số chữ số thập phân và hậu tố đơn vị.
order: 55.2
---

`NumberEntry::make($column)` đọc cột số nguyên hoặc số thực trên model Eloquent và định dạng chữ số đều nhau (`tabular-nums`) theo ngôn ngữ panel (`1.240 món` tiếng Việt, `1,240 items` tiếng Anh). Giá trị `null` hiển thị `—` màu mờ.

:::showcase entry-number

## Cách dùng {#cach-dung}

```php check="InfolistSection,NumberEntry,aside,entry,label,decimals,suffix"
InfolistSection::make('Giá trị đơn')
    ->aside()
    ->entry(NumberEntry::make('items_count')->label('Số món')->suffix('món'))
    ->entry(NumberEntry::make('rate')->label('Tỷ lệ')->decimals(2)->suffix('%'));
```

## Các tuỳ chọn {#tuy-chon}

### `NumberEntry::make` {#make}

Khởi tạo mục số từ tên cột số trên model.

```php check="NumberEntry"
NumberEntry::make('items_count');
```

### `label` {#label}

Đặt nhãn hiển thị cho mục số.

```php check="NumberEntry,label"
NumberEntry::make('items_count')->label('Số món');
```

### `decimals` {#decimals}

Cố định số chữ số hiển thị sau dấu thập phân. Bỏ qua để hiển thị số nguyên.

```php check="NumberEntry,decimals"
NumberEntry::make('items_count')->decimals(2);
```

### `suffix` {#suffix}

Thêm đơn vị tính phía sau con số (tự chèn khoảng trắng không ngắt dòng).

```php check="NumberEntry,suffix"
NumberEntry::make('items_count')->suffix('món');
```

### `columnSpanFull` {#column-span-full}

Cho mục chiếm trọn hàng trong section nhiều cột.

```php check="NumberEntry,columnSpanFull"
NumberEntry::make('items_count')->columnSpanFull();
```

:::cards
- infolists/money-entry | MoneyEntry | Định dạng số tiền lưu bằng đơn vị nhỏ nhất.
- tables/number-column | NumberColumn | Cột số tương ứng trên bảng danh sách PHP.
:::
