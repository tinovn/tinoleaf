---
title: Khối và bố cục form
navTitle: Khối và bố cục form
groupTitle: Hướng dẫn
description: Sắp xếp biểu mẫu PHP theo lưới 1 đến 4 cột, thẻ Section, tab ngang Tab, khung Fieldset phẳng, cột bên aside() và độ rộng cột columnSpan.
order: 41
---

Một `Form` sắp xếp các trường theo hai hướng: danh sách thẻ `Section` ở cấp gốc, hoặc chia thành nhiều tab ngang qua `Form::tabs(..)` (mỗi `Tab` chứa một hay nhiều `Section`). Bên trong mỗi `Section`, bạn có thể đặt lưới từ `1` đến `4` cột, trộn trường rời với khung `Fieldset` phẳng, và đặt độ rộng từng ô bằng `->columnSpan(1..4)` hoặc `->columnSpanFull()`.

## Số cột từ 1 đến 4 và độ rộng ô {#so-cot-va-do-rong}

- **`Form::columns(1..4)`:** đặt số cột mặc định cho toàn bộ biểu mẫu (bước kiểm lúc khởi động từ chối số ngoài `1..4`).
- **`Section::columns(1..4)` và `Fieldset::columns(1..4)`:** đặt số cột riêng cho từng khối hoặc khung nhóm; trên màn hình nhỏ (`390 px`), mọi lưới 2–4 cột tự thu về 1 cột không tràn ngang.
- **`->columnSpan(1..4)` và `->columnSpanFull()`:** cho phép từng trường chiếm `1` đến `4` cột hoặc trải hết toàn bộ hàng của lưới chứa nó.
- **`->aside()`:** đưa `Section` sang cột phụ hẹp bên phải trên màn hình rộng (dùng được ở cả cấp gốc lẫn bên trong từng `Tab`).

```php check="Form,Section,Fieldset,TextInput,MoneyInput,NumberInput,Textarea,columns,description,columnSpan,columnSpanFull,fieldset"
Form::make()
    ->columns(2)
    ->section(
        Section::make('Chi tiết sản phẩm')
            ->description('Tên, mã và mức giá hiển thị trên cửa hàng.')
            ->columns(3)
            ->field(TextInput::make('name')->label('Tên')->columnSpan(2)->required())
            ->field(TextInput::make('sku')->label('SKU')->mono()->required())
            ->fieldset(
                Fieldset::make('Giá & Tồn kho')
                    ->columns(3)
                    ->field(MoneyInput::make('price')->label('Giá bán')->required())
                    ->field(MoneyInput::make('compare_price')->label('Giá so sánh'))
                    ->field(NumberInput::make('stock')->label('Tồn kho')->min(0)->suffix('cái')),
            )
            ->field(Textarea::make('description')->label('Mô tả')->rows(5)->columnSpanFull()),
    );
```

## Chia tab ngang và khung nhóm `Fieldset` {#tab-va-fieldset}

Với tài nguyên nhiều trường như `ProductResource` trong ứng dụng mẫu Shop, chia thành 2 tab giúp người dùng thao tác gọn gàng mà không mất dữ liệu khi chuyển tab; khi có lỗi kiểm tra ở tab đang ẩn, bộ hiển thị tự nhảy về tab có lỗi đầu tiên và hiện viên đếm lỗi màu đỏ:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Form,Tab,Section,Fieldset,TextInput,MoneyInput,Toggle,Icon"
Form::make()->tabs(
    Tab::make('thong-tin', 'Thông tin & Giá')
        ->icon(Icon::Cube)
        ->section(
            Section::make('Thông tin sản phẩm')
                ->columns(3)
                ->field(TextInput::make('name')->label('Tên')->columnSpan(2)->required())
                ->field(TextInput::make('sku')->label('SKU')->mono()->required())
                ->fieldset(
                    Fieldset::make('Giá bán')
                        ->columns(2)
                        ->field(MoneyInput::make('price')->label('Giá bán')->required())
                        ->field(MoneyInput::make('compare_price')->label('Giá so sánh')),
                ),
        ),
    Tab::make('hien-thi', 'Hiển thị')
        ->icon(Icon::Sliders)
        ->section(
            Section::make('Cửa hàng')
                ->aside()
                ->field(Toggle::make('is_visible')->label('Hiện trên cửa hàng')->default(true)),
        ),
);
```

- **Không trộn cấp gốc với tab:** bước kiểm lúc khởi động từ chối biểu mẫu vừa gọi `->section(..)` / `->field(..)` ở cấp gốc vừa gọi `->tabs(..)` / `->tab(..)`, đồng thời từ chối tab rỗng, `Fieldset` rỗng hoặc trùng tên trường giữa các tab.
- **Khối không tiêu đề:** gọi thẳng `Form::field(..)` hoặc `Tab::field(..)` tự gom các trường vào một khối không tiêu đề (tương đương `Section::make('')`).
- **Dữ liệu `_records` luôn phẳng:** `Tab`, `Section` và `Fieldset` chỉ là lớp bố cục hiển thị; máy chủ vẫn đọc và ghi toàn bộ trường trên một đối tượng JSON phẳng duy nhất.

:::cards
- forms/tabs | Tabs | Chia biểu mẫu dài thành nhiều tab ngang kèm đếm lỗi và tự nhảy về ô lỗi.
- forms/fieldset | Fieldset | Khung gom nhóm phẳng có tiêu đề và lưới 1–4 cột riêng bên trong Section.
- forms/section | Section | Thẻ gom nhóm trường có tiêu đề, mô tả và cột phụ aside.
- forms/validation | Kiểm tra dữ liệu | Đồng bộ các trường trên form với phương thức `Resource::rules()` trên máy chủ.
:::
