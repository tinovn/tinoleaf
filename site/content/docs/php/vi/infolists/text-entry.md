---
title: TextEntry
navTitle: TextEntry
groupTitle: Mục xem chi tiết
description: Mục văn bản chỉ đọc trong PHP hỗ trợ chữ đơn cách mono, nút sao chép copyable, chữ giữ chỗ placeholder, liên kết url/download, quan hệ belongs_to và trải rộng cả hàng.
order: 55.1
---

`TextEntry::make($column)` hiển thị bất kỳ cột nào của model Eloquent dưới dạng văn bản thuần chỉ đọc, hỗ trợ phông đơn cách `->mono()`, nút sao chép `->copyable()`, chuỗi giữ chỗ `->placeholder(..)` khi giá trị rỗng hoặc `null`, liên kết `->url(..)` / `->download()`, và nạp tiêu đề quan hệ `->relationship(..)`.

:::showcase entry-text

## Cách dùng {#cach-dung}

```php check="InfolistSection,TextEntry,entry,label,mono,copyable,placeholder,relationship,columnSpanFull"
InfolistSection::make('Thông tin đơn hàng')
    ->entry(TextEntry::make('code')->label('Mã đơn')->mono()->copyable())
    ->entry(
        TextEntry::make('customer_id')
            ->label('Khách hàng')
            ->relationship(Customer::class, 'name')
            ->placeholder('Khách lẻ')
    )
    ->entry(
        TextEntry::make('note')
            ->label('Ghi chú')
            ->placeholder('Không có ghi chú')
            ->columnSpanFull()
    );
```

## Các tuỳ chọn {#tuy-chon}

### `TextEntry::make` {#make}

Khởi tạo mục văn bản từ tên cột trên model.

```php check="TextEntry"
TextEntry::make('code');
```

### `label` {#label}

Đặt nhãn hiển thị cạnh hoặc phía trên giá trị. Nếu bỏ qua, Tinoleaf tự suy từ tên cột (`customer_id` → `Customer`).

```php check="TextEntry,label"
TextEntry::make('code')->label('Mã đơn');
```

### `mono` {#mono}

Hiển thị giá trị bằng phông chữ đơn cách `JetBrains Mono`, phù hợp cho mã đơn, SKU hoặc số điện thoại.

```php check="TextEntry,mono"
TextEntry::make('code')->mono();
```

### `copyable` {#copyable}

Thêm nút sao chép nhanh bên cạnh giá trị kèm nhãn trợ năng rõ nghĩa.

```php check="TextEntry,copyable"
TextEntry::make('code')->copyable();
```

### `placeholder` {#placeholder}

Đặt chuỗi văn bản màu mờ hiển thị khi giá trị là `null` hoặc chuỗi rỗng (mặc định hiển thị `—`).

```php check="TextEntry,placeholder"
TextEntry::make('phone')->placeholder('Chưa cập nhật');
```

### `relationship` {#relationship}

Đổi khoá ngoại sang cột tiêu đề của model đích qua `->relationship($modelOrRelation, $titleColumn = 'name')`, truy vấn qua `query($user)` và `Policy::viewAny` của resource đích. Khoá JSON phát ra có dạng `<tên_quan_hệ>.<cột_tiêu_đề>` (ví dụ `customer.name`); nếu thiếu quyền xem resource đích, giá trị trả `null` và hiển thị `placeholder` hoặc `—`.

```php check="TextEntry,relationship"
TextEntry::make('customer_id')->relationship(Customer::class, 'name');
```

### `url` và `download` {#url-download}

Gắn liên kết cho mục xem bằng `->url(fn (Model $record): ?string)` (trả `''` hoặc `null` khi bản ghi không có liên kết); thêm `->download()` để đánh dấu `link: "download"` (bộ hiển thị vẽ `<a href download>` đi thẳng không qua router SPA, phù hợp để trỏ thẳng tới route `_files` sẵn có của panel). Máy chủ gửi URL trong `InfolistRecord._urls`.

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="TextEntry,label,placeholder,url,download"
TextEntry::make('image_path')
    ->label('Tải ảnh gốc')
    ->placeholder('Chưa có ảnh')
    ->url(static fn (Product $product): string => $product->image_path ? "/admin/_files/products/{$product->id}/image_path" : '')
    ->download();
```

- **Luật URL:** bắt đầu bằng `/`, ký tự thứ hai không phải `/`, không chứa `\`, không chứa khoảng trắng hay ký tự điều khiển, dài tối đa `2048` ký tự. URL sai luật bị máy chủ bỏ khỏi `_urls` kèm một dòng `warn` và bộ hiển thị kiểm lại trước khi vẽ.
- **Kiểm lúc khởi động:** gọi `->download()` khi chưa đặt `->url(..)` sẽ dừng khởi động tại `Panel::check()`.

### `columnSpanFull` {#column-span-full}

Cho mục chiếm trọn một hàng ngang bên trong `InfolistSection` nhiều cột (`2` hoặc `3` cột).

```php check="TextEntry,columnSpanFull"
TextEntry::make('email')->columnSpanFull();
```

:::cards
- infolists | Infolist | Tổ chức thẻ `InfolistSection` và cột phụ `->aside()`.
- tables/text-column | TextColumn | Cột văn bản tương ứng trên bảng danh sách PHP.
:::
