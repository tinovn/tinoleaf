---
title: Hộp thoại xác nhận và biểu mẫu
navTitle: Hộp thoại & biểu mẫu
groupTitle: Thao tác tự định nghĩa
description: Cấu hình hộp xác nhận thường, gõ tên xác nhận, bắt buộc ghi lý do và biểu mẫu có kiểu Input cho action tự định nghĩa trong Rust.
order: 60.5
---

Một action không khai báo `.confirm*` và không có `.field(...)` sẽ thực thi ngay khi bấm. Khi thao tác cần xác nhận hoặc thu thập dữ liệu bổ sung, Tinoleaf tự vẽ `ActionDialog` với nút **Huỷ** đứng trước nút chính, khoá nền ngoài (`closeOnBackdrop={false}`) cho biểu mẫu và lý do, đồng thời giữ nguyên toàn bộ chữ đã gõ khi gặp lỗi `422` hoặc làm mới phiên CSRF.

## Ba kiểu hộp thoại xác nhận {#kieu-xac-nhan}

| Phương thức | Kiểu lược đồ | Khi nào nên dùng |
| --- | --- | --- |
| `.confirm(title, description)` | `confirm` | Thao tác chuyển trạng thái bình thường, chỉ cần một lần xác nhận |
| `.confirm_type_name(title, description)` | `type_name` | Thao tác nguy hiểm yêu cầu gõ chính xác tên bản ghi hoặc tên thao tác |
| `.confirm_reason(title, description, min_reason)` | `reason` | Thao tác cần lưu lý do kiểm toán (`min_reason` từ `1..=500`, đọc ở `ctx.reason`) |

Bạn có thể đổi chữ hai nút ở chân hộp thoại bằng `.confirm_label(...)` và `.cancel_label(...)`:

```rust check="Action,Color,ActionContext,ActionOutcome,make,color,confirm_reason,confirm_label,cancel_label,can_run,handle,warning"
Action::<Order, User>::make("void-order", "Huỷ hoá đơn")
    .color(Color::Danger)
    .confirm_reason(
        "Huỷ hoá đơn này?",
        "Lý do sẽ được lưu vào nhật ký vận hành.",
        10,
    )
    .confirm_label("Xác nhận huỷ")
    .cancel_label("Đóng")
    .can_run(|user, _order| user.is_admin)
    .handle(|ctx: ActionContext<User>, order: Order| async move {
        let _reason = ctx.reason.as_deref().unwrap_or("");
        Ok(ActionOutcome::warning(format!("Đã huỷ #{}", order.code)))
    })
```

## Biểu mẫu trong hộp thoại với `.input::<In>()` {#bieu-mau-hop-thoai}

Khi hộp thoại cần nhiều trường hơn một lý do đơn lẻ, khai báo struct `Input` với `#[derive(Deserialize, ValidatesRequest)]`, gắn `.input::<In>()` và khai báo từng trường bằng `make_untyped("<ten_truong>")`:

```rust check="Action,Textarea,Toggle,TextInput,Select,ActionOutcome,make,input,field,make_untyped,label,required,max_length,default,can_run,handle,warning"
Action::<Order, User>::make("cancel-order", "Huỷ đơn")
    .input::<CancelOrderInput>()
    .confirm("Huỷ đơn hàng", "Nhập lý do để lưu lịch sử xử lý.")
    .field(
        Textarea::make_untyped("reason")
            .label("Lý do huỷ")
            .required()
            .max_length(500),
    )
    .field(Toggle::make_untyped("restock").label("Hoàn tồn kho").default(true))
    .can_run(|user, _order| user.is_admin)
    .handle(|_ctx, order: Order, input: CancelOrderInput| async move {
        let _ = (&input.reason, input.restock);
        Ok(ActionOutcome::warning(format!("Đã huỷ #{}", order.code)))
    })
```

Mọi builder trường dùng được trong hộp thoại đều có `make_untyped`: `TextInput`, `Textarea`, `Select`, `MultiSelect`, `CheckboxList`, `Radio`, `TagsInput`, `Toggle`, `NumberInput`, `MoneyInput`, `DatePicker`, `DateTimePicker` và `JsonInput` (`FileUpload` và `Repeater` không dùng trong hộp thoại action). Với `Select::make_untyped("...").relationship(...)`, renderer tự động gửi kèm `?action=<ten>&record=<key>` tới `GET {path}/_options/{resource}/{field}`.

Các trường trong hộp thoại hỗ trợ đầy đủ `.visible_when(..)` và `.disabled_when(..)` qua nhóm hàm `When` không gắn cột (`When::eq_untyped`, `When::neq_untyped`, `When::is_in_untyped`, `When::not_in_untyped`, `When::filled_untyped`, `When::blank_untyped`). Vì hộp thoại không có bản ghi đang lưu, giá trị gửi lên của trường ẩn hoặc bị khoá sẽ bị bỏ qua và thay bằng `.default(..)` (hoặc để trống).

## Xử lý `422` và làm mới phiên CSRF {#xu-ly-loi}

1. **Lỗi kiểm dữ liệu (`422`):** hộp thoại giữ mở và giữ nguyên dữ liệu đã gõ, gắn thông báo lỗi đỏ ngay dưới từng trường tương ứng và tự động chuyển con trỏ bàn phím tới ô lỗi đầu tiên.
2. **Phiên CSRF hết hạn (`session-refreshed`):** renderer làm mới cookie qua `GET _me`, **không** tự gửi lại lệnh ghi, giữ nguyên mọi chữ đã nhập và hiện thanh thông báo nhắc bấm lại.
3. **Thứ tự bảo mật trên máy chủ:** `can_run` luôn chạy **trước** bước kiểm `reason` và `data` để người không có quyền nhận `403`, không bao giờ lộ quy tắc `422`.

:::cards
- actions/custom-actions | Thao tác tự định nghĩa | Khai báo `Action`, `HeaderAction` và `BulkCustomAction`.
- forms/text-input | Các trường biểu mẫu | Xem đầy đủ tuỳ chọn cho từng loại trường có thể đặt trong hộp thoại.
:::
