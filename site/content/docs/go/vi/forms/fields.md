---
title: Các loại trường
navTitle: Các loại trường
groupTitle: Hướng dẫn
description: Tra cứu mười ba hàm tạo trường nhập liệu có kiểm kiểu trong Go, ràng buộc generic, tuỳ chọn dùng chung và ô chọn quan hệ.
order: 42
---

Tinoleaf bản Go cung cấp mười ba hàm khởi tạo trường generic. Con trỏ trường có thể rỗng (`*string`, `*int64`, `*bool`, `*date.Date`, `*time.Time`, `*[]string`, `*db.JSON[[]string]`) đều thoả mãn cùng ràng buộc generic như trường giá trị trực tiếp.

## Bảng các hàm tạo trường và ràng buộc generic {#bang-builder-truong}

| Hàm khởi tạo | Ràng buộc generic | Phương thức riêng |
| --- | --- | --- |
| `NewTextInput(&p.Name)` | `TextValue` (`string`, `*string`) | `.Email()`, `.Tel()`, `.URL()`, `.MaxLength(uint32)`, `.Mono()`, `.Suffix(..)`, `.Default(string)` |
| `NewTextarea(&p.Description)` | `TextValue` (`string`, `*string`) | `.Rows(uint8)`, `.MaxLength(uint32)`, `.Default(string)` |
| `NewMoneyInput(&p.Price)` | `IntegerValue` (số nguyên Go & con trỏ) | `.Currency("VND")`, `.Decimals(uint8)`, `.Min(int64)` (mặc định `0`), `.Max(int64)`, `.Default(int64)` |
| `NewNumberInput(&p.Stock)` | `NumberValue` (số nguyên, `float32`, `float64`) | `.Min(..)`, `.Max(..)`, `.Step(..)`, `.Suffix(..)`, `.Default(..)` |
| `NewSelect(&p.CategoryID)` | Mọi con trỏ `*T` | `.Option(val, label)`, `.Relationship(func(*R) *V)`, `.Searchable()`, `.Default(string)` |
| `NewMultiSelect(&p.Allergens)` | `StringListValue` (`[]string`, `db.JSON[[]string]`), hoặc bảng nối: `NewMultiSelectRelation("tag_ids", "tags", title)` | `.Option(..)`, `.Options(..)`, `.Relationship(..)`, `.Searchable()`, `.MinItems(..)`, `.MaxItems(..)`, `.Default(..)` |
| `NewCheckboxList(&p.Channels)` | `StringListValue` (`[]string`, `db.JSON[[]string]`) | `.Option(..)`, `.OptionWithDescription(..)`, `.Columns(1..=3)`, `.BulkToggleable()`, `.MinItems(..)`, `.MaxItems(..)`, `.Default(..)` |
| `NewRadio(&c.Tier)` | Mọi con trỏ `*T` | `.Option(..)`, `.OptionWithDescription(..)`, `.Cards()`, `.Default(string)` |
| `NewTagsInput(&p.Options)` | `StringListValue` (`[]string`, `db.JSON[[]string]`) | `.Suggestions(..)`, `.MaxItems(..)`, `.MaxTagLength(..)`, `.Default(..)` |
| `NewToggle(&p.IsVisible)` | `BoolValue` (`bool`, `*bool`) | `.Default(bool)` |
| `NewDatePicker(&o.DueOn)` | `DateValue` (`date.Date`, `*date.Date`) | Trao đổi chuỗi ngày `YYYY-MM-DD` |
| `NewDateTimePicker(&o.PlacedAt)` | `DateTimeValue` (`time.Time`, `*time.Time`) | Trao đổi chuỗi ngày giờ RFC 3339 theo múi giờ panel |
| `NewFileUpload(&p.ImagePath)` | `TextValue` hoặc `StringListValue` | `.Image()`, `.Multiple()`, `.MaxFiles(..)`, `.MaxKB(..)`, `.AcceptedTypes(..)`, `.Disk(..)`, `.Directory(..)` |

## Sáu tuỳ chọn dùng chung cho mọi trường {#tuy-chon-chung}

Mọi builder trường đều có sẵn sáu phương thức cấu hình chung:

- `.Label("...")` — ghi đè nhãn tự suy từ tên cột (`category_id` mặc định thành `"Category"`).
- `.Required()` — đánh dấu bắt buộc trên giao diện (giữ đồng bộ với `rule.Required` trong `Rules()`).
- `.Disabled()` — hiển thị trường ở chế độ chỉ đọc.
- `.Hint("...")` — dòng hướng dẫn phụ dưới ô nhập.
- `.Placeholder("...")` — chữ gợi ý khi ô đang trống.
- `.ColumnSpanFull()` — trải rộng hết hàng trong form hai cột.

## Ô chọn `NewSelect` tĩnh và theo quan hệ {#select-quan-he}

`NewSelect` nhận danh sách `.Option(giáTrị, nhãn)` cố định hoặc closure generic `.Relationship` của Go 1.27 trỏ tới trường tiêu đề của model đích:

```go check="NewSelect,Option,Relationship,Searchable,Hint"
tinoleaf.NewSelect(&o.Status).
	Label("Trạng thái").
	Option("new", "Chờ xử lý").
	Option("paid", "Đã thanh toán").
	Required()

tinoleaf.NewSelect(&o.CustomerID).
	Label("Khách").
	Relationship(func(c *models.Customer) *string { return &c.Name }).
	Searchable().
	Hint("Để trống nếu là khách vãng lai.")
```

Khi dùng `.Relationship(..)`, renderer tải tối đa 50 lựa chọn từ `GET {path}/_options/{resource}/{field}?q=...`, lọc đồng thời qua quyền trên form (`CanCreate` hoặc `CanUpdate`) và `CanViewAny` + `Query(ctx, user)` của resource đích.

:::cards
- forms/validation | Kiểm tra dữ liệu | Kiểm tra giá trị gửi lên và khoá ngoại bằng `validation.For`.
- core-concepts/localization-and-money | Ngôn ngữ, tiền tệ và múi giờ | Hiểu cách lưu số nguyên của `NewMoneyInput` và mốc thời gian RFC 3339.
:::
