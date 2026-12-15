---
title: Khối và bố cục form
navTitle: Khối và bố cục form
groupTitle: Hướng dẫn
description: Sắp xếp các trường nhập liệu Go theo lưới 1 hoặc 2 cột, thẻ NewSection có hoặc không tiêu đề, cột bên .Aside() và trường trải hết hàng.
order: 41
---

Một `*tinoleaf.Form` gom các trường vào một hoặc nhiều thẻ `*tinoleaf.Section`, hiển thị theo lưới 1 cột hoặc 2 cột tự co giãn theo màn hình.

## Số cột của form và khối bên `.Aside()` {#so-cot-va-aside}

- **`Form.Columns(1 | 2)`:** đặt lưới bên trong khối là `1` (mặc định) hoặc `2` cột (bước kiểm lúc khởi động từ chối số ngoài `1..2`).
- **`tinoleaf.NewSection(title)`:** tạo khối thẻ có tiêu đề (truyền `""` nếu muốn không có tiêu đề); gọi thêm `.Description("...")` để thêm dòng giải thích dưới tiêu đề.
- **`.Aside()`:** đưa khối sang cột phụ hẹp bên phải trên màn hình rộng—rất hợp cho nhóm giá bán, tồn kho và công tắc hiển thị đặt cạnh thông tin chính:

{{go-snippet:product-form}}

## Khối không tiêu đề và trường trải hết chiều ngang {#khong-tieu-de-va-span}

- **Gọi thẳng `.Field(..)` trên `Form`:** `tinoleaf.NewForm().Field(..)` tự gom các trường vào một khối chính không tiêu đề (như trong `Categories()` và `Customers()`).
- **`.ColumnSpanFull()`:** cho phép một trường chiếm trọn cả hai cột trong form hai cột:

```go check="NewForm,NewSection,NewTextInput,NewTextarea,NewToggle,Columns,Description,ColumnSpanFull,Aside"
tinoleaf.NewForm().
	Columns(2).
	Section(
		tinoleaf.NewSection("Chi tiết").
			Description("Thông tin hiển thị trên trang sản phẩm.").
			Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").Required()).
			Field(tinoleaf.NewTextInput(&p.SKU).Label("SKU").Mono().Required()).
			Field(tinoleaf.NewTextarea(&p.Description).Label("Mô tả").Rows(5).ColumnSpanFull()),
	).
	Section(tinoleaf.NewSection("").Aside().Field(tinoleaf.NewToggle(&p.IsVisible)))
```

:::cards
- forms/fields | Các loại trường | Xem đầy đủ tám builder trường Go và ràng buộc kiểu generic.
- forms/validation | Kiểm tra dữ liệu | Đồng bộ các trường trên form với phương thức `Rules()` trên máy chủ.
:::
