---
title: Thao tác tự định nghĩa
navTitle: Custom actions
groupTitle: Thao tác tự định nghĩa
description: Khai báo Action (dòng và đầu trang sửa), HeaderAction (đầu trang danh sách) và BulkCustomAction (hàng loạt) với can_run bắt buộc và kiểm tra lúc boot trong Rust.
order: 60.4
---

Tinoleaf cung cấp ba builder thao tác tự định nghĩa chạy cùng một hợp đồng `POST {path}/_action/{resource}/{action}`:

- **`Action<M, U>`** — gắn vào thực đơn từng dòng qua `Table::action(...)` và/hoặc đầu trang sửa qua `Resource::header_actions()`.
- **`HeaderAction<U>`** — gắn vào đầu trang danh sách qua `Table::header_action(...)` (không gắn với một bản ghi cụ thể).
- **`BulkCustomAction<M, U>`** — gắn vào thanh chọn nhiều dòng qua `Table::bulk_action(...)` (nhận từ `1` đến `100` khoá `ids`).

:::showcase action-custom

## Ví dụ thực tế trên `OrderResource` {#vi-du-shop}

Ứng dụng mẫu Shop khai báo ba thao tác trên đơn hàng (`confirm-order`, `cancel-order`, `mark-paid`), dùng lại cùng định nghĩa cho cả dòng bảng lẫn đầu trang sửa:

{{snippet:order-custom-actions}}

## Đăng ký vào `Table` và `Resource` {#dang-ky}

```rust check="Table,Resource,ResourceAction,action,header_action,bulk_action,header_actions"
impl Resource for OrderResource {
    fn table(table: Table<Order>) -> Table<Order> {
        table
            .header_action(recalculate_stock_action())
            .action(confirm_order_action())
            .action(cancel_order_action())
            .bulk_action(mark_paid_action())
    }

    fn header_actions() -> Vec<ResourceAction<Self::Model, Self::User>> {
        vec![
            confirm_order_action().into(),
            cancel_order_action().into(),
        ]
    }
}
```

## Thao tác đầu trang danh sách (`HeaderAction`) {#header-action}

Dùng `HeaderAction::make(name, label)` cho thao tác cấp bảng không gắn một dòng cụ thể. Nếu `can_run(user)` trả `false`, nút sẽ bị loại khỏi `table.header_actions` khi phát `GET _schema`:

```rust check="HeaderAction,Icon,Color,ActionOutcome,make,icon,color,confirm_type_name,can_run,handle,success"
HeaderAction::<User>::make("recalculate-stock", "Đồng bộ tồn kho")
    .icon(Icon::Bolt)
    .color(Color::Info)
    .confirm_type_name(
        "Đồng bộ tồn kho toàn cửa hàng",
        "Hành động sẽ tính lại tồn kho từ toàn bộ đơn hàng.",
    )
    .can_run(|user| user.is_admin)
    .handle(|_ctx| async move {
        Ok(ActionOutcome::success("Đã đồng bộ tồn kho"))
    })
```

## Quy tắc `can_run` bắt buộc và kiểm tra lúc boot {#kiem-tra-boot}

`Panel::check()` từ chối khởi động ứng dụng (`PanelError`) nếu một action vi phạm bất kỳ quy tắc an toàn nào sau đây:

1. **Bắt buộc khai báo `can_run` và `handle` / `handle_batch`:** không có mặc định cho phép chạy; quên `.can_run(...)` làm app dừng ngay lúc boot.
2. **Tên slug hợp lệ, không trùng, không lấy tên dành riêng:** tên phải khớp quy tắc slug (chữ thường, số, `-`) và không được trùng `bulk_delete`, `edit`, `delete`, `view`, `restore`, `force_delete`, `bulk_restore`, `bulk_force_delete`.
3. **Dùng lại trên dòng và đầu trang sửa:** chỉ cho phép cùng tên giữa `Table::action` và `Resource::header_actions` khi khai báo schema hoàn toàn khớp nhau (nên tách thành hàm helper dùng chung như ví dụ Shop).
4. **Kiểu người dùng và trường quan hệ khớp panel:** `User` của action phải khớp `Resource::User`, `min_reason` nằm trong `1..=500`, và mọi `Select` quan hệ trong hộp thoại phải trỏ tới model đã đăng ký resource trong panel.

## Kết quả `ActionOutcome` {#action-outcome}

Mọi handler trả về `ActionOutcome` với 4 mức thông báo (`ActionOutcome::success`, `warning`, `danger`, `info`), tuỳ chọn nội dung phụ `.body(...)` và điều hướng nội bộ `.redirect("orders")`:

```rust check="ActionOutcome,success,body,redirect"
Ok(ActionOutcome::success("Đã xác nhận đơn hàng")
    .body("Đơn đã chuyển sang trạng thái Đang giao.")
    .redirect("orders"))
```

:::cards
- actions/modals-and-forms | Hộp thoại xác nhận và biểu mẫu | Hộp xác nhận, gõ tên, bắt buộc lý do và biểu mẫu có kiểu `Input`.
- actions/bulk-delete-action | BulkDeleteAction | Xoá hàng loạt tích hợp sẵn trong một giao dịch.
:::
