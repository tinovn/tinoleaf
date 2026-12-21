---
title: Tabs
navTitle: Tabs
groupTitle: Bố cục
description: Chia biểu mẫu PHP thành nhiều tab ngang bằng Tab và Form::tabs, giữ dữ liệu khi chuyển tab và tự nhảy về tab có lỗi kiểm tra đầu tiên.
order: 40.92
---

`Tab::make($id, $label)` và `Form::tabs(..)` chia biểu mẫu nhiều trường thành các tab ngang trên `PageTabs` của Tino Design System v2. Mọi tab dùng chung một trạng thái biểu mẫu nên đổi tab không làm mất chữ đã nhập; khi bấm Lưu mà có lỗi phía trình duyệt hoặc lỗi `422` từ máy chủ ở tab đang ẩn, bộ hiển thị gắn viên đỏ đếm số lỗi trên từng tab, chuyển sang tab có lỗi đầu tiên và đưa con trỏ vào đúng ô lỗi.

:::showcase layout-tabs

## Cách dùng {#cach-dung}

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Form,Tab,Section,TextInput,Textarea,Toggle,Icon"
Form::make()->tabs(
    Tab::make('thong-tin', 'Thông tin & Giá')
        ->icon(Icon::Cube)
        ->section(
            Section::make('Thông tin sản phẩm')
                ->columns(3)
                ->field(TextInput::make('name')->label('Tên')->columnSpan(2)->required())
                ->field(TextInput::make('sku')->label('SKU')->mono()->required()),
        ),
    Tab::make('mo-ta', 'Mô tả & Tuỳ chọn')
        ->icon(Icon::Sliders)
        ->section(
            Section::make('Mô tả')
                ->field(Textarea::make('description')->label('Mô tả')),
        )
        ->section(
            Section::make('Hiển thị')
                ->aside()
                ->field(Toggle::make('is_visible')->label('Hiện trên cửa hàng')->default(true)),
        ),
);
```

## Các tuỳ chọn {#tuy-chon}

### `Tab::make` {#make}

Khởi tạo một tab với mã slug duy nhất (chữ thường, số, dấu `-`) và nhãn hiển thị trên thanh tab.

```php check="Tab"
Tab::make('thong-tin', 'Thông tin & Giá');
```

### `icon` {#icon}

Gắn biểu tượng lược đồ `Icon` cho tab (tương thích lược đồ v1.3).

```php check="Tab,icon,Icon"
Tab::make('thong-tin', 'Thông tin & Giá')->icon(Icon::Cube);
```

### `section`, `sections` và `field`, `fields` {#section-va-field}

Mỗi tab chứa một hoặc nhiều `Section` (hỗ trợ `->columns(1..4)`, `->fieldset(..)` và `->aside()`). Gọi thẳng `->field(..)` nếu muốn thêm trường vào khối không tiêu đề bên trong tab.

```php check="Tab,Section,Toggle,section,field"
Tab::make('hien-thi', 'Hiển thị')
    ->section(
        Section::make('Cửa hàng')
            ->field(Toggle::make('is_visible')->label('Hiện trên cửa hàng')),
    );
```

### `Form::tabs` và `Form::tab` {#form-tabs}

`Form::tabs($tab1, $tab2, ...)` nhận danh sách tab theo thứ tự hiển thị; `Form::tab($tab)` nối thêm từng tab. Không gọi trộn `Form::section(..)` / `Form::field(..)` ở cấp gốc với `Form::tabs(..)`.

```php check="Form,Tab,Section,TextInput,tabs,section,field"
Form::make()->tabs(
    Tab::make('thong-tin', 'Thông tin')->section(
        Section::make('Cơ bản')->field(TextInput::make('name')),
    ),
    Tab::make('tuy-chon', 'Tuỳ chọn')->field(TextInput::make('sku')),
);
```

## Kiểm tra lúc khởi động {#kiem-tra-khoi-dong}

Bước kiểm lúc khởi động của `Panel::check()` từ chối ngay khi phát hiện:

- Biểu mẫu vừa gọi `section`/`field` cấp gốc vừa gọi `tabs`/`tab`.
- Mã tab trùng nhau hoặc không đúng định dạng slug (`a-z`, `0-9`, `-`).
- Tab rỗng (chưa có `Section` nào) hoặc nhãn rỗng.
- Trùng tên trường giữa hai tab khác nhau.

## Kiểm thử {#kiem-thu}

```php check="Json,Page"
$response = $this->actingAs($admin)
    ->getJson('/admin/_schema?page=products/create')
    ->assertOk();
$page = Json::decode(Page::class, $response->getContent());
```

:::cards
- forms/fieldset | Fieldset | Khung gom nhóm phẳng có tiêu đề và lưới 1–4 cột riêng bên trong Section.
- forms/sections-and-layout | Khối và bố cục form | Tổng quan lưới 1–4 cột, `columnSpan` và quy tắc bố cục.
:::
