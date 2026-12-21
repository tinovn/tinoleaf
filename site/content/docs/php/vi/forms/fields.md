---
title: Các loại trường
navTitle: Các loại trường
groupTitle: Hướng dẫn
description: Tra cứu mười lăm lớp tạo trường nhập liệu trong PHP (Tinoleaf\Forms\Components), tuỳ chọn dùng chung, ẩn hiện visibleWhen, khoá trường disabledWhen, lớp Condition và ô chọn quan hệ.
order: 42
---

Tinoleaf bản PHP cung cấp mười lăm lớp trường trong namespace `Tinoleaf\Forms\Components`, dùng chung cho cả biểu mẫu chính của resource, trường con trong `Repeater` và hộp thoại `Action`.

## Bảng các lớp tạo trường {#bang-builder-truong}

| Lớp trường | Kiểu lưu trên model | Phương thức riêng |
| --- | --- | --- |
| `TextInput::make('name')` | Chuỗi | `->email()`, `->tel()`, `->url()`, `->maxLength($n)`, `->mono()`, `->suffix(..)`, `->default($val)` |
| `Textarea::make('description')` | Chuỗi nhiều dòng | `->rows($n)`, `->maxLength($n)`, `->default($val)` |
| `MoneyInput::make('price')` | Số nguyên đơn vị nhỏ nhất | `->currency('VND')`, `->decimals($n)`, `->min($n)` (mặc định `0`), `->max($n)`, `->default($n)` |
| `NumberInput::make('stock')` | Số nguyên hoặc số thực | `->min(..)`, `->max(..)`, `->step(..)`, `->suffix(..)`, `->default(..)` |
| `Select::make('category_id')` | Chuỗi hoặc khoá ngoại | `->option($val, $label)`, `->options(..)`, `->relationship(..)`, `->searchable()`, `->optionsUsing(..)`, `->dependsOn(..)`, `->default($val)` |
| `MultiSelect::make('allergens')` | Mảng JSON hoặc bảng nối `->belongsToMany('tags', 'name')` | `->option(..)`, `->options(..)`, `->relationship(..)`, `->belongsToMany(..)`, `->searchable()`, `->minItems(..)`, `->maxItems(..)`, `->optionsUsing(..)`, `->dependsOn(..)`, `->default(..)` |
| `CheckboxList::make('channels')` | Mảng JSON chuỗi | `->option(..)`, `->optionWithDescription(..)`, `->options(..)`, `->columns(1..3)`, `->bulkToggleable()`, `->minItems(..)`, `->maxItems(..)`, `->default(..)` |
| `Radio::make('tier')` | Chuỗi | `->option(..)`, `->optionWithDescription(..)`, `->options(..)`, `->cards()`, `->default($val)` |
| `TagsInput::make('options')` | Mảng JSON chuỗi | `->suggestions(...)`, `->maxItems(..)`, `->maxTagLength(..)`, `->default(..)` |
| `Toggle::make('is_visible')` | Boolean | `->default(bool)` |
| `DatePicker::make('due_on')` | Chuỗi ngày `YYYY-MM-DD` | `->default($ymd)` |
| `DateTimePicker::make('placed_at')` | Ngày giờ RFC 3339 theo múi giờ panel | `->default($rfc3339)` |
| `FileUpload::make('image_path')` | Chuỗi khoá tệp hoặc mảng JSON khoá | `->image()`, `->multiple()`, `->maxFiles(..)`, `->maxKb(..)`, `->acceptedTypes(...)`, `->disk(..)`, `->directory(..)` |
| `JsonInput::make('specs')` | Chuỗi JSON hoặc cột JSON | `->rows(4..30)`, `->default($json)` |
| `Repeater::make('option_groups')` | Cột JSON mảng phần tử (tối đa 2 tầng) | `->field(..)`, `->fields(..)`, `->addLabel(..)`, `->itemKey(..)`, `->itemLabel(..)`, `->lockField(..)`, `->reorderable(..)`, `->collapsible(..)`, `->cloneable(..)`, `->minItems(..)`, `->maxItems(..)`, `->columns(..)`, `->default(..)` |

## Các tuỳ chọn dùng chung trên lớp `Field` {#tuy-chon-chung}

Mọi lớp trường đều kế thừa từ `Tinoleaf\Forms\Components\Field` và có sẵn các phương thức sau (`Repeater` và `FileUpload` không phát `placeholder`):

- `->label('...')` — ghi đè nhãn tự suy từ tên cột (`category_id` mặc định thành `'Category'`).
- `->required()` — đánh dấu bắt buộc trên giao diện (giữ đồng bộ với `'required'` trong `Resource::rules()`).
- `->disabled()` — hiển thị trường ở chế độ chỉ đọc; máy chủ bỏ qua giá trị gửi lên.
- `->disabledWhen(Condition)` — khoá trường theo giá trị của một trường khác trong cùng phạm vi.
- `->visibleWhen(Condition)` — chỉ hiển thị trường khi điều kiện đúng; khi ẩn, máy chủ bỏ qua giá trị gửi lên và tính giá trị trường là `null` cho các điều kiện phụ thuộc.
- `->hint('...')` — dòng hướng dẫn phụ dưới ô nhập.
- `->placeholder('...')` — chữ gợi ý khi ô đang trống.
- `->columnSpan(1..4)` và `->columnSpanFull()` — đặt số cột chiếm dụng hoặc trải rộng hết hàng trong form nhiều cột.
- `->rules($rules)` — khai báo nhanh luật kiểm dữ liệu gắn kèm trường.

## Ẩn hiện và khoá trường theo điều kiện (`visibleWhen` & `disabledWhen`) {#disabled-when}

Gắn `->visibleWhen(Condition::...)` để ẩn hoàn toàn trường khi điều kiện sai (bộ hiển thị không vẽ, không kiểm `required`, và máy chủ bỏ qua giá trị gửi lên giống trường bị khoá):

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Textarea,label,hint,rows,maxLength,visibleWhen,Condition"
Textarea::make('hidden_reason')
    ->label('Lý do tạm ẩn')
    ->hint('Chỉ hiện khi tắt Hiện trên cửa hàng.')
    ->rows(3)
    ->maxLength(500)
    ->visibleWhen(Condition::eq('is_visible', false));
```

Gắn `->disabledWhen(Condition::...)` để giữ trường hiển thị ở trạng thái khoá trên trình duyệt và **bỏ qua giá trị gửi lên trên máy chủ** khi điều kiện đúng:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="MoneyInput,label,hint,disabledWhen,Condition"
MoneyInput::make('sale_price')
    ->label('Giá khuyến mãi')
    ->hint('Chỉ nhập khi bật Đang khuyến mãi.')
    ->disabledWhen(Condition::eq('on_sale', false));
```

### Bảng toán tử điều kiện `Tinoleaf\Forms\Condition` {#bang-toan-tu-when}

Vì PHP nhận tên trường dạng chuỗi, cùng một lớp `Condition` dùng cho biểu mẫu chính, biểu mẫu relation manager, phần tử `Repeater` (kể cả tên `itemKey` chuỗi và `lockField` boolean) và hộp thoại custom action:

| Toán tử schema | Phương thức PHP | Kiểu trường đích | Kiểu giá trị so sánh |
| --- | --- | --- | --- |
| `eq` | `Condition::eq('field', $val)` | Trường đơn trị (`text`, `textarea`, `select`, `radio`, `toggle`, `number`, `money`, `date`, `datetime`) hoặc `itemKey`/`lockField` | `toggle`/`lockField` → `bool`, `number`/`money` → số, còn lại → chuỗi |
| `neq` | `Condition::neq('field', $val)` | Trường đơn trị | Như `Condition::eq` |
| `in` | `Condition::in('field', [$v1, $v2])` | Trường đơn trị | Mảng 1..50 giá trị cùng kiểu trường đích |
| `not_in` | `Condition::notIn('field', [$v1, $v2])` | Trường đơn trị | Mảng 1..50 giá trị cùng kiểu trường đích |
| `filled` | `Condition::filled('field')` | Mọi loại trường | Không nhận giá trị (khác `null`, khác `''`, danh sách khác rỗng) |
| `blank` | `Condition::blank('field')` | Mọi loại trường | Không nhận giá trị (`null`, `''` hoặc danh sách rỗng) |

### Quy tắc khởi động và thứ tự đánh giá {#gioi-han-disabled-when}

`Panel::check()` kiểm tra lúc khởi động và dừng với hướng dẫn sửa nếu vi phạm:

- **Cùng phạm vi:** trường đích phải nằm trong cùng form chính (mọi section/tab), cùng form của relation manager, cùng hộp thoại custom action, hoặc cùng một phần tử `Repeater` (kể cả `itemKey` và `lockField`). Không được trỏ tới chính mình.
- **Xâu chuỗi:** `visibleWhen` **được phép nối chuỗi** miễn đồ thị phụ thuộc không tạo chu trình. `disabledWhen` giữ nguyên luật không xâu chuỗi (đích không được tự có `disabledWhen`) và bị cấm trên `FileUpload` hay `MultiSelect::belongsToMany`.
- **Khớp kiểu và lựa chọn tĩnh:** với `eq`, `neq`, `in`, `not_in`, trường đích phải là trường đơn trị, giá trị phải hữu hạn và khớp kiểu; nếu đích là `Select` hoặc `Radio` có `->option(..)` tĩnh thì mọi giá trị phải thuộc danh sách đã khai.

### Lưu ý cho `Resource::rules()` khi có trường ẩn hoặc khoá {#input-disabled-when}

Khi lưu (`POST`, `PATCH` trên form chính, form relation manager và hộp thoại action), máy chủ đánh giá theo thứ tự cố định: (1) gộp giá trị đang lưu (khi sửa) hoặc `->default(..)`/trống (khi tạo và hộp thoại action), đè bằng giá trị gửi lên của các trường không bị khoá tĩnh; (2) tính `visibleWhen` theo thứ tự phụ thuộc, trường đang ẩn đổi thành `null`; (3) tính `disabledWhen` trên trạng thái đó. Mọi trường đang ẩn hoặc bị khoá đều bị **loại khỏi dữ liệu gửi lên** trước khi chạy `Validator`: khi sửa giữ nguyên giá trị đang lưu; khi tạo (và hộp thoại action) dùng `->default(..)` hoặc bỏ trống. Do đó, hãy khai báo `'nullable'` hoặc `'sometimes'` trong `rules()` cho các trường có `visibleWhen` hoặc `disabledWhen`:

```php check="Condition,MoneyInput,Textarea"
public static function rules(?Model $record = null): array
{
    return [
        'on_sale' => ['sometimes', 'boolean'],
        'sale_price' => ['nullable', 'integer', 'min:0'],
        'is_visible' => ['sometimes', 'boolean'],
        'hidden_reason' => ['nullable', 'string', 'max:500'],
    ];
}
```

## Ô chọn `Select` tĩnh và theo quan hệ {#select-quan-he}

`Select::make` nhận danh sách `->option($value, $label)` cố định hoặc `->relationship($modelOrRelation, $titleColumn = 'name')`:

```php check="Select,label,option,required,relationship,searchable,hint"
Select::make('status')
    ->label('Trạng thái')
    ->option('new', 'Chờ xử lý')
    ->option('paid', 'Đã thanh toán')
    ->required();

Select::make('customer_id')
    ->label('Khách')
    ->relationship(Customer::class, 'name')
    ->searchable()
    ->hint('Để trống nếu là khách vãng lai.');
```

Khi dùng `->relationship(..)`, bộ hiển thị tải tối đa 50 lựa chọn từ `GET {path}/_options/{resource}/{field}?q=...`, lọc đồng thời qua quyền trên form (`Policy::create` hoặc `Policy::update`) và `Policy::viewAny` + `query($user)` của resource đích.

:::cards
- forms/repeater | Repeater | Danh sách cấu trúc tối đa hai tầng, cờ khoá do máy chủ giữ và điều kiện `Condition`.
- forms/json-input | JsonInput & JsonEntry | Nhập và xem dữ liệu JSON có kiểm tra cú pháp, giới hạn 65536 byte và định dạng 2 dấu cách.
- forms/validation | Kiểm tra dữ liệu | Kiểm tra giá trị gửi lên và khoá ngoại bằng Laravel `Validator`.
- core-concepts/localization-and-money | Ngôn ngữ, tiền tệ và múi giờ | Hiểu cách lưu số nguyên của `MoneyInput` và mốc thời gian RFC 3339.
:::
