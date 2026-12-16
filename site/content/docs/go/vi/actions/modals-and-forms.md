---
title: Hộp thoại xác nhận và biểu mẫu
navTitle: Hộp thoại & biểu mẫu
groupTitle: Thao tác tự định nghĩa
description: Cấu hình hộp xác nhận thường, gõ tên xác nhận, bắt buộc ghi lý do và biểu mẫu WithInput cho action tự định nghĩa trong Go.
order: 60.5
---

Một action không gọi `.Confirm*` và không có `.Field(...)` sẽ chạy ngay khi người dùng bấm. Khi cần xác nhận hoặc thu thập thêm dữ liệu, Tinoleaf mở `ActionDialog` với nút **Huỷ** đứng trước nút chính, tắt đóng khi bấm nền ngoài (`closeOnBackdrop={false}`) cho biểu mẫu và lý do, đồng thời giữ nguyên toàn bộ dữ liệu đã gõ khi gặp `422` hoặc làm mới phiên CSRF.

## Ba kiểu hộp thoại xác nhận {#kieu-xac-nhan}

| Phương thức | Kiểu lược đồ | Khi nào nên dùng |
| --- | --- | --- |
| `.Confirm(title, description)` | `confirm` | Thao tác chuyển trạng thái thông thường, chỉ cần xác nhận một lần |
| `.ConfirmTypeName(title, description)` | `type_name` | Thao tác nguy hiểm yêu cầu gõ chính xác tên bản ghi hoặc tên thao tác |
| `.ConfirmReason(title, description, minReason)` | `reason` | Thao tác cần lưu lý do kiểm toán (`minReason` trong `1..=500`, đọc ở `ctx.Reason`) |

Bạn có thể đổi nhãn hai nút ở chân hộp thoại bằng `.ConfirmLabel(...)` và `.CancelLabel(...)`:

```go check="NewAction,ColorDanger,ConfirmReason,ConfirmLabel,CancelLabel,CanRun,Handle,ActionContext,ActionOutcome,ActionWarning"
tinoleaf.NewAction[models.Order, models.User]("void-order", "Huỷ hoá đơn").
	Color(schema.ColorDanger).
	ConfirmReason(
		"Huỷ hoá đơn này?",
		"Lý do sẽ được lưu vào nhật ký vận hành.",
		10,
	).
	ConfirmLabel("Xác nhận huỷ").
	CancelLabel("Đóng").
	CanRun(func(o *models.Order) auth.Ability[models.User] {
		return func(ctx context.Context, u *models.User) error {
			return auth.Allow(u.IsAdmin)
		}
	}).
	Handle(func(ctx tinoleaf.ActionContext[models.User], o *models.Order) (tinoleaf.ActionOutcome, error) {
		_ = ctx.Reason
		return tinoleaf.ActionWarning(fmt.Sprintf("Đã huỷ #%s", o.Code)), nil
	})
```

## Biểu mẫu trong hộp thoại với `NewActionWithInput` {#bieu-mau-hop-thoai}

Khi hộp thoại thu thập nhiều trường dữ liệu, dùng `NewActionWithInput[In, M, U]` (hoặc `NewHeaderActionWithInput`, `NewBulkActionWithInput`) cùng các builder trường độc lập `NewInput*`:

```go check="NewActionWithInput,ColorDanger,Confirm,Field,NewInputTextarea,NewInputToggle,Required,MaxLength,Rows,Default,CanRun,Handle,ActionContext,ActionOutcome,ActionWarning"
tinoleaf.NewActionWithInput[CancelOrderInput, models.Order, models.User]("cancel-order", "Huỷ đơn").
	Color(schema.ColorDanger).
	Confirm("Huỷ đơn hàng", "Nhập lý do để lưu lịch sử xử lý.").
	Field(
		tinoleaf.NewInputTextarea("reason", "Lý do huỷ").
			Required().
			MaxLength(500).
			Rows(3),
	).
	Field(tinoleaf.NewInputToggle("restock", "Hoàn tồn kho").Default(true)).
	CanRun(func(o *models.Order) auth.Ability[models.User] {
		return func(ctx context.Context, u *models.User) error {
			return auth.Allow(u.IsAdmin)
		}
	}).
	Handle(func(ctx tinoleaf.ActionContext[models.User], o *models.Order, in CancelOrderInput) (tinoleaf.ActionOutcome, error) {
		_, _ = in.Reason, in.Restock
		return tinoleaf.ActionWarning(fmt.Sprintf("Đã huỷ #%s", o.Code)), nil
	})
```

Các hàm tạo trường không gắn cột cho hộp thoại action gồm: `NewInputText`, `NewInputTextarea`, `NewInputSelect`, `NewInputToggle`, `NewInputNumber`, `NewInputMoney`, `NewInputDatePicker`, `NewInputDateTimePicker`, `NewInputMultiSelect`, `NewInputCheckboxList`, `NewInputRadio`, `NewInputTags`, và `NewInputJSON`. Khi `NewInputSelect` gắn `.Relationship(...)`, renderer tự động gửi kèm `?action=<ten>&record=<key>` tới `GET {path}/_options/{resource}/{field}`.

## Điều kiện `VisibleWhen` và `DisabledWhen` trong hộp thoại {#dieu-kien-hop-thoai}

Trường trong hộp thoại action hỗ trợ `.VisibleWhen(..)` và `.DisabledWhen(..)` với các hàm không gắn cột `WhenUntypedEq`, `WhenUntypedNeq`, `WhenUntypedIn`, `WhenUntypedNotIn`, `WhenUntypedFilled`, `WhenUntypedBlank`:

```go check="NewInputSelect,Option,Default,NewInputTextarea,VisibleWhen,WhenUntypedEq,NewInputText,DisabledWhen"
tinoleaf.NewInputSelect("mode", "Chế độ").
	Option("auto", "Tự động").
	Option("manual", "Thủ công").
	Default("auto")

tinoleaf.NewInputTextarea("note", "Ghi chú").
	VisibleWhen(tinoleaf.WhenUntypedEq("mode", "manual"))

tinoleaf.NewInputText("tag", "Nhãn mặc định").
	Default("auto-tag").
	DisabledWhen(tinoleaf.WhenUntypedEq("mode", "auto"))
```

Vì hộp thoại action không có bản ghi đang lưu, trước khi giải mã vào `In` máy chủ đánh giá `VisibleWhen` rồi `DisabledWhen` trên giá trị gửi lên gộp với `.Default(..)`: trường bị ẩn hoặc bị khoá sẽ dùng `.Default(..)` nếu có, không thì bị bỏ trống. `NewRepeater` không dùng trong hộp thoại action.

## Xử lý `422` và làm mới phiên CSRF {#xu-ly-loi}

1. **Lỗi kiểm dữ liệu (`422`):** hộp thoại giữ mở và giữ nguyên dữ liệu đã gõ, gắn thông báo lỗi đỏ đúng từng ô và chuyển focus tới ô lỗi đầu tiên.
2. **Phiên CSRF hết hạn (`session-refreshed`):** renderer làm mới cookie qua `GET _me`, **không** tự gửi lại lệnh ghi, giữ nguyên mọi giá trị đã nhập và hiện thanh thông báo nhắc bấm lại.
3. **Thứ tự bảo mật trên máy chủ:** `CanRun` luôn chạy **trước** bước kiểm `reason` và `data` để người không có quyền nhận `403`, không bao giờ lộ quy tắc `422`.

:::cards
- actions/custom-actions | Thao tác tự định nghĩa | Khai báo `NewAction`, `NewHeaderAction` và `NewBulkAction`.
- forms/text-input | Các trường biểu mẫu | Xem đầy đủ tuỳ chọn cho từng loại trường có thể đặt trong hộp thoại.
:::
