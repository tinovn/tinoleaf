---
title: JsonInput & JsonEntry
navTitle: JsonInput & JsonEntry
groupTitle: Trường nhập
description: Trường nhập liệu JsonInput trên biểu mẫu và mục xem chỉ đọc JsonEntry trên infolist trong PHP, hỗ trợ kiểm tra cú pháp theo ngôn ngữ panel, giới hạn 65536 byte và định dạng 2 dấu cách.
order: 40.86
---

`JsonInput::make($name)` cho phép nhập và chỉnh sửa dữ liệu JSON trong biểu mẫu tạo/sửa và hộp thoại action, còn `JsonEntry::make($column)` hiển thị dữ liệu JSON chỉ đọc trên trang xem chi tiết (`Infolist`). Cả hai hoạt động thống nhất trên SQLite, PostgreSQL và MySQL / MariaDB.

## Dùng trên biểu mẫu (`JsonInput`) {#json-input}

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="JsonInput,label,hint,rows,columnSpanFull"
JsonInput::make('specs')
    ->label('Thuộc tính kỹ thuật')
    ->hint('Định dạng JSON: khối lượng, đường kính, hướng dẫn bảo quản.')
    ->rows(8)
    ->columnSpanFull();
```

## Dùng trên infolist (`JsonEntry`) {#json-entry}

`JsonEntry` cũng là cách chuẩn để hiển thị dữ liệu của cột `Repeater` trên trang xem chi tiết (không có entry riêng cho Repeater):

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="JsonEntry,label,placeholder,columnSpanFull"
JsonEntry::make('specs')
    ->label('Thuộc tính kỹ thuật')
    ->placeholder('Chưa có thuộc tính')
    ->columnSpanFull();

JsonEntry::make('option_groups')
    ->label('Nhóm lựa chọn')
    ->placeholder('Chưa có nhóm lựa chọn')
    ->columnSpanFull();
```

## Kiểu cột hỗ trợ {#kieu-cot-ho-tro}

`JsonInput::make($name)` và `JsonEntry::make($column)` hoạt động với cả cột `json`/`jsonb` lẫn cột `text` lưu chuỗi JSON trên model Eloquent (cast `'array'` hoặc chuỗi). Trong hộp thoại custom action, dùng trực tiếp `JsonInput::make('payload')`.

## Các tuỳ chọn {#tuy-chon}

### `rows` {#rows}

Đặt số dòng hiển thị của vùng soạn thảo JSON (`4..30`, mặc định `8`; `Panel::check()` dừng khởi động nếu ngoài khoảng này).

```php check="JsonInput,label,rows"
JsonInput::make('specs')
    ->label('Thuộc tính kỹ thuật')
    ->rows(8);
```

### `default` {#default}

Đặt chuỗi JSON mặc định khi tạo bản ghi mới (`JsonInput::default` kiểm tra cú pháp ngay lúc khởi tạo và dừng nếu chuỗi không hợp lệ).

```php check="JsonInput,default"
JsonInput::make('specs')->default('{}');
```

### `placeholder` trên `JsonEntry` {#placeholder}

Hiển thị chữ giữ chỗ khi giá trị cột là `null` trên trang xem chi tiết.

```php check="JsonEntry,label,placeholder"
JsonEntry::make('specs')
    ->label('Thuộc tính kỹ thuật')
    ->placeholder('Chưa khai báo');
```

## Kiểm tra cú pháp, giới hạn và định dạng {#kiem-tra-va-dinh-dang}

- **Đọc ra (`_records/{resource}/{key}` và `_infolist/{resource}/{key}`):** máy chủ trả chuỗi JSON đã định dạng thụt lề 2 dấu cách (`JsonInput::format(...)`); giá trị `null` vẫn trả `null`.
- **Chuỗi rỗng khi lưu:** gửi chuỗi rỗng `''` (hoặc chỉ có khoảng trắng) được xem là trống (`null`), áp `'required'` trong `Resource::rules()` nếu khai báo.
- **Sai cú pháp JSON:** trả `422` ngay ở khoá của trường, theo `Panel::locale` (`"Nội dung JSON không hợp lệ..."` khi `Locale::Vi`, `"Invalid JSON..."` khi `Locale::En`).
- **Giới hạn kích thước:** tối đa `65536` byte (`JsonInput::MAX_BYTES`); vượt quá trả `422` (`"Nội dung JSON tối đa 65536 byte."`).
- **Lưu gọn:** trước khi chạy `Validator`, máy chủ phân tích và chuẩn hoá thành JSON gọn qua `JsonInput::compact(...)` (không giữ khoảng trắng thừa của người nhập).

## Kiểm thử {#kiem-thu}

```php check="Json,ValidationError"
$response = $this->actingAs($admin)
    ->postJson('/admin/_records/products', [
        'name' => 'Bánh',
        'specs' => '{bad',
    ])
    ->assertUnprocessable();
Json::decode(ValidationError::class, $response->getContent());
```

:::cards
- forms/repeater | Repeater | Soạn danh sách cấu trúc tối đa 2 tầng, hiển thị lại trên trang xem bằng `JsonEntry`.
- forms/fields | Các loại trường | Xem bảng đủ mười lăm lớp trường, `visibleWhen` và `disabledWhen`.
- infolists | Infolist | Tổ chức trang xem chi tiết chỉ đọc với tám loại mục hiển thị.
:::
