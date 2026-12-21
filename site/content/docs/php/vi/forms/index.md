---
title: Form
navTitle: Tổng quan
sectionTitle: Form
description: Khai báo biểu mẫu tạo mới và chỉnh sửa chia theo khối bằng PHP fluent, kết hợp kiểm tra dữ liệu chặt chẽ qua Laravel Validator trên Resource::rules().
order: 40
---

Trong Tinoleaf bản PHP, `Resource::form(Form $form)` mô tả cách trang tạo mới và trang chỉnh sửa sắp xếp các trường nhập liệu, gợi ý, giá trị mặc định và ô chọn quan hệ, còn `Resource::rules()`, `mutateFormDataBeforeCreate()`, `mutateFormDataBeforeSave()`, `createRecord()` và `updateRecord()` thực thi toàn bộ luật kiểm dữ liệu và ghi Eloquent trên máy chủ.

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Form,Tab,Section,Fieldset,TextInput,Select,MoneyInput,NumberInput,Toggle,FileUpload,Textarea,JsonInput,TagsInput,CheckboxList,MultiSelect,Condition,Icon"
public static function form(Form $form): Form
{
    return $form->tabs(
        Tab::make('thong-tin', 'Thông tin & Giá')
            ->icon(Icon::Cube)
            ->section(
                Section::make('Thông tin sản phẩm')
                    ->columns(3)
                    ->field(TextInput::make('name')->label('Tên')->columnSpan(2)->required())
                    ->field(TextInput::make('sku')->label('SKU')->mono()->required())
                    ->field(Select::make('category_id')->label('Danh mục')->relationship(Category::class, 'name')->columnSpanFull()->required())
                    ->fieldset(
                        Fieldset::make('Giá & Tồn kho')
                            ->columns(3)
                            ->field(MoneyInput::make('price')->label('Giá bán')->required())
                            ->field(MoneyInput::make('compare_price')->label('Giá so sánh')->hint('Giá gạch ngang, để trống nếu không giảm giá.'))
                            ->field(NumberInput::make('stock')->label('Tồn kho')->min(0)->suffix('cái'))
                            ->field(Toggle::make('on_sale')->label('Đang khuyến mãi')->default(false))
                            ->field(
                                MoneyInput::make('sale_price')
                                    ->label('Giá khuyến mãi')
                                    ->hint('Chỉ nhập khi bật Đang khuyến mãi.')
                                    ->disabledWhen(Condition::eq('on_sale', false)),
                            ),
                    )
                    ->field(FileUpload::make('image_path')->label('Ảnh sản phẩm')->image()->directory('products')->maxKb(1024)->columnSpanFull()),
            ),
        Tab::make('mo-ta', 'Mô tả & Tuỳ chọn')
            ->icon(Icon::Sliders)
            ->section(
                Section::make('Mô tả & tuỳ chọn')
                    ->field(Textarea::make('description')->label('Mô tả'))
                    ->field(JsonInput::make('specs')->label('Thuộc tính kỹ thuật')->rows(8)->columnSpanFull())
                    ->field(TagsInput::make('options')->label('Tuỳ chọn kèm theo')->suggestions('Ghi chữ', 'Nến', 'Hộp quà')->maxItems(6)->maxTagLength(32))
                    ->field(
                        CheckboxList::make('channels')
                            ->label('Kênh mở bán')
                            ->optionWithDescription('web', 'Website cửa hàng', 'Đặt giao tận nơi trong ngày')
                            ->optionWithDescription('pos', 'Quầy tại tiệm', 'Bán trực tiếp tại quầy')
                            ->columns(2)
                            ->bulkToggleable(),
                    ),
            )
            ->section(
                Section::make('Phân loại & hiển thị')
                    ->aside()
                    ->field(MultiSelect::make('tag_ids')->label('Nhãn')->belongsToMany('tags', 'name')->searchable()->maxItems(5))
                    ->field(Toggle::make('is_visible')->label('Hiện trên cửa hàng')->default(true))
                    ->field(
                        Textarea::make('hidden_reason')
                            ->label('Lý do tạm ẩn')
                            ->rows(3)
                            ->maxLength(500)
                            ->visibleWhen(Condition::eq('is_visible', false)),
                    ),
            ),
    );
}
```

:::preview form

## Thư viện component Form {#thu-vien-component}

:::gallery forms

## Cách form khai báo vận hành {#cach-form-van-hanh}

- **Dùng chung cho tạo và sửa:** một phương thức `Resource::form(Form $form): Form` phục vụ cả `{path}/{slug}/create` lẫn `{path}/{slug}/{key}/edit`.
- **Kiểm tra cấu trúc lúc khởi động và đối chiếu bảng thật:** mọi trường nhận tên cột dạng chuỗi (`TextInput::make('name')`, `MoneyInput::make('price')`), được `Panel::check()` kiểm tra điều kiện, quan hệ, lưới cột ngay lúc khởi động và `php artisan tinoleaf:check` đối chiếu với bảng cơ sở dữ liệu thật.
- **Gửi dữ liệu tối giản:** form tạo bỏ qua ô để trống; form sửa (`PATCH`) chỉ gửi trường đã đổi, tự động chèn `'sometimes'` cho từng trường cấp 1 qua `Resource::updateRules($record)`.
- **Trả lỗi đúng từng trường:** lỗi kiểm tra `422` gắn thẳng vào trường tương ứng theo ngôn ngữ của panel.

:::cards
- forms/sections-and-layout | Khối và bố cục form | Cấu hình lưới 1 đến 4 cột, khối `Section`, `Tab`, `Fieldset`, cột bên `->aside()` và trường trải rộng.
- forms/fields | Các loại trường | Tra cứu đủ mười lăm lớp trường nhập liệu PHP, tuỳ chọn chung, `Condition` và ô chọn quan hệ.
- forms/validation | Kiểm tra dữ liệu | Viết quy tắc `Resource::rules()`, cập nhật một phần `PATCH` và kiểm tra trùng khoá.
:::
