---
title: Khối và bố cục form
navTitle: Khối và bố cục form
groupTitle: Hướng dẫn
description: Sắp xếp biểu mẫu Go theo lưới 1 đến 4 cột, thẻ NewSection, tab ngang NewTab, khung NewFieldset phẳng, cột bên .Aside() và độ rộng cột ColumnSpan.
order: 41
---

Một `*tinoleaf.Form` sắp xếp các trường theo hai hướng: danh sách thẻ `*tinoleaf.Section` ở cấp gốc, hoặc chia thành nhiều tab ngang qua `Form.Tabs(..)` (mỗi tab chứa một hay nhiều `*tinoleaf.Section`). Bên trong mỗi `Section`, bạn có thể đặt lưới từ `1` đến `4` cột, trộn trường rời với khung `*tinoleaf.Fieldset` phẳng, và đặt độ rộng từng ô bằng `.ColumnSpan(1..4)` hoặc `.ColumnSpanFull()`.

## Số cột từ 1 đến 4 và độ rộng ô {#so-cot-va-do-rong}

- **`Form.Columns(1..4)`:** đặt số cột mặc định cho toàn bộ biểu mẫu (bước kiểm lúc khởi động từ chối số ngoài `1..4`).
- **`Section.Columns(1..4)` và `Fieldset.Columns(1..4)`:** đặt số cột riêng cho từng khối hoặc khung nhóm; trên màn hình nhỏ (`390 px`), mọi lưới 2–4 cột tự thu về 1 cột không tràn ngang.
- **`.ColumnSpan(1..4)` và `.ColumnSpanFull()`:** cho phép từng trường chiếm `1` đến `4` cột hoặc trải hết toàn bộ hàng của lưới chứa nó.
- **`.Aside()`:** đưa `Section` sang cột phụ hẹp bên phải trên màn hình rộng (dùng được ở cả cấp gốc lẫn bên trong từng `Tab`).

```go check="NewForm,NewSection,NewFieldset,NewTextInput,NewMoneyInput,NewNumberInput,NewTextarea,Columns,Description,ColumnSpan,ColumnSpanFull,Fieldset"
tinoleaf.NewForm().
	Columns(2).
	Section(
		tinoleaf.NewSection("Chi tiết sản phẩm").
			Description("Tên, mã và mức giá hiển thị trên cửa hàng.").
			Columns(3).
			Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").ColumnSpan(2).Required()).
			Field(tinoleaf.NewTextInput(&p.SKU).Label("SKU").Mono().Required()).
			Fieldset(
				tinoleaf.NewFieldset("Giá & Tồn kho").
					Columns(3).
					Field(tinoleaf.NewMoneyInput(&p.Price).Label("Giá bán").Required()).
					Field(tinoleaf.NewMoneyInput(&p.ComparePrice).Label("Giá so sánh")).
					Field(tinoleaf.NewNumberInput(&p.Stock).Label("Tồn kho").Min(0).Suffix("cái")),
			).
			Field(tinoleaf.NewTextarea(&p.Description).Label("Mô tả").Rows(5).ColumnSpanFull()),
	)
```

## Chia tab ngang và khung nhóm `Fieldset` {#tab-va-fieldset}

Với tài nguyên nhiều trường như `Products()` trong ứng dụng mẫu Shop, chia thành 2 tab giúp người dùng thao tác gọn gàng mà không mất dữ liệu khi chuyển tab; khi có lỗi kiểm tra ở tab đang ẩn, bộ hiển thị tự nhảy về tab có lỗi đầu tiên và hiện viên đếm lỗi màu đỏ:

{{go-snippet:product-form}}

- **Không trộn cấp gốc với tab:** bước kiểm lúc khởi động từ chối biểu mẫu vừa gọi `.Section(..)` / `.Field(..)` ở cấp gốc vừa gọi `.Tabs(..)` / `.Tab(..)`, đồng thời từ chối tab rỗng, `Fieldset` rỗng hoặc trùng tên trường giữa các tab.
- **Khối không tiêu đề:** gọi thẳng `Form.Field(..)` hoặc `Tab.Field(..)` tự gom các trường vào một khối không tiêu đề (tương đương `tinoleaf.NewSection("")`).
- **Dữ liệu `_records` luôn phẳng:** `Tab`, `Section` và `Fieldset` chỉ là lớp bố cục hiển thị; máy chủ vẫn đọc và ghi toàn bộ trường trên một đối tượng JSON phẳng duy nhất.

:::cards
- forms/tabs | Tabs | Chia biểu mẫu dài thành nhiều tab ngang kèm đếm lỗi và tự nhảy về ô lỗi.
- forms/fieldset | Fieldset | Khung gom nhóm phẳng có tiêu đề và lưới 1–4 cột riêng bên trong Section.
- forms/section | Section | Thẻ gom nhóm trường có tiêu đề, mô tả và cột phụ aside.
- forms/validation | Kiểm tra dữ liệu | Đồng bộ các trường trên form với phương thức `Rules()` trên máy chủ.
:::
