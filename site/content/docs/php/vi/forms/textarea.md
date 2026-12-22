---
title: Textarea
navTitle: Textarea
groupTitle: Trường nhập
description: Ô nhập văn bản nhiều dòng tự trải rộng trọn hàng trong PHP, tích hợp bộ đếm ký tự trực tiếp khi khai báo maxLength.
order: 40.2
---

`Textarea::make($name)` gắn với cột văn bản dài, luôn chiếm trọn hàng trong lưới của `Section` và tự động hiện bộ đếm ký tự trực tiếp khi gắn `->maxLength(..)`.

:::showcase field-textarea

## Cách dùng {#cach-dung}

```php check="Textarea,label,placeholder,hint,rows,maxLength"
Textarea::make('description')
    ->label('Mô tả sản phẩm')
    ->placeholder('Nguyên liệu, hương vị và hướng dẫn bảo quản...')
    ->hint('Hiển thị ở trang chi tiết món bánh.')
    ->rows(4)
    ->maxLength(10_000);
```

## Các tuỳ chọn {#tuy-chon}

### `Textarea::make` {#make}

Khởi tạo ô văn bản nhiều dòng gắn với tên cột chuỗi.

```php check="Textarea"
Textarea::make('description');
```

### `label`, `required`, `disabled` {#state}

Đặt nhãn hiển thị, đánh dấu bắt buộc hoặc khoá không cho chỉnh sửa.

```php check="Textarea,label,required,disabled"
Textarea::make('note')->label('Ghi chú đơn hàng')->required();
Textarea::make('note')->disabled();
```

### `hint`, `placeholder`, `columnSpanFull` {#assist}

Gắn chú thích trợ năng, gợi ý mờ khi trống và cờ trải rộng toàn hàng.

```php check="Textarea,hint,placeholder,columnSpanFull"
Textarea::make('description')
    ->placeholder('Nhập mô tả...')
    ->hint('Tối đa 500 ký tự.')
    ->columnSpanFull();
```

### `rows` {#rows}

Đặt số dòng hiển thị mặc định của vùng nhập (mặc định `4`).

```php check="Textarea,rows"
Textarea::make('description')->rows(6);
```

### `maxLength` và `characterCount` {#max-length}

Giới hạn số ký tự Unicode tối đa và bật sẵn bộ đếm `{đã gõ} / {tối đa}` theo mã điểm Unicode. Gọi `->characterCount(false)` nếu muốn ẩn bộ đếm:

```php check="Textarea,maxLength,characterCount"
Textarea::make('description')->maxLength(500);
Textarea::make('note')->maxLength(300)->characterCount(false);
```

### `default` {#default}

Điền sẵn nội dung khởi tạo trên biểu mẫu tạo mới.

```php check="Textarea,default"
Textarea::make('note')->default('Giao giờ hành chính.');
```

## Kiểm thử {#kiem-thu}

```php check="Json,Saved"
$response = $this->actingAs($admin)
    ->patchJson('/admin/_records/products/1', ['description' => 'Bánh nướng mới trong ngày.'])
    ->assertOk();
Json::decode(Saved::class, $response->getContent());
```

:::cards
- forms/text-input | TextInput | Ô chữ một dòng cho tên, email, SKU và đường dẫn.
- forms/section | Section | Gom `TextInput` và `Textarea` vào khu chính của biểu mẫu.
:::
