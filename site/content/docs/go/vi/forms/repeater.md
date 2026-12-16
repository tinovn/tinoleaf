---
title: Repeater
navTitle: Repeater
groupTitle: Trường nhập
description: Trường danh sách cấu trúc NewRepeater và NewUntypedRepeater trong Go — lồng tối đa hai tầng, khoá phần tử do máy chủ giữ, điều kiện WhenUntyped* và tám luật chuẩn hoá trên máy chủ.
order: 40.87
---

`tinoleaf.NewRepeater` cho phép soạn danh sách các mục có cấu trúc ngay trong biểu mẫu tạo/sửa của resource và biểu mẫu của relation manager (tối đa **2 tầng** lồng nhau bằng `tinoleaf.NewUntypedRepeater`). Mọi mục lưu thành mảng JSON trong một cột JSON của model.

## Ví dụ thực tế trên `Products` {#vi-du-shop}

Ứng dụng mẫu Shop Go dùng `NewRepeater(&p.OptionGroups)` cho nhóm lựa chọn sản phẩm (2 tầng: nhóm lựa chọn → danh sách giá trị), có cờ khoá `locked`, điều kiện ẩn hiện `VisibleWhen` và khoá trường con `DisabledWhen`:

{{go-snippet:product-option-groups}}

## Kiểu cột hỗ trợ {#kieu-cot-ho-tro}

`tinoleaf.NewRepeater(&m.Col)` chỉ chấp nhận cột JSON giá trị (kiểm lúc khởi động qua `tinoleaf.New`):

- `json.RawMessage` và `*json.RawMessage`
- `jsontext.Value` và `*jsontext.Value`
- `db.JSON[T]` và `*db.JSON[T]` (ví dụ `*db.JSON[json.RawMessage]` hoặc `*db.JSON[[]OptionGroup]`)

Cột chuỗi thuần (`string`, `*string`) bị từ chối lúc khởi động — dùng cột JSON thực của CSDL.

## Các phương thức cấu hình {#phuong-thuc}

| Phương thức | Mặc định | Công dụng |
| --- | --- | --- |
| `.Field(field)` | Bắt buộc (`1..=30`) | Thêm trường con không gắn cột (`NewInput*` hoặc `NewUntypedRepeater`) |
| `.AddLabel("...")` | Mặc định giao diện | Nhãn nút thêm mục mới |
| `.ItemKey("code")` | Không đặt | Khoá chuỗi do ứng dụng đặt để khớp mục cũ khi sửa |
| `.ItemLabel("name")` | Không đặt | Tên trường con (không phải Repeater) hiển thị làm tiêu đề mục |
| `.LockField("locked")` | Không đặt | Cờ bool do máy chủ giữ; mục `true` không thể bị xoá; cần khai kèm `ItemKey` |
| `.Reorderable(bool)` | `true` | Bật/tắt kéo thả và nút chuyển lên/xuống giữa các mục |
| `.Collapsible(bool)` | `false` | Cho phép thu gọn / mở rộng từng mục |
| `.Cloneable(bool)` | `false` | Cho phép nhân bản một mục (bỏ `item_key` ở bản sao) |
| `.MinItems(n)` | Không đặt (`0..=200`) | Số mục tối thiểu khi lưu (`.Required()` yêu cầu ít nhất `1`) |
| `.MaxItems(n)` | Trần máy chủ `200` | Số mục tối đa khi lưu (`1..=200`) |
| `.Columns(n)` | `1` | Số cột lưới (`1..=4`) cho các trường con bên trong mỗi mục |
| `.Default(items...)` | Rỗng | Danh sách `schema.RepeaterItem` khởi tạo trên trang tạo mới |

`Repeater` hỗ trợ các tuỳ chọn chung `.Label(..)`, `.Required()`, `.Disabled()`, `.DisabledWhen(..)`, `.VisibleWhen(..)`, `.Hint(..)`, `.ColumnSpan(..)`, `.ColumnSpanFull()`, và không có `.Placeholder(..)`.

## Trường con và điều kiện không gắn cột {#truong-con}

Bên trong `NewRepeater`, mọi trường con phải dùng hàm tạo không gắn cột: `NewInputText`, `NewInputTextarea`, `NewInputSelect` (lựa chọn `.Option(..)` tĩnh hoặc `.OptionsUsing(..)` động), `NewInputRadio`, `NewInputToggle`, `NewInputNumber`, `NewInputMoney`, `NewInputDatePicker`, `NewInputDateTimePicker`, `NewInputMultiSelect` (tĩnh hoặc `.OptionsUsing(..)` động), `NewInputCheckboxList`, `NewInputTags`, hoặc `NewUntypedRepeater` (tầng 2).

Điều kiện `.VisibleWhen(..)` và `.DisabledWhen(..)` trên trường con dùng bộ hàm `WhenUntyped*` trỏ tới trường anh em trong cùng phần tử, hoặc tới tên `ItemKey` (kiểu chuỗi) và `LockField` (kiểu bool):

```go check="NewUntypedRepeater,Label,VisibleWhen,WhenUntypedIn,ItemKey,LockField,Field,NewInputText,DisabledWhen,WhenUntypedEq,Required,MaxLength"
tinoleaf.NewUntypedRepeater("values").
	Label("Giá trị lựa chọn").
	VisibleWhen(tinoleaf.WhenUntypedIn("display", "buttons", "dropdown")).
	ItemKey("code").
	LockField("locked").
	Field(
		tinoleaf.NewInputText("label", "Nhãn").
			Required().
			MaxLength(40).
			DisabledWhen(tinoleaf.WhenUntypedEq("locked", true)),
	)
```

## Lựa chọn phụ thuộc trong phần tử {#lua-chon-phu-thuoc}

Trường con `NewInputSelect` và `NewInputMultiSelect` bên trong Repeater (cả hai tầng, trên biểu mẫu chính của resource — không hỗ trợ trong `RelationManager`) có thể dùng `.OptionsUsing(..)` và `.DependsOn(..)`. Khi người dùng đổi trường phụ thuộc cùng phần tử, bộ hiển thị gọi `POST {path}/_options/{resource}/{field_path}` với đường dẫn chấm không chứa chỉ số (ví dụ `option_groups.show_if_value`), gửi kèm `Form`, `Item` và `ItemIndex` (`[1]` hoặc `[1, 0]`). Khi lưu, máy chủ gọi lại callback cho từng phần tử đang hiện và không bị khoá rồi trả `422` đúng đường dẫn ô (như `option_groups.1.show_if_value`) nếu giá trị ngoài danh sách.

{{go-snippet:product-dependent-options}}

## Kiểm tra lúc khởi động {#kiem-tra-khoi-dong}

`tinoleaf.New` dừng khởi động kèm thông báo sửa nếu phát hiện:

- Đặt `Repeater` trong hộp thoại custom action (chỉ hỗ trợ form chính và form relation manager).
- Lồng quá 2 tầng (`Repeater` tầng 2 chứa thêm `Repeater`).
- Số trường con ngoài `1..=30`, trùng tên trường con, hoặc trùng tên với `ItemKey` / `LockField`.
- Dùng trường con bị cấm: `NewFileUpload`, `NewInputJSON`, hoặc `Select`/`MultiSelect` có `.Relationship(..)` / `NewMultiSelectRelation`.
- `ItemLabel` không trỏ tới trường con đã khai hoặc trỏ tới Repeater con; `MinItems > MaxItems`; `ColumnSpan` số vượt quá `Columns` của Repeater.

## Tám luật chuẩn hoá trên máy chủ khi lưu {#tam-luat-may-chu}

Trước khi gọi `ValidateInto` và handler `Create`/`Update`, máy chủ áp đệ quy từng tầng (trả `422` theo đường dẫn chấm như `option_groups.1.values.0.label` và ngôn ngữ `Panel.Locale`):

1. **Hình dạng:** giá trị phải là mảng object hoặc `null` (`null` = mảng rỗng); khoá lạ bị bỏ; từng ô phải đúng kiểu theo loại trường con.
2. **Số phần tử:** kiểm `MaxItems` (trần mặc định `200`), `MinItems`, và `Required` (`>= 1`).
3. **Khoá phần tử (`ItemKey`):** khi sửa, khoá trùng mục đang lưu ở cùng tầng và cùng mục cha được nhận là mục cũ; khoá không khớp bị bỏ thành mục mới; hai mục trùng khoá trả `422` tại `items.{i}`; khi tạo mọi khoá đều bị bỏ; mục mới lưu **không mang khoá** để ứng dụng tự đặt.
4. **Cờ khoá (`LockField`):** hoàn toàn do máy chủ giữ — mục cũ giữ đúng giá trị đang lưu (thiếu → `false`), mục mới là `false`, giá trị client gửi bị bỏ qua.
5. **Chống xoá mục khoá:** khi sửa, mọi mục đang lưu có `LockField == true` hoặc chứa mục con đã khoá phải còn trong bản gửi lên dưới đúng mục cha; thiếu hoặc ẩn đi trả `422` (`"Không xoá được «{nhãn}» vì đã khoá."`).
6. **Trường con ẩn và bị khoá:** tính `VisibleWhen` theo thứ tự phụ thuộc (trường ẩn thành `null` và bị **bỏ khỏi phần tử** khi lưu), rồi tính `Disabled`/`DisabledWhen` (mục cũ giữ giá trị cũ, mục mới dùng `.Default(..)` hoặc bỏ).
7. **Kiểm trường con đang hiện:** kiểm `Required`, `MaxLength` (theo ký tự Unicode), lựa chọn tĩnh, `Min`/`Max` số và tiền, định dạng `date`/`datetime`, giới hạn thẻ và đệ quy tầng con.
8. **Chuyển vào input ứng dụng:** mảng JSON đã chuẩn hoá đi vào `CreateInput` / `UpdateInput` (`*json.RawMessage`, `validation.Sometimes[*json.RawMessage]`, `[]map[string]any` hoặc slice struct).

## Tự đặt khoá cho mục mới trong `Create` / `Update` {#dat-khoa-moi}

Tinoleaf không tự sinh `ItemKey`; ứng dụng tự đặt mã (ví dụ `g_<n>` / `v_<n>` tăng dần) khi lưu để kiểm soát định dạng mã ổn định theo nghiệp vụ:

{{go-snippet:product-option-group-codes}}

## Hiển thị trên trang xem chi tiết {#trang-xem}

Không có entry riêng cho Repeater. Để hiện dữ liệu của cột `NewRepeater` trên trang xem (`Infolist`), dùng `tinoleaf.NewJSONEntry(&p.OptionGroups)` — máy chủ trả chuỗi JSON thụt lề 2 dấu cách.

:::cards
- forms/fields | Các loại trường | Xem bảng đủ mười lăm trường, `VisibleWhen`, `DisabledWhen` và `WhenUntyped*`.
- forms/json-input | JsonInput & JsonEntry | Dùng `NewJSONEntry` hiển thị cột JSON hoặc Repeater trên infolist.
:::
