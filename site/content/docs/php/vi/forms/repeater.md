---
title: Repeater
navTitle: Repeater
groupTitle: Trường nhập
description: Trường danh sách cấu trúc Repeater trong PHP — lồng tối đa hai tầng, khoá phần tử do máy chủ giữ, điều kiện Condition và tám luật chuẩn hoá trên máy chủ.
order: 40.87
---

`Repeater::make($name)` cho phép soạn danh sách các mục có cấu trúc ngay trong biểu mẫu tạo/sửa của resource và biểu mẫu của relation manager (tối đa **2 tầng** lồng nhau bằng chính `Repeater::make(...)`). Mọi mục lưu thành mảng JSON trong một cột JSON của model Eloquent (cast `'array'`).

## Ví dụ thực tế trên `ProductResource` {#vi-du-shop}

Ứng dụng mẫu Shop PHP dùng `Repeater::make('option_groups')` cho nhóm lựa chọn sản phẩm (2 tầng: nhóm lựa chọn → danh sách giá trị), có cờ khoá `locked`, điều kiện ẩn hiện `visibleWhen`, khoá trường con `disabledWhen` và lựa chọn phụ thuộc `optionsUsing` / `dependsOn`:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Repeater,TextInput,Select,Condition,OptionsContext,label,hint,columnSpanFull,addLabel,itemKey,itemLabel,lockField,collapsible,cloneable,minItems,maxItems,columns,field,required,maxLength,disabledWhen,visibleWhen,default,option,placeholder,searchable,optionsUsing,dependsOn"
Repeater::make('option_groups')
    ->label('Nhóm lựa chọn')
    ->hint('Nhóm đã có đơn hàng được khoá bởi máy chủ và không thể xoá.')
    ->columnSpanFull()
    ->addLabel('Thêm nhóm lựa chọn')
    ->itemKey('code')
    ->itemLabel('name')
    ->lockField('locked')
    ->collapsible()
    ->cloneable()
    ->maxItems(10)
    ->columns(2)
    ->field(TextInput::make('name')->label('Tên nhóm')->required()->maxLength(80))
    ->field(
        Select::make('display')
            ->label('Kiểu hiển thị')
            ->required()
            ->disabledWhen(Condition::eq('locked', true))
            ->default('buttons')
            ->option('buttons', 'Nút chọn')
            ->option('dropdown', 'Danh sách thả')
            ->option('swatch', 'Ô màu'),
    )
    ->field(
        TextInput::make('swatch_note')
            ->label('Ghi chú ô màu')
            ->visibleWhen(Condition::eq('display', 'swatch'))
            ->columnSpanFull(),
    )
    ->field(
        Select::make('show_if_group')
            ->label('Hiện khi chọn nhóm')
            ->placeholder('Luôn hiện')
            ->optionsUsing(static fn (OptionsContext $oc): array => self::precedingOptionGroups($oc)),
    )
    ->field(
        Select::make('show_if_value')
            ->label('Hiện khi chọn giá trị')
            ->visibleWhen(Condition::filled('show_if_group'))
            ->placeholder('Chọn giá trị của nhóm trên')
            ->searchable()
            ->optionsUsing(static fn (OptionsContext $oc): array => self::selectedGroupValues($oc))
            ->dependsOn('show_if_group'),
    )
    ->field(
        Repeater::make('values')
            ->label('Giá trị lựa chọn')
            ->visibleWhen(Condition::in('display', ['buttons', 'dropdown']))
            ->columnSpanFull()
            ->addLabel('Thêm giá trị')
            ->itemKey('code')
            ->itemLabel('label')
            ->lockField('locked')
            ->minItems(1)
            ->maxItems(30)
            ->field(TextInput::make('label')->label('Nhãn')->required()->maxLength(40)),
    );
```

## Kiểu cột hỗ trợ {#kieu-cot-ho-tro}

Cột `Repeater` lưu mảng các đối tượng JSON trong một cột JSON thực trên cơ sở dữ liệu (khai báo `'option_groups' => 'array'` trong `$casts` của model Eloquent).

## Các phương thức cấu hình {#phuong-thuc}

| Phương thức | Mặc định | Công dụng |
| --- | --- | --- |
| `->field($field)` / `->fields([...])` | Bắt buộc (`1..30`) | Thêm trường con (`Tinoleaf\Forms\Components\*` hoặc `Repeater` tầng 2) |
| `->addLabel('...')` | Mặc định giao diện | Nhãn nút thêm mục mới |
| `->itemKey('code')` | Không đặt | Khoá chuỗi do ứng dụng đặt để khớp mục cũ khi sửa |
| `->itemLabel('name')` | Không đặt | Tên trường con (không phải Repeater) hiển thị làm tiêu đề mục |
| `->lockField('locked')` | Không đặt | Cờ boolean do máy chủ giữ; mục `true` không thể bị xoá; cần khai kèm `itemKey` |
| `->reorderable(bool)` | `true` | Bật/tắt kéo thả và nút chuyển lên/xuống giữa các mục |
| `->collapsible(bool)` | `false` | Cho phép thu gọn / mở rộng từng mục |
| `->cloneable(bool)` | `false` | Cho phép nhân bản một mục (bỏ `item_key` ở bản sao) |
| `->minItems($n)` | Không đặt (`0..200`) | Số mục tối thiểu khi lưu (`->required()` yêu cầu ít nhất `1`) |
| `->maxItems($n)` | Trần máy chủ `200` | Số mục tối đa khi lưu (`1..200`) |
| `->columns($n)` | `1` | Số cột lưới (`1..4`) cho các trường con bên trong mỗi mục |
| `->default($items)` | Rỗng | Danh sách mảng phần tử hoặc `RepeaterItem` khởi tạo trên trang tạo mới |

`Repeater` hỗ trợ các tuỳ chọn chung `->label(..)`, `->required()`, `->disabled()`, `->disabledWhen(..)`, `->visibleWhen(..)`, `->hint(..)`, `->columnSpan(..)`, `->columnSpanFull()`, và không phát `placeholder`.

## Trường con và điều kiện trong phần tử {#truong-con}

Bên trong `Repeater`, dùng trực tiếp các lớp trường `TextInput`, `Textarea`, `Select` (tĩnh hoặc `optionsUsing`), `Radio`, `Toggle`, `NumberInput`, `MoneyInput`, `DatePicker`, `DateTimePicker`, `MultiSelect` (tĩnh hoặc `optionsUsing`), `CheckboxList`, `TagsInput`, hoặc `Repeater` (tầng 2).

Điều kiện `->visibleWhen(..)` và `->disabledWhen(..)` trên trường con dùng cùng lớp `Condition` trỏ tới trường anh em trong cùng phần tử, hoặc tới tên `itemKey` (kiểu chuỗi) và `lockField` (kiểu boolean):

```php check="Repeater,label,visibleWhen,Condition,itemKey,lockField,field,TextInput,disabledWhen,required,maxLength"
Repeater::make('values')
    ->label('Giá trị lựa chọn')
    ->visibleWhen(Condition::in('display', ['buttons', 'dropdown']))
    ->itemKey('code')
    ->lockField('locked')
    ->field(
        TextInput::make('label')
            ->label('Nhãn')
            ->required()
            ->maxLength(40)
            ->disabledWhen(Condition::eq('locked', true)),
    );
```

## Lựa chọn phụ thuộc trong phần tử {#lua-chon-phu-thuoc}

Trường con `Select` và `MultiSelect` bên trong `Repeater` (cả hai tầng, trên biểu mẫu chính của resource — không hỗ trợ trong `RelationManager`) có thể dùng `->optionsUsing(..)` và `->dependsOn(..)`. Khi người dùng đổi trường phụ thuộc cùng phần tử, bộ hiển thị gọi `POST {path}/_options/{resource}/{field_path}` với đường dẫn chấm không chứa chỉ số (ví dụ `option_groups.show_if_value`), gửi kèm `form`, `item` và `item_index` (`[1]` hoặc `[1, 0]`). Khi lưu, máy chủ gọi lại callback cho từng phần tử đang hiện và không bị khoá rồi trả `422` đúng đường dẫn ô (như `option_groups.1.show_if_value`) nếu giá trị ngoài danh sách.

## Kiểm tra lúc khởi động {#kiem-tra-khoi-dong}

`Panel::check()` dừng khởi động kèm thông báo sửa nếu phát hiện:

- Đặt `Repeater` trong hộp thoại custom action (chỉ hỗ trợ form chính và form relation manager).
- Lồng quá 2 tầng (`Repeater` tầng 2 chứa thêm `Repeater`).
- Số trường con ngoài `1..30`, trùng tên trường con, hoặc trùng tên với `itemKey` / `lockField`.
- Dùng trường con bị cấm: `FileUpload`, `JsonInput`, hoặc `Select`/`MultiSelect` có `->relationship(..)` / `->belongsToMany(..)`.
- `itemLabel` không trỏ tới trường con đã khai hoặc trỏ tới Repeater con; `minItems > maxItems`; `columnSpan` số vượt quá `columns` của Repeater.

## Tám luật chuẩn hoá trên máy chủ khi lưu {#tam-luat-may-chu}

Trước khi chạy `Resource::rules()` và `mutateFormDataBeforeCreate` / `mutateFormDataBeforeSave`, máy chủ áp đệ quy từng tầng (trả `422` theo đường dẫn chấm như `option_groups.1.values.0.label` và ngôn ngữ `Panel::locale`):

1. **Hình dạng:** giá trị phải là mảng object hoặc `null` (`null` = mảng rỗng); khoá lạ bị bỏ; từng ô phải đúng kiểu theo loại trường con.
2. **Số phần tử:** kiểm `maxItems` (trần mặc định `200`), `minItems`, và `required` (`>= 1`).
3. **Khoá phần tử (`itemKey`):** khi sửa, khoá trùng mục đang lưu ở cùng tầng và cùng mục cha được nhận là mục cũ; khoá không khớp bị bỏ thành mục mới; hai mục trùng khoá trả `422` tại `items.{i}`; khi tạo mọi khoá đều bị bỏ; mục mới lưu **không mang khoá** để ứng dụng tự đặt.
4. **Cờ khoá (`lockField`):** hoàn toàn do máy chủ giữ — mục cũ giữ đúng giá trị đang lưu (thiếu → `false`), mục mới là `false`, giá trị client gửi bị bỏ qua.
5. **Chống xoá mục khoá:** khi sửa, mọi mục đang lưu có `lockField == true` hoặc chứa mục con đã khoá phải còn trong bản gửi lên dưới đúng mục cha; thiếu hoặc ẩn đi trả `422` (`"Không xoá được «{nhãn}» vì đã khoá."`).
6. **Trường con ẩn và bị khoá:** tính `visibleWhen` theo thứ tự phụ thuộc (trường ẩn thành `null` và bị **bỏ khỏi phần tử** khi lưu), rồi tính `disabled`/`disabledWhen` (mục cũ giữ giá trị cũ, mục mới dùng `->default(..)` hoặc bỏ).
7. **Kiểm trường con đang hiện:** kiểm `required`, `maxLength` (theo ký tự Unicode), lựa chọn tĩnh, `min`/`max` số và tiền, định dạng `date`/`datetime`, giới hạn thẻ và đệ quy tầng con.
8. **Chuyển vào dữ liệu lưu của ứng dụng:** mảng đã chuẩn hoá đi vào `mutateFormDataBeforeCreate` / `mutateFormDataBeforeSave` rồi lưu vào Eloquent.

## Tự đặt khoá cho mục mới trong `mutateFormDataBeforeCreate` / `mutateFormDataBeforeSave` {#dat-khoa-moi}

Tinoleaf không tự sinh `itemKey`; ứng dụng tự đặt mã (ví dụ `g_<n>` / `v_<n>` tăng dần) trước khi lưu để kiểm soát định dạng mã ổn định theo nghiệp vụ:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Repeater"
private static function assignOptionGroupCodes(array $groups): array
{
    $maxGroup = 0;
    $maxValue = 0;

    foreach ($groups as $group) {
        if (is_string($group['code'] ?? null) && str_starts_with($group['code'], 'g_')) {
            $maxGroup = max($maxGroup, (int) substr($group['code'], 2));
        }
        foreach (($group['values'] ?? []) as $value) {
            if (is_string($value['code'] ?? null) && str_starts_with($value['code'], 'v_')) {
                $maxValue = max($maxValue, (int) substr($value['code'], 2));
            }
        }
    }

    foreach ($groups as &$group) {
        if (empty($group['code'])) {
            $group['code'] = 'g_' . (++$maxGroup);
        }
        if (isset($group['values']) && is_array($group['values'])) {
            foreach ($group['values'] as &$value) {
                if (empty($value['code'])) {
                    $value['code'] = 'v_' . (++$maxValue);
                }
            }
        }
    }

    return $groups;
}
```

## Hiển thị trên trang xem chi tiết {#trang-xem}

Không có entry riêng cho Repeater. Để hiện dữ liệu của cột `Repeater` trên trang xem (`Infolist`), dùng `JsonEntry::make('option_groups')` — máy chủ trả chuỗi JSON thụt lề 2 dấu cách.

:::cards
- forms/fields | Các loại trường | Xem bảng đủ mười lăm trường, `visibleWhen`, `disabledWhen` và `Condition`.
- forms/json-input | JsonInput & JsonEntry | Dùng `JsonEntry` hiển thị cột JSON hoặc Repeater trên infolist.
:::
