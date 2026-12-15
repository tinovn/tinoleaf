---
title: Tabs
navTitle: Tabs
groupTitle: Bố cục
description: Chia biểu mẫu Go thành nhiều tab ngang bằng NewTab và Form.Tabs, giữ dữ liệu khi chuyển tab và tự nhảy về tab có lỗi kiểm tra đầu tiên.
order: 40.92
---

`tinoleaf.NewTab` và `Form.Tabs(..)` chia biểu mẫu nhiều trường thành các tab ngang trên `PageTabs` của Tino Design System v2. Mọi tab dùng chung một trạng thái biểu mẫu nên đổi tab không làm mất chữ đã nhập; khi bấm Lưu mà có lỗi phía trình duyệt hoặc lỗi `422` từ máy chủ ở tab đang ẩn, bộ hiển thị gắn viên đỏ đếm số lỗi trên từng tab, chuyển sang tab có lỗi đầu tiên và đưa con trỏ vào đúng ô lỗi.

:::showcase layout-tabs

## Cách dùng {#cach-dung}

{{go-snippet:product-form}}

## Các tuỳ chọn {#tuy-chon}

### `NewTab` {#new-tab}

Khởi tạo một tab với mã slug duy nhất (chữ thường, số, dấu `-`) và nhãn hiển thị trên thanh tab.

```go check="NewTab"
tinoleaf.NewTab("thong-tin", "Thông tin & Giá")
```

### `Icon` {#icon}

Gắn biểu tượng lược đồ `schema.Icon` cho tab (tương thích lược đồ v1.3).

```go check="NewTab,Icon,IconCube"
tinoleaf.NewTab("thong-tin", "Thông tin & Giá").Icon(schema.IconCube)
```

### `Section` và `Field` {#section-va-field}

Mỗi tab chứa một hoặc nhiều `*tinoleaf.Section` (hỗ trợ `.Columns(1..4)`, `.Fieldset(..)` và `.Aside()`). Gọi thẳng `.Field(..)` nếu muốn thêm trường vào khối không tiêu đề bên trong tab.

```go check="NewTab,NewSection,NewToggle,Section,Field"
tinoleaf.NewTab("hien-thi", "Hiển thị").
	Section(
		tinoleaf.NewSection("Cửa hàng").
			Field(tinoleaf.NewToggle(&p.IsVisible).Label("Hiện trên cửa hàng")),
	)
```

### `Form.Tabs` và `Form.Tab` {#form-tabs}

`Form.Tabs(tab1, tab2, ...)` nhận danh sách tab theo thứ tự hiển thị; `Form.Tab(t)` nối thêm từng tab. Không gọi trộn `Form.Section(..)` / `Form.Field(..)` ở cấp gốc với `Form.Tabs(..)`.

```go check="NewForm,NewTab,NewSection,NewTextInput,Tabs,Section,Field"
tinoleaf.NewForm().Tabs(
	tinoleaf.NewTab("thong-tin", "Thông tin").Section(
		tinoleaf.NewSection("Cơ bản").Field(tinoleaf.NewTextInput(&p.Name)),
	),
	tinoleaf.NewTab("tuy-chon", "Tuỳ chọn").Field(tinoleaf.NewTextInput(&p.SKU)),
)
```

## Kiểm tra lúc khởi động {#kiem-tra-khoi-dong}

Bước kiểm lúc khởi động của `Panel` từ chối ngay khi phát hiện:

- Biểu mẫu vừa gọi `Section`/`Field` cấp gốc vừa gọi `Tabs`/`Tab`.
- `Tab.ID` trùng nhau hoặc không đúng định dạng slug (`a-z`, `0-9`, `-`).
- Tab rỗng (chưa có `Section` nào) hoặc nhãn rỗng.
- Trùng tên trường giữa hai tab khác nhau.

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_schema?page=products/create").
	AssertOK()
```

:::cards
- forms/fieldset | Fieldset | Khung gom nhóm phẳng có tiêu đề và lưới 1–4 cột riêng bên trong Section.
- forms/sections-and-layout | Khối và bố cục form | Tổng quan lưới 1–4 cột, `ColumnSpan` và quy tắc bố cục.
:::
