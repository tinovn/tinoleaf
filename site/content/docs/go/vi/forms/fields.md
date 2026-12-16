---
title: Các loại trường
navTitle: Các loại trường
groupTitle: Hướng dẫn
description: Tra cứu mười lăm hàm tạo trường nhập liệu có kiểm kiểu trong Go, ràng buộc generic, tuỳ chọn dùng chung, ẩn hiện VisibleWhen, khoá trường DisabledWhen, điều kiện WhenUntyped* và ô chọn quan hệ.
order: 42
---

Tinoleaf bản Go cung cấp mười lăm hàm khởi tạo trường generic. Con trỏ trường có thể rỗng (`*string`, `*int64`, `*bool`, `*date.Date`, `*time.Time`, `*[]string`, `*db.JSON[[]string]`, `*json.RawMessage`, `*db.JSON[json.RawMessage]`) đều thoả mãn cùng ràng buộc generic như trường giá trị trực tiếp.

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
| `NewJSONInput(&p.Specs)` | `string`, `*string`, `json.RawMessage`, `*json.RawMessage`, `db.JSON[T]`, `*db.JSON[T]` | `.Rows(4..=30)`, `.Default(string)` |
| `NewRepeater(&p.OptionGroups)` | Cột JSON giá trị (`json.RawMessage`, `jsontext.Value`, `db.JSON[T]`; không nhận chuỗi); tầng 2 dùng `NewUntypedRepeater("values")` | `.Field(..)`, `.AddLabel(..)`, `.ItemKey(..)`, `.ItemLabel(..)`, `.LockField(..)`, `.Reorderable(..)`, `.Collapsible(..)`, `.Cloneable(..)`, `.MinItems(..)`, `.MaxItems(..)`, `.Columns(..)`, `.Default(..)` |

## Tám tuỳ chọn dùng chung cho mọi trường {#tuy-chon-chung}

Mọi builder trường đều có sẵn các phương thức cấu hình chung sau (`NewRepeater` không có `.Placeholder`):

- `.Label("...")` — ghi đè nhãn tự suy từ tên cột (`category_id` mặc định thành `"Category"`).
- `.Required()` — đánh dấu bắt buộc trên giao diện (giữ đồng bộ với `rule.Required` trong `Rules()`).
- `.Disabled()` — hiển thị trường ở chế độ chỉ đọc.
- `.DisabledWhen(Condition)` — khoá trường theo giá trị của một trường khác trong cùng phạm vi (xem chi tiết bên dưới).
- `.VisibleWhen(Condition)` — chỉ hiển thị trường khi điều kiện đúng; khi ẩn, máy chủ bỏ qua giá trị gửi lên và tính giá trị trường là `null` cho các điều kiện phụ thuộc.
- `.Hint("...")` — dòng hướng dẫn phụ dưới ô nhập.
- `.Placeholder("...")` — chữ gợi ý khi ô đang trống (trừ `NewRepeater`).
- `.ColumnSpan(1..4)` và `.ColumnSpanFull()` — đặt số cột chiếm dụng hoặc trải rộng hết hàng trong form nhiều cột.

## Ẩn hiện và khoá trường theo điều kiện (`VisibleWhen` & `DisabledWhen`) {#disabled-when}

Gắn `.VisibleWhen(tinoleaf.When...)` để ẩn hoàn toàn trường khi điều kiện sai (renderer không vẽ, không kiểm `required`, và máy chủ bỏ qua giá trị gửi lên giống trường bị khoá):

{{go-snippet:product-hidden-reason}}

Gắn `.DisabledWhen(tinoleaf.When...)` để giữ trường hiển thị ở trạng thái khoá trên trình duyệt và **bỏ qua giá trị gửi lên trên máy chủ** khi điều kiện đúng:

{{go-snippet:product-disabled-when}}

Trường gắn `.Disabled()` luôn bị khoá theo cùng cách: máy chủ không bao giờ ghi giá trị gửi lên cho trường đó.

### Bảng toán tử điều kiện (gắn cột và không gắn cột) {#bang-toan-tu-when}

Dùng `When*` gắn con trỏ cột trên form chính và form relation manager; dùng `WhenUntyped*` không gắn cột bên trong phần tử `Repeater` (kể cả tên `ItemKey` chuỗi và `LockField` bool) và trong hộp thoại custom action:

| Toán tử schema | Hàm gắn cột (`&m.Col`) | Hàm không gắn cột (`"field"`) | Kiểu trường đích | Kiểu giá trị so sánh |
| --- | --- | --- | --- | --- |
| `eq` | `tinoleaf.WhenEq(&m.Col, val)` | `tinoleaf.WhenUntypedEq("f", val)` | Trường đơn trị (`text`, `textarea`, `select`, `radio`, `toggle`, `number`, `money`, `date`, `datetime`) hoặc `ItemKey`/`LockField` | `toggle`/`LockField` → `bool`, `number`/`money` → số, còn lại → chuỗi |
| `neq` | `tinoleaf.WhenNeq(&m.Col, val)` | `tinoleaf.WhenUntypedNeq("f", val)` | Trường đơn trị | Như `WhenEq` |
| `in` | `tinoleaf.WhenIn(&m.Col, v1, v2...)` | `tinoleaf.WhenUntypedIn("f", v1, v2...)` | Trường đơn trị | Danh sách 1..50 giá trị cùng kiểu trường đích |
| `not_in` | `tinoleaf.WhenNotIn(&m.Col, v1, v2...)` | `tinoleaf.WhenUntypedNotIn("f", v1, v2...)` | Trường đơn trị | Danh sách 1..50 giá trị cùng kiểu trường đích |
| `filled` | `tinoleaf.WhenFilled(&m.Col)` | `tinoleaf.WhenUntypedFilled("f")` | Mọi loại trường | Không nhận giá trị (khác `null`, khác `""`, danh sách khác rỗng) |
| `blank` | `tinoleaf.WhenBlank(&m.Col)` | `tinoleaf.WhenUntypedBlank("f")` | Mọi loại trường | Không nhận giá trị (`null`, `""` hoặc danh sách rỗng) |

### Quy tắc khởi động và thứ tự đánh giá {#gioi-han-disabled-when}

`tinoleaf.New` kiểm tra lúc khởi động và dừng với hướng dẫn sửa nếu vi phạm:

- **Cùng phạm vi:** trường đích phải nằm trong cùng form chính (mọi section/tab), cùng form của relation manager, cùng hộp thoại custom action, hoặc cùng một phần tử `Repeater` (kể cả `ItemKey` và `LockField`). Không được trỏ tới chính mình.
- **Xâu chuỗi:** `VisibleWhen` **được phép nối chuỗi** miễn đồ thị phụ thuộc không tạo chu trình (ví dụ `kind` ẩn `question_type` → `question_type` tính là `null` → `options` cũng ẩn theo). `DisabledWhen` giữ nguyên luật không xâu chuỗi (đích không được tự có `DisabledWhen`) và chưa hỗ trợ trên `NewFileUpload` hay `NewMultiSelectRelation`.
- **Khớp kiểu và lựa chọn tĩnh:** với `eq`, `neq`, `in`, `not_in`, trường đích phải là trường đơn trị, giá trị phải hữu hạn và khớp kiểu; nếu đích là `Select` hoặc `Radio` có `.Option(..)` tĩnh thì mọi giá trị phải thuộc danh sách đã khai.

### Bắt buộc trên `CreateInput`, `UpdateInput` và hàm `Update` {#input-disabled-when}

Khi lưu (`POST`, `PATCH` trên form chính, form relation manager và hộp thoại action), máy chủ đánh giá theo thứ tự cố định: (1) gộp giá trị đang lưu (khi sửa) hoặc `.Default(..)`/trống (khi tạo và hộp thoại action), đè bằng giá trị gửi lên của các trường không bị khoá tĩnh; (2) tính `VisibleWhen` theo thứ tự phụ thuộc, trường đang ẩn đổi thành `null`; (3) tính `DisabledWhen` trên trạng thái đó. Mọi trường đang ẩn hoặc bị khoá đều bị **bỏ qua giá trị gửi lên**: khi sửa giữ nguyên giá trị đang lưu; khi tạo (và hộp thoại action) dùng `.Default(..)` hoặc bỏ trống; bên trong `Repeater`, khoá con của trường ẩn bị bỏ hẳn khỏi phần tử.

Vì lý do đó, struct input của mọi trường có `VisibleWhen` hoặc `DisabledWhen` **phải chấp nhận trạng thái vắng mặt** (`*T` hoặc `validation.Sometimes[T]` khi tạo, `validation.Sometimes[*T]` hoặc `validation.Sometimes[T]` khi sửa), và hàm `Update` chỉ ghi các trường có mặt để trường ẩn/khoá không bị ghi đè:

{{go-snippet:product-update-input}}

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
- forms/repeater | Repeater | Danh sách cấu trúc tối đa hai tầng, cờ khoá do máy chủ giữ và điều kiện `WhenUntyped*`.
- forms/json-input | JsonInput & JsonEntry | Nhập và xem dữ liệu JSON có kiểm tra cú pháp, giới hạn 65536 byte và định dạng 2 dấu cách.
- forms/validation | Kiểm tra dữ liệu | Kiểm tra giá trị gửi lên và khoá ngoại bằng `validation.For`.
- core-concepts/localization-and-money | Ngôn ngữ, tiền tệ và múi giờ | Hiểu cách lưu số nguyên của `NewMoneyInput` và mốc thời gian RFC 3339.
:::
