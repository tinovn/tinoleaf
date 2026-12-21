---
title: SelectFilter
navTitle: SelectFilter
groupTitle: Bộ lọc
description: Bộ lọc danh sách thả xuống, dải nút chip hoặc quan hệ từ xa cho bảng PHP, luôn ràng buộc tham số truy vấn an toàn.
order: 50.7
---

`SelectFilter::make($column)` lọc dòng bảng theo tham số `?filter[<tên_cột>]=<giá_trị>`. Bạn có thể nối chuỗi `->option($value, $label)` tĩnh (hiển thị dạng hộp thả xuống hoặc dải nút bấm nhanh `->chips()`) hoặc nạp từ xa theo `->relationship(..)` qua `_options`.

:::showcase filter-select

## Cách dùng {#cach-dung}

```php check="Table,SelectFilter,filter,label,option,chips,relationship,searchable"
Table::make()
    ->filter(
        SelectFilter::make('status')
            ->label('Trạng thái')
            ->option('new', 'Chờ xử lý')
            ->option('ship', 'Đang giao')
            ->option('paid', 'Đã thanh toán')
            ->chips(),
    )
    ->filter(
        SelectFilter::make('category_id')
            ->label('Danh mục')
            ->relationship(Category::class, 'name')
            ->searchable(),
    );
```

## Các tuỳ chọn {#tuy-chon}

### `SelectFilter::make` {#make}

Khởi tạo bộ lọc từ tên cột trạng thái hoặc khoá ngoại trên model. Các tên bộ lọc chưa khai báo đều bị từ chối với mã `422`.

```php check="SelectFilter"
SelectFilter::make('category_id');
```

### `label` {#label}

Đặt nhãn hiển thị trên hộp lọc và viên trạng thái đang lọc.

```php check="SelectFilter,label"
SelectFilter::make('category_id')->label('Danh mục');
```

### `option` và `options` {#option}

Thêm từng lựa chọn tĩnh `($value, $label)` bằng `->option(..)` hoặc truyền danh sách `Choice` / mảng kết hợp vào `->options([...])`.

```php check="SelectFilter,option"
SelectFilter::make('status')
    ->option('new', 'Chờ xử lý')
    ->option('paid', 'Đã thanh toán');
```

### `chips` {#chips}

Hiển thị bộ lọc tĩnh đầu tiên thành dải nút chip bấm một chạm ngay trên thanh `FilterBar`.

```php check="SelectFilter,option,chips"
SelectFilter::make('status')
    ->option('new', 'Chờ xử lý')
    ->option('paid', 'Đã thanh toán')
    ->chips();
```

### `relationship` và `searchable` {#relationship}

Nạp tối đa 50 lựa chọn từ `GET {path}/_options/{resource}/{field}` qua `query($user)` và `Policy::viewAny` của resource đích, hỗ trợ tìm kiếm từ xa khi bật `->searchable()`.

```php check="SelectFilter,relationship,searchable"
SelectFilter::make('category_id')
    ->relationship(Category::class, 'name')
    ->searchable();
```

### `default` {#default}

Đặt giá trị mặc định cho bộ lọc khi người dùng mở trang danh sách lần đầu chưa có tham số `filter[<tên>]` trên URL. Nếu bộ lọc có `->option(..)` tĩnh, `Panel::check()` dừng khởi động khi giá trị `default` không nằm trong danh sách lựa chọn.

```php check="SelectFilter,option,default"
SelectFilter::make('status')
    ->option('new', 'Chờ xử lý')
    ->option('paid', 'Đã thanh toán')
    ->default('new');
```

Máy chủ **không** tự áp giá trị mặc định khi yêu cầu `_rows` hoặc `_export` không gửi tham số; bộ hiển thị tự áp `default` vào URL. Khi người dùng xoá bộ lọc, tham số rỗng `?filter[<tên>]=` được máy chủ bỏ qua (không lọc theo cột đó, trả `200` trên cả `_rows` lẫn `_export`).

## Kiểm thử {#kiem-thu}

```php check="Json,Rows,ValidationError"
$ok = $this->actingAs($admin)->getJson('/admin/_rows/products?filter[category_id]=1')->assertOk();
Json::decode(Rows::class, $ok->getContent());

$this->actingAs($admin)->getJson('/admin/_rows/products?filter[category_id]=')->assertOk();

$bad = $this->actingAs($admin)->getJson('/admin/_rows/products?filter[undeclared]=1')->assertUnprocessable();
Json::decode(ValidationError::class, $bad->getContent());
```

:::cards
- tables/ternary-filter | TernaryFilter | Bộ lọc ba trạng thái Tất cả / Đúng / Sai cho cột boolean.
- forms/select | Select | Ô chọn tĩnh và `Combobox` quan hệ trên biểu mẫu PHP.
:::
