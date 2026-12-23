---
title: Sửa trực tiếp trong ô
navTitle: Sửa trực tiếp trong ô
groupTitle: Hướng dẫn
description: Bật .Editable() trên TextColumn, NumberColumn, MoneyColumn và BadgeColumn trong Go để sửa nhanh một trường bằng Popover có kiểm quyền CanUpdate, DisabledWhen, UpdateInput và inScope.
order: 51.5
---

Bốn loại cột phổ biến nhất trên bảng danh sách — `TextColumn`, `NumberColumn`, `MoneyColumn` và `BadgeColumn` — hỗ trợ phương thức `.Editable()` để người dùng sửa nhanh từng ô ngay trên dòng bảng mà không cần mở trang Sửa toàn bộ biểu mẫu. Bình thường ô vẫn hiển thị chữ, số tiền hoặc `StatusBadge` tĩnh gọn gàng; chỉ khi rê chuột hoặc focus bàn phím vào ô nằm trong `row._can.editable_columns` mới hiện khung nét đứt mảnh và bấm mở `Popover` có hai nút `Huỷ` / `Lưu` tường minh (`Enter` để lưu, `Esc` để huỷ).

`ToggleColumn` cũng sửa được, không qua hộp thoại: xem [ToggleColumn](tables/toggle-column).

:::showcase table-inline-edit

## Khai báo cột `.Editable()` {#khai-bao}

Gọi `.Editable()` trên cột của `Resource.Table`. Khi khởi động, Tinoleaf tự động ghép cột với trường cùng tên trong `Resource.Form` để kế thừa trọn vẹn siêu dữ liệu nhập liệu (`Required`, `Min`, `Max`, `Step`, `MaxLength`, `Options`), điều kiện `DisabledWhen` / `VisibleWhen` và bộ luật `Update` của resource:

{{go-snippet:product-inline-edit}}

Với `BadgeColumn`, danh sách lựa chọn trong `Popover` mặc định lấy từ các lựa chọn tĩnh của trường `Select` hoặc `Radio` tương ứng trong `Form`. Nếu chỉ muốn cho phép chuyển nhanh giữa một tập con trạng thái trên bảng, dùng `.EditableOptions(..)`:

```go check="NewBadgeColumn,Label,Option,EditableOptions,Choice,ColorWarning,ColorInfo,ColorSuccess,ColorNeutral"
tinoleaf.NewBadgeColumn(&o.Status).
	Label("Trạng thái").
	Option("new", "Chờ xử lý", schema.ColorWarning).
	Option("ship", "Đang giao", schema.ColorInfo).
	Option("paid", "Đã thanh toán", schema.ColorSuccess).
	Option("cancel", "Đã huỷ", schema.ColorNeutral).
	EditableOptions(
		schema.Choice{Value: "new", Label: "Chờ xử lý"},
		schema.Choice{Value: "ship", Label: "Đang giao"},
		schema.Choice{Value: "paid", Label: "Đã thanh toán"},
	)
```

## Kiểm tra lúc khởi động (`tinoleaf.New`) {#panel-check}

`tinoleaf.New` dừng khởi động ngay nếu cấu hình cột `.Editable()` rơi vào một trong các trường hợp không an toàn:

- Cột là khoá chính của model, dùng `tinoleaf.BelongsTo(..)` / `.Relationship(..)`, hoặc có `.URL(..)` / `.Download()`.
- Tên cột nằm trong `SensitiveFields` hoặc không khớp với một trường không khoá tĩnh (`.Disabled()`) cùng kiểu dữ liệu trong `Resource.Form`.
- Cột `BadgeColumn` ghép với trường `Select` nạp từ xa (`Relationship` / `OptionsUsing`), hoặc `.EditableOptions(..)` rỗng / chứa giá trị nằm ngoài tập lựa chọn tĩnh của trường biểu mẫu.
- Cột `.Editable()` đặt trên `TableWidget`, bảng tuỳ chỉnh của `RelationManager`, hoặc `PageTable` trên `CustomPage` (các bảng quan hệ kế thừa mặc định từ `TargetResource.Table` sẽ tự động bỏ cờ `editable`).

## Phân quyền theo dòng và hợp đồng `PATCH /_cell` {#bao-mat}

Ở mỗi dòng của `_rows`, máy chủ tính sẵn `row._can.editable_columns` và loại bỏ các cột không được sửa trên dòng đó (bản ghi đang trong thùng rác, `!CanUpdate`, hoặc trường đang bị `DisabledWhen` khoá hay `VisibleWhen` ẩn theo dữ liệu hiện tại của bản ghi).

Khi người dùng bấm **Lưu**, bộ hiển thị gửi `PATCH {path}/_records/{resource}/{key}/_cell` với thân `{ "column": "<tên_cột>", "value": <giá_trị> }`. Máy chủ thực thi thứ tự bảo mật cứng:

1. Kiểm phiên đăng nhập (`401`), quyền truy cập panel và `CanViewAny` (`403`).
2. Nạp bản ghi sống (`deleted_at IS NULL`) qua `Resource.Query(ctx, user)` — ngoài phạm vi hoặc nằm trong thùng rác trả `404`.
3. Kiểm `CanUpdate` **trước** khi giải mã và kiểm thân JSON (`403` luôn thắng `400` / `422`).
4. Chỉ chấp nhận cột khai báo `.Editable()` trên `Resource.Table`, kiểm lại `DisabledWhen` và `VisibleWhen` trên trạng thái hiện tại của bản ghi (`422` nếu trường đang bị khoá/ẩn).
5. Hợp nhất duy nhất trường được sửa vào trạng thái hiện tại của bản ghi (bao gồm các khoá quan hệ đang giữ) và kiểm qua `UpdateInput.Rules` (`422 ValidationError` hiện ngay trong `Popover`, bảo toàn nguyên vẹn bảng trung gian nhiều-nhiều và `Repeater`).
6. Ghi qua `Resource.Update` bên trong giao dịch CSDL và kiểm lại `inScope`: nếu giá trị mới đẩy bản ghi ra khỏi phạm vi `Query(ctx, user)`, giao dịch lập tức **rollback** và trả `403`.

## Kiểm thử {#kiem-thu}

```go check="ActingAs,PatchJSON,AssertStatus,AssertOK"
client.ActingAs(adminUser).
	PatchJSON("/admin/_records/products/1/_cell", map[string]any{"column": "price", "value": -5_000}).
	AssertStatus(422)

client.ActingAs(adminUser).
	PatchJSON("/admin/_records/products/1/_cell", map[string]any{"column": "price", "value": 415_000}).
	AssertOK()
```

:::cards
- tables/columns | Các loại cột | Tra cứu đủ bảy hàm tạo cột dữ liệu của bảng Go.
- forms/fields | Trường biểu mẫu | Khoá hoặc ẩn ô sửa nhanh theo trạng thái từng dòng với `DisabledWhen` và `VisibleWhen`.
:::
