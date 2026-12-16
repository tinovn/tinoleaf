---
title: JsonInput & JsonEntry
navTitle: JsonInput & JsonEntry
groupTitle: Trường nhập
description: Trường nhập liệu NewJSONInput trên biểu mẫu và mục xem chỉ đọc NewJSONEntry trên infolist trong Go, hỗ trợ kiểm tra cú pháp theo ngôn ngữ panel, giới hạn 65536 byte và định dạng 2 dấu cách.
order: 40.86
---

`tinoleaf.NewJSONInput` cho phép nhập và chỉnh sửa dữ liệu JSON trong biểu mẫu tạo/sửa, còn `tinoleaf.NewJSONEntry` hiển thị dữ liệu JSON chỉ đọc trên trang xem chi tiết (infolist). Cả hai hoạt động thống nhất trên SQLite, PostgreSQL và MySQL / MariaDB.

## Dùng trên biểu mẫu (`NewJSONInput`) {#json-input}

{{go-snippet:product-json-input}}

## Dùng trên infolist (`NewJSONEntry`) {#json-entry}

`NewJSONEntry` cũng là cách chuẩn để hiển thị dữ liệu của cột `NewRepeater` trên trang xem chi tiết (không có entry riêng cho Repeater):

{{go-snippet:product-json-entry}}

## Kiểu trường hỗ trợ {#kieu-cot-ho-tro}

`tinoleaf.NewJSONInput(&m.Col)` và `tinoleaf.NewJSONEntry(&m.Col)` kiểm kiểu trường lúc khởi động (qua `tinoleaf.New`):

- `json.RawMessage` và `*json.RawMessage`
- `string` và `*string`
- `db.JSON[T]` và `*db.JSON[T]` (ví dụ `*db.JSON[json.RawMessage]`)

Trong hộp thoại custom action không gắn model, dùng `tinoleaf.NewInputJSON("payload")`.

## Các tuỳ chọn {#tuy-chon}

### `Rows` {#rows}

Đặt số dòng hiển thị của vùng soạn thảo JSON (`4..=30`; `tinoleaf.New` dừng khởi động nếu ngoài khoảng này).

```go check="NewJSONInput,Label,Rows"
tinoleaf.NewJSONInput(&p.Specs).
	Label("Thuộc tính kỹ thuật").
	Rows(8)
```

### `Default` {#default}

Đặt chuỗi JSON mặc định khi tạo bản ghi mới (`tinoleaf.New` kiểm tra cú pháp ngay lúc khởi động và dừng nếu chuỗi không hợp lệ).

```go check="NewJSONInput,Default"
tinoleaf.NewJSONInput(&p.Specs).Default("{}")
```

### `Placeholder` trên `NewJSONEntry` {#placeholder}

Hiển thị chữ giữ chỗ khi giá trị cột là `nil` trên trang xem chi tiết.

```go check="NewJSONEntry,Label,Placeholder"
tinoleaf.NewJSONEntry(&p.Specs).
	Label("Thuộc tính kỹ thuật").
	Placeholder("Chưa khai báo")
```

## Kiểm tra cú pháp, giới hạn và định dạng {#kiem-tra-va-dinh-dang}

- **Đọc ra (`_records/{resource}/{key}` và `_infolist/{resource}/{key}`):** máy chủ trả chuỗi JSON đã định dạng thụt lề 2 dấu cách; giá trị `nil` vẫn trả `null`.
- **Chuỗi rỗng khi lưu:** gửi chuỗi rỗng `""` (hoặc chỉ có khoảng trắng) được xem là trống (`null`), áp `rule.Required` trong `Rules()` nếu khai báo.
- **Sai cú pháp JSON:** trả `422` ngay ở khoá của trường, theo `Panel.Locale` (`"Nội dung JSON không hợp lệ ở dòng X, cột Y."` khi `tinoleaf.Vi`, `"Invalid JSON at line X, column Y."` khi `tinoleaf.En`).
- **Giới hạn kích thước:** tối đa `65536` byte; vượt quá trả `422` (`"Nội dung JSON tối đa 65536 byte."`).
- **Lưu gọn:** trước khi chuyển vào `ValidateInto`, máy chủ phân tích và chuẩn hoá thành JSON gọn (không giữ khoảng trắng thừa của người nhập).

## Kiểm thử {#kiem-thu}

```go check="ActingAs,PostJSON,AssertStatus"
client.ActingAs(adminUser).
	PostJSON("/admin/_records/products", map[string]any{
		"name":  "Bánh",
		"specs": "{bad",
	}).
	AssertStatus(422)
```

:::cards
- forms/repeater | Repeater | Soạn danh sách cấu trúc tối đa 2 tầng, hiển thị lại trên trang xem bằng `NewJSONEntry`.
- forms/fields | Các loại trường | Xem bảng đủ mười lăm hàm tạo trường, `VisibleWhen` và `DisabledWhen`.
- infolists | Infolist | Tổ chức trang xem chi tiết chỉ đọc với tám loại mục hiển thị.
:::
