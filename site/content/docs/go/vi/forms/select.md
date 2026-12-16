---
title: Select
navTitle: Select
groupTitle: Trường nhập
description: Ô chọn danh sách tĩnh, Combobox quan hệ belongs_to, hoặc lựa chọn động tính trên máy chủ (OptionsUsing / DependsOn) trong Go.
order: 40.3
---

`tinoleaf.NewSelect` hoạt động ở ba chế độ: khi nối chuỗi `.Option(value, label)`, bộ hiển thị vẽ hộp chọn tĩnh; khi gắn `.Relationship(func(c *models.Category) *string { return &c.Name })`, bộ hiển thị vẽ `Combobox` tìm kiếm từ xa qua `GET {path}/_options/{resource}/{field}` (tối đa 50 lựa chọn thuộc `Query(ctx, user)` và `CanViewAny` của resource đích); khi gắn `.OptionsUsing(..)`, máy chủ tự tính danh sách lựa chọn qua `POST {path}/_options/{resource}/{field_path}` theo trạng thái biểu mẫu hiện tại (tối đa 200 lựa chọn) và kiểm lại khi lưu.

:::showcase field-select

## Cách dùng {#cach-dung}

```go check="NewSelect,Label,Option,Default,Required,Relationship,Searchable"
status := tinoleaf.NewSelect(&o.Status).
	Label("Trạng thái").
	Option("new", "Chờ xử lý").
	Option("ship", "Đang giao").
	Option("paid", "Đã thanh toán").
	Option("cancel", "Đã huỷ").
	Default("new").
	Required()

category := tinoleaf.NewSelect(&p.CategoryID).
	Label("Danh mục").
	Relationship(func(c *models.Category) *string { return &c.Name }).
	Searchable().
	Required()
```

## Các tuỳ chọn {#tuy-chon}

### `NewSelect` {#new-select}

Khởi tạo ô chọn từ con trỏ trường trạng thái hoặc trường khoá ngoại trên model.

```go check="NewSelect"
tinoleaf.NewSelect(&p.CategoryID)
```

### `Option` {#option}

Thêm một lựa chọn tĩnh `(value, label)` vào `_schema` (gọi nối tiếp nhiều lần theo thứ tự hiển thị).

```go check="NewSelect,Option"
tinoleaf.NewSelect(&o.Status).Option("new", "Chờ xử lý").Option("paid", "Đã thanh toán")
```

### `Relationship` {#relationship}

Liên kết khoá ngoại tới trường tiêu đề của model đích thông qua phương thức generic của Go 1.27. Bước khởi động bắt buộc model đích có resource trong panel; khi ghi, khoá ngoại nằm ngoài `Query` của resource đích bị chặn với lỗi `422`.

```go check="NewSelect,Relationship"
tinoleaf.NewSelect(&p.CategoryID).Relationship(func(c *models.Category) *string { return &c.Name })
```

### `OptionsUsing` và `DependsOn` {#options-using}

Tính danh sách lựa chọn động trên máy chủ theo trạng thái hiện tại của biểu mẫu hoặc hộp thoại action. Dùng cho trường `Select` không gắn quan hệ (`NewSelect` hoặc `NewInputSelect`).

```go check="NewSelect,OptionsUsing,OptionsContext,Choice,DependsOn,Searchable"
tinoleaf.NewSelect(&p.SubState).
	Label("Trạng thái phụ").
	Searchable().
	OptionsUsing(func(ctx context.Context, oc *tinoleaf.OptionsContext[models.User]) ([]schema.Choice, error) {
		return []schema.Choice{{Value: "ready", Label: "Sẵn sàng"}}, nil
	}).
	DependsOn("state")
```

- **Ngữ cảnh `tinoleaf.OptionsContext[U]`:**
  - `User` (`*U`) và `Locale` (`tinoleaf.Locale`): người dùng và ngôn ngữ của panel.
  - `Record` (`string`): khoá bản ghi đang sửa hoặc bản ghi của action — chỉ có giá trị sau khi máy chủ đã xác minh quyền `CanUpdate` (biểu mẫu sửa) hoặc `CanRun` (action bản ghi); rỗng trên biểu mẫu tạo và action không gắn bản ghi.
  - `Form` (`map[string]jsontext.Value`): giá trị hiện tại của cả biểu mẫu hoặc hộp thoại (do trình duyệt gửi ở `POST _options` nên chỉ dùng để lọc; khi lưu là thân đã chuẩn hoá).
  - `Item` (`map[string]jsontext.Value`) và `ItemIndex` (`[]int`): phần tử Repeater đang chứa trường và vị trí 0-based tối đa 2 tầng (ví dụ `[1]` hoặc `[1, 0]`); rỗng ngoài Repeater.
  - `Q` (`string`): chuỗi tìm kiếm (≤ 100 ký tự). Máy chủ tiếp tục lọc theo `Q` không phân biệt hoa thường và dấu tiếng Việt trên `Label`, rồi giới hạn tối đa `200` lựa chọn. Nếu callback trả lỗi, máy chủ ghi log và trả `500` chung (không lộ chi tiết).
- **`DependsOn(fields...)`:** liệt kê `1..=10` tên trường cùng phạm vi. Khi giá trị của chúng đổi, bộ hiển thị tự gọi lại `POST {path}/_options/{resource}/{field_path}`.
- **Nơi dùng được & kiểm khởi động:** dùng được trên biểu mẫu chính, bên trong phần tử Repeater (cả 2 tầng) và trong hộp thoại custom action; **không** dùng được trong biểu mẫu `RelationManager`. `tinoleaf.New` dừng khởi động nếu kết hợp `OptionsUsing` với `Relationship` hoặc `Option` tĩnh, đặt `DependsOn` mà thiếu `OptionsUsing`, trỏ chính mình, trùng tên, vượt quá 10 trường, trỏ trường ngoài cùng phạm vi hoặc sai kiểu người dùng `U`.
- **Kiểm lại khi lưu:** khi gọi `POST`/`PATCH _records` (cả biểu mẫu chính lẫn mọi phần tử Repeater) hoặc `POST _action` có hộp thoại, với mỗi trường `OptionsUsing` đang hiện, không bị khoá và có giá trị, máy chủ gọi lại callback với thân đã chuẩn hoá (`Q` rỗng). Giá trị nằm ngoài danh sách trả về bị chặn `422` đúng đường dẫn của ô (ví dụ `option_groups.1.show_if_value`); giá trị rỗng để luật `Required` quyết định.

Ví dụ thực tế trong Shop Go (`option_groups` của `Products`):

{{go-snippet:product-dependent-options}}

### `Searchable` {#searchable}

Bật gõ tìm kiếm từ xa (`?q=` cho `Relationship`, hoặc `q` trong thân `POST _options` cho `OptionsUsing`).

```go check="NewSelect,Relationship,Searchable"
tinoleaf.NewSelect(&p.CategoryID).
	Relationship(func(c *models.Category) *string { return &c.Name }).
	Searchable()
```

### `Default` {#default}

Đặt khoá lựa chọn mặc định dạng chuỗi cho trang tạo mới.

```go check="NewSelect,Default"
tinoleaf.NewSelect(&o.Status).Default("new")
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Đầy đủ các phương thức cấu hình chung của trường biểu mẫu Go.

```go check="NewSelect,Label,Required,Disabled,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewSelect(&p.CategoryID).
	Label("Danh mục bánh").
	Placeholder("Chọn danh mục").
	Hint("Chỉ liệt kê danh mục tài khoản được phép xem.").
	Required().
	ColumnSpanFull()
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_options/products/category_id?q=banh").
	AssertOK()
```

:::cards
- tables/select-filter | SelectFilter | Bộ lọc danh sách và dải chip trên bảng dữ liệu Go.
- resources/scoping | Phạm vi dòng | Cơ chế chống gán khoá ngoại ra ngoài phạm vi `Query`.
:::
