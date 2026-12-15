---
title: Tabs
navTitle: Tabs
groupTitle: Bố cục
description: Chia biểu mẫu Rust thành nhiều tab ngang trên PageTabs, giữ toàn bộ dữ liệu khi chuyển tab và tự nhảy về tab có lỗi kiểm tra đầu tiên.
order: 40.92
---

`Tab<M>` và `Form::tabs(..)` chia biểu mẫu nhiều trường thành các tab ngang sử dụng `PageTabs` của Tino Design System v2. Mọi tab dùng chung một trạng thái biểu mẫu nên chuyển tab không làm mất dữ liệu đang gõ; khi bấm Lưu mà có lỗi phía trình duyệt hoặc lỗi `422` từ máy chủ ở tab khác, bộ hiển thị tự gắn viên đỏ đếm số lỗi trên từng tab, chuyển sang tab có lỗi đầu tiên và đưa con trỏ vào đúng ô lỗi.

:::showcase layout-tabs

## Cách dùng {#cach-dung}

{{snippet:product-form}}

## Các tuỳ chọn {#tuy-chon}

### `Tab::make` {#make}

Khởi tạo một tab với mã slug duy nhất (chữ thường, số, dấu `-`) và nhãn hiển thị trên thanh tab.

```rust check="Tab,make"
Tab::make("thong-tin", "Thông tin & Giá")
```

### `icon` {#icon}

Gắn biểu tượng lược đồ `Icon` cho tab (tương thích lược đồ v1.3).

```rust check="Tab,make,icon,Icon"
Tab::make("thong-tin", "Thông tin & Giá").icon(Icon::Cube)
```

### `section` và `field` {#section-va-field}

Mỗi tab chứa một hoặc nhiều `Section<M>` (hỗ trợ cả `.columns(1..=4)`, `.fieldset(..)` và `.aside()`). Gọi thẳng `.field(..)` nếu muốn thêm trường vào khối không tiêu đề của tab.

```rust check="Tab,Section,TextInput,Toggle,make,section,field"
Tab::make("hien-thi", "Hiển thị")
    .section(
        Section::make("Cửa hàng")
            .field(Toggle::make(Product::is_visible).label("Hiện trên cửa hàng")),
    )
```

### `Form::tabs`, `Form::tab` và `Tabs` {#form-tabs}

`Form::tabs(..)` nhận mảng `[Tab::make(..), ..]`, `Vec<Tab<M>>` hoặc `Tabs::new().tab(..)`. Không gọi trộn `Form::section(..)` / `Form::field(..)` ở cấp gốc với `Form::tabs(..)`.

```rust check="Form,Tabs,Tab,Section,TextInput,tabs,tab,make,section,field"
Form::new().tabs(
    Tabs::new()
        .tab(Tab::make("thong-tin", "Thông tin").section(Section::make("Cơ bản").field(TextInput::make(Product::name))))
        .tab(Tab::make("tuy-chon", "Tuỳ chọn").field(TextInput::make(Product::sku))),
)
```

## Kiểm tra lúc khởi động {#kiem-tra-khoi-dong}

`Panel::check` dừng ứng dụng ngay lúc khởi động khi phát hiện:

- Biểu mẫu vừa khai báo `section`/`field` cấp gốc vừa khai báo `tabs`.
- `Tab::id` trùng nhau hoặc không đúng định dạng slug (`a-z`, `0-9`, `-`).
- Tab rỗng (chưa có `Section` nào) hoặc nhãn rỗng.
- Trùng tên trường giữa hai tab khác nhau.

## Kiểm thử {#kiem-thu}

```rust check="get,acting_as,assert_ok"
let page = app.get("/admin/_schema?page=products/create").acting_as(&admin).await;
page.assert_ok();
```

:::cards
- forms/fieldset | Fieldset | Khung gom nhóm phẳng có tiêu đề và lưới 1–4 cột riêng bên trong Section.
- forms/sections-and-layout | Khối và bố cục form | Tổng quan lưới 1–4 cột, `column_span` và quy tắc bố cục.
:::
