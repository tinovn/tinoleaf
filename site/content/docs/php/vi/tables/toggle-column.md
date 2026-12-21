---
title: ToggleColumn
navTitle: ToggleColumn
groupTitle: Cột bảng
description: Cột công tắc chỉ đọc căn giữa cho cột boolean trong PHP, gắn nhãn trợ năng Có/Không rõ ràng.
order: 50.5
---

`ToggleColumn::make($column)` đọc cột boolean trên model Eloquent và vẽ một công tắc `Switch` ở chế độ chỉ đọc căn giữa cột, kèm nhãn trợ năng `"<Tên cột>: Có"` hoặc `"<Tên cột>: Không"`.

:::showcase column-toggle

## Cách dùng {#cach-dung}

```php check="ToggleColumn,label,sortable"
ToggleColumn::make('is_visible')
    ->label('Hiện')
    ->sortable();
```

## Các tuỳ chọn {#tuy-chon}

### `ToggleColumn::make` {#make}

Khởi tạo cột công tắc chỉ đọc từ tên cột boolean.

```php check="ToggleColumn"
ToggleColumn::make('is_visible');
```

### `label` {#label}

Đặt tiêu đề cột trên đầu bảng và tiền tố nhãn trợ năng.

```php check="ToggleColumn,label"
ToggleColumn::make('is_visible')->label('Hiện');
```

### `sortable` {#sortable}

Cho phép sắp xếp tăng/giảm theo giá trị boolean.

```php check="ToggleColumn,sortable"
ToggleColumn::make('is_visible')->sortable();
```

### `hideBelow` {#hide-below}

Ẩn cột dưới `Breakpoint::Md` (`768 px`) hoặc `Breakpoint::Lg` (`1024 px`).

```php check="ToggleColumn,hideBelow,Breakpoint"
ToggleColumn::make('is_visible')->hideBelow(Breakpoint::Md);
```

## Kiểm thử {#kiem-thu}

```php check="Json,Rows"
$response = $this->actingAs($admin)
    ->getJson('/admin/_rows/products?filter[is_visible]=true')
    ->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());
```

:::cards
- forms/toggle | Toggle | Công tắc chỉnh sửa trạng thái trên biểu mẫu PHP.
- tables/ternary-filter | TernaryFilter | Bộ lọc ba trạng thái cho cột boolean.
:::
