---
title: TernaryFilter
navTitle: TernaryFilter
groupTitle: Bộ lọc
description: Bộ lọc ba trạng thái (Tất cả, Đúng, Sai) cho cột boolean trong PHP với nhãn hiển thị tuỳ biến.
order: 50.8
---

`TernaryFilter::make($column)` lọc cột boolean giữa ba trạng thái: không lọc (rỗng), `'true'` hoặc `'false'` (giá trị khác bị từ chối với mã `422`).

:::showcase filter-ternary

## Cách dùng {#cach-dung}

```php check="TernaryFilter,label,trueLabel,falseLabel"
TernaryFilter::make('is_visible')
    ->label('Trên cửa hàng')
    ->trueLabel('Đang hiện')
    ->falseLabel('Đang ẩn');
```

## Các tuỳ chọn {#tuy-chon}

### `TernaryFilter::make` {#make}

Khởi tạo bộ lọc ba trạng thái từ tên cột boolean.

```php check="TernaryFilter"
TernaryFilter::make('is_visible');
```

### `label` {#label}

Đặt tiêu đề của bộ lọc trên thanh `FilterBar`.

```php check="TernaryFilter,label"
TernaryFilter::make('is_visible')->label('Trên cửa hàng');
```

### `trueLabel` và `falseLabel` {#custom-labels}

Đổi nhãn mặc định `'Có'` / `'Không'` sang cụm từ sát nghĩa nghiệp vụ.

```php check="TernaryFilter,trueLabel,falseLabel"
TernaryFilter::make('is_visible')
    ->trueLabel('Đang hiện')
    ->falseLabel('Đang ẩn');
```

### `default` {#default}

Đặt trạng thái mặc định (`true` hoặc `false`) mà bộ hiển thị áp qua URL khi người dùng mở bảng lần đầu chưa có `filter[<tên>]`. Máy chủ **không** tự áp mặc định; tham số rỗng `?filter[<tên>]=` được bỏ qua (không lọc, trả `200` trên cả `_rows` lẫn `_export`).

```php file="php/examples/shop/app/Tinoleaf/Warehouse/Resources/StockResource.php" check="TernaryFilter,label,trueLabel,falseLabel,default"
TernaryFilter::make('is_visible')
    ->label('Đang bán')
    ->trueLabel('Đang bán')
    ->falseLabel('Tạm ẩn')
    ->default(true);
```

## Kiểm thử {#kiem-thu}

```php check="Json,Rows,ValidationError"
$ok = $this->actingAs($admin)->getJson('/admin/_rows/products?filter[is_visible]=false')->assertOk();
Json::decode(Rows::class, $ok->getContent());

$this->actingAs($admin)->getJson('/admin/_rows/products?filter[is_visible]=')->assertOk();

$bad = $this->actingAs($admin)->getJson('/admin/_rows/products?filter[is_visible]=invalid')->assertUnprocessable();
Json::decode(ValidationError::class, $bad->getContent());
```

:::cards
- tables/select-filter | SelectFilter | Bộ lọc theo danh sách lựa chọn hoặc quan hệ `belongs_to`.
- tables/toggle-column | ToggleColumn | Cột công tắc chỉ đọc hiển thị giá trị boolean trên bảng PHP.
:::
