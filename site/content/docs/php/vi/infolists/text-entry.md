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

Đặt chuỗi văn bản màu mờ hiển thị khi giá trị là `null` hoặc chuỗi rỗng (mặc định: chữ của `->emptyEntryText('Chưa có')` ở [panel](/vi/docs/php/0.x/panels), hoặc `—`).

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

{{php-snippet:product-download-entry}}

- **Luật URL:** bắt đầu bằng `/`, ký tự thứ hai không phải `/`, không chứa `\`, không chứa khoảng trắng hay ký tự điều khiển, dài tối đa `2048` ký tự. URL sai luật bị máy chủ bỏ khỏi `_urls` kèm một dòng `warn` và bộ hiển thị kiểm lại trước khi vẽ.
- **Kiểm lúc khởi động:** gọi `->download()` khi chưa đặt `->url(..)` sẽ dừng khởi động tại `Panel::check()`.

### `externalUrl` {#external-url}

Đi cùng `->url(..)` để mở trang của nơi khác: giá trị thành liên kết mở thẻ mới (`rel="noopener noreferrer"`), có biểu tượng nhỏ và chữ cho người dùng trình đọc màn hình báo là mở ra ngoài.

```php check="TextEntry,label,url,externalUrl"
TextEntry::make('link')
    ->label('Bài viết')
    ->url(fn (Post $post): string => $post->link)
    ->externalUrl();
```

- Chỉ nhận địa chỉ `https://` đầy đủ. `->externalUrlWithHttp()` nhận thêm `http://`.
- `javascript:`, `data:`, đường dẫn trong ứng dụng, địa chỉ hỏng hoặc có tên người dùng, mật khẩu thì hiện chữ thường. Máy chủ ghi nhật ký tên trường và luật, mỗi lượt gọi một lần, không ghi địa chỉ vì có thể chứa mật khẩu. Trình duyệt kiểm lại lần nữa.
- `->externalUrl()` thay cho `->download()`, và ứng dụng không khởi động nếu thiếu `->url(..)`.

### `columnSpanFull` {#column-span-full}

Cho mục chiếm trọn một hàng ngang bên trong `InfolistSection` nhiều cột (`2` hoặc `3` cột).

```php check="TextEntry,columnSpanFull"
TextEntry::make('email')->columnSpanFull();
```

:::cards
- infolists | Infolist | Tổ chức thẻ `InfolistSection` và cột phụ `->aside()`.
- tables/text-column | TextColumn | Cột văn bản tương ứng trên bảng danh sách PHP.
:::
