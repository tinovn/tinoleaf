---
title: Hộp thoại xác nhận và biểu mẫu
navTitle: Hộp thoại & biểu mẫu
groupTitle: Thao tác tự định nghĩa
description: Cấu hình hộp xác nhận thường, gõ tên xác nhận, bắt buộc ghi lý do và biểu mẫu hộp thoại với field và rules cho action tự định nghĩa trong PHP.
order: 60.5
---

Một action không gọi `->confirm*` và không có `->field(...)` sẽ chạy ngay khi người dùng bấm. Khi cần xác nhận hoặc thu thập thêm dữ liệu, Tinoleaf mở `ActionDialog` với nút **Huỷ** đứng trước nút chính, tắt đóng khi bấm nền ngoài (`closeOnBackdrop={false}`) cho biểu mẫu và lý do, đồng thời giữ nguyên toàn bộ dữ liệu đã gõ khi gặp `422` hoặc làm mới phiên CSRF.

## Ba kiểu hộp thoại xác nhận {#kieu-xac-nhan}

| Phương thức | Kiểu lược đồ | Khi nào nên dùng |
| --- | --- | --- |
| `->confirm($title, $description)` | `confirm` | Thao tác chuyển trạng thái thông thường, chỉ cần xác nhận một lần |
| `->confirmTypeName($title, $description)` | `type_name` | Thao tác nguy hiểm yêu cầu gõ chính xác tên bản ghi hoặc tên thao tác |
| `->confirmReason($title, $description, $minReason)` | `reason` | Thao tác cần lưu lý do kiểm toán (`$minReason` trong `1..500`, đọc ở `$ctx->reason`) |

Bạn có thể đổi nhãn hai nút ở chân hộp thoại bằng `->confirmLabel(...)` và `->cancelLabel(...)`:

```php check="Action,Color,confirmReason,confirmLabel,cancelLabel,canRun,handle,ActionContext,ActionOutcome,warning"
Action::make('void-order', 'Huỷ hoá đơn')
    ->color(Color::Danger)
    ->confirmReason(
        'Huỷ hoá đơn này?',
        'Lý do sẽ được lưu vào nhật ký vận hành.',
        10,
    )
    ->confirmLabel('Xác nhận huỷ')
    ->cancelLabel('Đóng')
    ->canRun(static fn (User $user, Order $order): bool => (bool) $user->is_admin)
    ->handle(static function (ActionContext $ctx, Order $order): ActionOutcome {
        $reason = $ctx->reason;

        return ActionOutcome::warning("Đã huỷ #{$order->code}");
    });
```

## Biểu mẫu trong hộp thoại với `field` và `rules` {#bieu-mau-hop-thoai}

Khi hộp thoại thu thập nhiều trường dữ liệu, gắn trực tiếp các trường từ `Tinoleaf\Forms\Components\*` bằng `->field(...)` (hoặc `->fields([...])`) và khai báo luật kiểm Laravel Validator qua `->rules([...])` ngay trên `Action`, `HeaderAction` hoặc `BulkAction`:

```php check="Action,Color,confirm,field,rules,Textarea,Toggle,required,maxLength,rows,default,canRun,handle,ActionContext,ActionOutcome,warning"
Action::make('cancel-order', 'Huỷ đơn')
    ->color(Color::Danger)
    ->confirm('Huỷ đơn hàng', 'Nhập lý do để lưu lịch sử xử lý.')
    ->field(
        Textarea::make('reason')
            ->label('Lý do huỷ')
            ->required()
            ->maxLength(500)
            ->rows(3),
    )
    ->field(Toggle::make('restock')->label('Hoàn tồn kho')->default(true))
    ->rules([
        'reason' => ['required', 'string', 'min:10', 'max:500'],
        'restock' => ['sometimes', 'boolean'],
    ])
    ->canRun(static fn (User $user, Order $order): bool => (bool) $user->is_admin)
    ->handle(static function (ActionContext $ctx, Order $order, array $data): ActionOutcome {
        $reason = (string) ($data['reason'] ?? '');
        $restock = (bool) ($data['restock'] ?? false);

        return ActionOutcome::warning("Đã huỷ #{$order->code}");
    });
```

Mười ba trường dùng được trong hộp thoại action gồm: `TextInput`, `Textarea`, `Select`, `Toggle`, `NumberInput`, `MoneyInput`, `DatePicker`, `DateTimePicker`, `MultiSelect`, `CheckboxList`, `Radio`, `TagsInput`, và `JsonInput`. Khi `Select` gắn `->relationship(...)`, bộ hiển thị tự động gửi kèm `?action=<ten>&record=<key>` tới `GET {path}/_options/{resource}/{field}`. `FileUpload` và `Repeater` không dùng trong hộp thoại action.

## Điều kiện `visibleWhen` và `disabledWhen` trong hộp thoại {#dieu-kien-hop-thoai}

Trường trong hộp thoại action hỗ trợ `->visibleWhen(..)` và `->disabledWhen(..)` dùng cùng lớp `Condition` (`Condition::eq`, `Condition::neq`, `Condition::in`, `Condition::notIn`, `Condition::filled`, `Condition::blank`):

```php check="Select,option,default,Textarea,visibleWhen,Condition,TextInput,disabledWhen"
Select::make('mode')
    ->label('Chế độ')
    ->option('auto', 'Tự động')
    ->option('manual', 'Thủ công')
    ->default('auto');

Textarea::make('note')
    ->label('Ghi chú')
    ->visibleWhen(Condition::eq('mode', 'manual'));

TextInput::make('tag')
    ->label('Nhãn mặc định')
    ->default('auto-tag')
    ->disabledWhen(Condition::eq('mode', 'auto'));
```

Vì hộp thoại action không có bản ghi đang lưu, trước khi chạy `Validator` máy chủ đánh giá `visibleWhen` rồi `disabledWhen` trên giá trị gửi lên gộp với `->default(..)`: trường bị ẩn hoặc bị khoá sẽ dùng `->default(..)` nếu có, không thì bị bỏ khỏi mảng dữ liệu.

## Xử lý `422` và làm mới phiên CSRF {#xu-ly-loi}

1. **Lỗi kiểm dữ liệu (`422`):** hộp thoại giữ mở và giữ nguyên dữ liệu đã gõ, gắn thông báo lỗi đỏ đúng từng ô và chuyển focus tới ô lỗi đầu tiên.
2. **Phiên CSRF hết hạn (`session-refreshed`):** bộ hiển thị làm mới cookie qua `GET _me`, **không** tự gửi lại lệnh ghi, giữ nguyên mọi giá trị đã nhập và hiện thanh thông báo nhắc bấm lại.
3. **Thứ tự bảo mật trên máy chủ:** `canRun` luôn chạy **trước** bước kiểm `reason` và `data` để người không có quyền nhận `403`, không bao giờ lộ quy tắc `422`.

:::cards
- actions/custom-actions | Thao tác tự định nghĩa | Khai báo `Action`, `HeaderAction` và `BulkAction`.
- forms/text-input | Các trường biểu mẫu | Xem đầy đủ tuỳ chọn cho từng loại trường có thể đặt trong hộp thoại.
:::
