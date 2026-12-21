---
title: Toggle
navTitle: Toggle
groupTitle: Trường nhập
description: Công tắc bật tắt kiểu boolean trong PHP, hiển thị hàng ngang nhãn bên trái và công tắc bên phải.
order: 40.4
---

`Toggle::make($name)` gắn với cột boolean trên model Eloquent. Bộ hiển thị vẽ `FieldRow` ngang (nhãn và chú thích bên trái, công tắc `Switch` bên phải, chiếm trọn hàng) sao cho bấm vào nhãn cũng đổi trạng thái công tắc.

:::showcase field-toggle

## Cách dùng {#cach-dung}

```php check="Toggle,label,hint,default"
Toggle::make('is_visible')
    ->label('Hiện trên cửa hàng')
    ->hint('Tắt để tạm ẩn món bánh mà không xoá dữ liệu.')
    ->default(true);
```

## Các tuỳ chọn {#tuy-chon}

### `Toggle::make` {#make}

Khởi tạo công tắc gắn với tên cột boolean trên model.

```php check="Toggle"
Toggle::make('is_visible');
```

### `default` {#default}

Đặt giá trị boolean ban đầu (`true` hoặc `false`) trên trang tạo mới.

```php check="Toggle,default"
Toggle::make('is_visible')->default(true);
```

### `label`, `hint`, `disabled`, `required`, `placeholder`, `columnSpanFull` {#common}

Cấu hình nhãn, chú thích phụ, trạng thái khoá chỉ đọc và cờ trải rộng cột.

```php check="Toggle,label,hint,disabled,required,placeholder,columnSpanFull"
Toggle::make('is_visible')
    ->label('Mở bán')
    ->hint('Áp dụng ngay khi lưu biểu mẫu.')
    ->columnSpanFull();
```

## Kiểm thử {#kiem-thu}

```php check="Json,Saved"
$response = $this->actingAs($admin)
    ->patchJson('/admin/_records/products/1', ['is_visible' => false])
    ->assertOk();
Json::decode(Saved::class, $response->getContent());
```

:::cards
- tables/toggle-column | ToggleColumn | Cột công tắc chỉ đọc trên bảng danh sách PHP.
- tables/ternary-filter | TernaryFilter | Bộ lọc ba trạng thái Tất cả / Đúng / Sai cho cột boolean.
:::
