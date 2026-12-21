---
title: Select
navTitle: Select
groupTitle: Trường nhập
description: Ô chọn danh sách tĩnh, Combobox quan hệ belongs_to, hoặc lựa chọn động tính trên máy chủ (optionsUsing / dependsOn) trong PHP.
order: 40.3
---

`Select::make($name)` hoạt động ở ba chế độ: khi nối chuỗi `->option($value, $label)`, bộ hiển thị vẽ hộp chọn tĩnh; khi gắn `->relationship(Category::class, 'name')`, bộ hiển thị vẽ `Combobox` tìm kiếm từ xa qua `GET {path}/_options/{resource}/{field}` (tối đa 50 lựa chọn thuộc `Resource::query($user)` và `Policy::viewAny` của resource đích); khi gắn `->optionsUsing(..)`, máy chủ tự tính danh sách lựa chọn qua `POST {path}/_options/{resource}/{field_path}` theo trạng thái biểu mẫu hiện tại (tối đa 200 lựa chọn) và kiểm lại khi lưu.

:::showcase field-select

## Cách dùng {#cach-dung}

```php check="Select,label,option,default,required,relationship,searchable"
$status = Select::make('status')
    ->label('Trạng thái')
    ->option('new', 'Chờ xử lý')
    ->option('ship', 'Đang giao')
    ->option('paid', 'Đã thanh toán')
    ->option('cancel', 'Đã huỷ')
    ->default('new')
    ->required();

$category = Select::make('category_id')
    ->label('Danh mục')
    ->relationship(Category::class, 'name')
    ->searchable()
    ->required();
```

## Các tuỳ chọn {#tuy-chon}

### `Select::make` {#make}

Khởi tạo ô chọn từ tên cột trạng thái hoặc cột khoá ngoại trên model.

```php check="Select"
Select::make('category_id');
```

### `option` và `options` {#option}

Thêm từng lựa chọn tĩnh `($value, $label)` bằng `->option(..)` hoặc truyền danh sách `Choice` / mảng kết hợp `array<string, string>` vào `->options([...])`.

```php check="Select,option"
Select::make('status')
    ->option('new', 'Chờ xử lý')
    ->option('paid', 'Đã thanh toán');
```

### `relationship` {#relationship}

Liên kết khoá ngoại tới cột tiêu đề của model đích qua `->relationship($modelOrRelation, $titleColumn = 'name')`. Bước khởi động bắt buộc model đích có resource trong panel; khi ghi, khoá ngoại nằm ngoài `query($user)` của resource đích bị chặn với lỗi `422`.

```php check="Select,relationship"
Select::make('category_id')->relationship(Category::class, 'name');
```

### `optionsUsing` và `dependsOn` {#options-using}

Tính danh sách lựa chọn động trên máy chủ theo trạng thái hiện tại của biểu mẫu hoặc hộp thoại action. Dùng cho trường `Select` không gắn quan hệ.

```php check="Select,optionsUsing,OptionsContext,Choice,dependsOn,searchable"
Select::make('sub_state')
    ->label('Trạng thái phụ')
    ->searchable()
    ->optionsUsing(static fn (OptionsContext $oc): array => [
        new Choice('ready', 'Sẵn sàng'),
    ])
    ->dependsOn('state');
```

- **Ngữ cảnh `Tinoleaf\Forms\OptionsContext`:**
  - `$oc->user` (`Authenticatable`) và `$oc->locale` (`Locale`): người dùng và ngôn ngữ của panel.
  - `$oc->record` (`?string`): khoá bản ghi đang sửa hoặc bản ghi của action — chỉ khác `null` sau khi máy chủ đã xác minh quyền `Policy::update` (biểu mẫu sửa) hoặc `canRun` (action bản ghi); bằng `null` trên biểu mẫu tạo và action không gắn bản ghi.
  - `$oc->form` (`array<string, mixed>`): giá trị hiện tại của cả biểu mẫu hoặc hộp thoại (do trình duyệt gửi ở `POST _options` nên chỉ dùng để lọc; khi lưu là thân đã chuẩn hoá).
  - `$oc->item` (`?array`) và `$oc->itemIndex` (`list<int>`): phần tử Repeater đang chứa trường và vị trí 0-based tối đa 2 tầng (ví dụ `[1]` hoặc `[1, 0]`); rỗng ngoài Repeater.
  - `$oc->q` (`string`): chuỗi tìm kiếm (≤ 100 ký tự). Máy chủ tiếp tục lọc theo `$oc->q` không phân biệt hoa thường và dấu tiếng Việt trên `label`, rồi giới hạn tối đa `200` lựa chọn. Nếu callback ném ngoại lệ, máy chủ ghi log và trả `500` chung (không lộ chi tiết).
- **`dependsOn(string ...$fields)`:** liệt kê `1..10` tên trường cùng phạm vi. Khi giá trị của chúng đổi, bộ hiển thị tự gọi lại `POST {path}/_options/{resource}/{field_path}`.
- **Nơi dùng được & kiểm khởi động:** dùng được trên biểu mẫu chính, bên trong phần tử Repeater (cả 2 tầng) và trong hộp thoại custom action; **không** dùng được trong biểu mẫu `RelationManager`. `Panel::check()` dừng khởi động nếu kết hợp `optionsUsing` với `relationship` hoặc `option` tĩnh, đặt `dependsOn` mà thiếu `optionsUsing`, trỏ chính mình, trùng tên, vượt quá 10 trường hoặc trỏ trường ngoài cùng phạm vi.
- **Kiểm lại khi lưu:** khi gọi `POST`/`PATCH _records` (cả biểu mẫu chính lẫn mọi phần tử Repeater) hoặc `POST _action` có hộp thoại, với mỗi trường `optionsUsing` đang hiện, không bị khoá và có giá trị, máy chủ gọi lại callback với thân đã chuẩn hoá (`$oc->q` rỗng). Giá trị nằm ngoài danh sách trả về bị chặn `422` đúng đường dẫn của ô (ví dụ `option_groups.1.show_if_value`); giá trị rỗng để luật `required` quyết định.

Ví dụ thực tế trong Shop PHP (`option_groups` của `ProductResource`):

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Select,Condition,OptionsContext,Choice,label,hint,placeholder,visibleWhen,searchable,optionsUsing,dependsOn"
Select::make('show_if_group')
    ->label('Hiện khi chọn nhóm')
    ->hint('Chỉ liệt kê các nhóm đứng trước nhóm này trong cùng biểu mẫu.')
    ->placeholder('Luôn hiện')
    ->optionsUsing(static fn (OptionsContext $oc): array => self::precedingOptionGroups($oc));

Select::make('show_if_value')
    ->label('Hiện khi chọn giá trị')
    ->visibleWhen(Condition::filled('show_if_group'))
    ->placeholder('Chọn giá trị của nhóm trên')
    ->searchable()
    ->optionsUsing(static fn (OptionsContext $oc): array => self::selectedGroupValues($oc))
    ->dependsOn('show_if_group');
```

### `searchable` {#searchable}

Bật gõ tìm kiếm từ xa (`?q=` cho `relationship`, hoặc `q` trong thân `POST _options` cho `optionsUsing`).

```php check="Select,relationship,searchable"
Select::make('category_id')
    ->relationship(Category::class, 'name')
    ->searchable();
```

### `default` {#default}

Đặt khoá lựa chọn mặc định dạng chuỗi cho trang tạo mới.

```php check="Select,default"
Select::make('status')->default('new');
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Đầy đủ các phương thức cấu hình chung của trường biểu mẫu PHP.

```php check="Select,label,required,disabled,hint,placeholder,columnSpanFull"
Select::make('category_id')
    ->label('Danh mục bánh')
    ->placeholder('Chọn danh mục')
    ->hint('Chỉ liệt kê danh mục tài khoản được phép xem.')
    ->required()
    ->columnSpanFull();
```

## Kiểm thử {#kiem-thu}

```php check="Json,Options"
$response = $this->actingAs($admin)
    ->getJson('/admin/_options/products/category_id?q=banh')
    ->assertOk();
Json::decode(Options::class, $response->getContent());
```

:::cards
- tables/select-filter | SelectFilter | Bộ lọc danh sách và dải chip trên bảng dữ liệu PHP.
- resources/scoping | Phạm vi dòng | Cơ chế chống gán khoá ngoại ra ngoài phạm vi `Resource::query($user)`.
:::
