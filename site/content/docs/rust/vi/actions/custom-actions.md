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

## Action dạng liên kết (`url` và `new_tab`) {#link-actions}

Trên `Action<M, U>` một bản ghi không có biểu mẫu hộp thoại (`NoInput`), gọi `.url(|record: &M| -> Option<String>)` (và tuỳ chọn `.new_tab()`) thay cho `.handle(..)` để vẽ một liên kết `<a href>` thường (tải cả trang, không qua router SPA) ở đầu trang xem/sửa (`Resource::header_actions`) hoặc trong menu từng dòng (`Table::action`).

Action liên kết ở đầu trang sản phẩm trong Shop (`ProductResource::header_actions`):

{{snippet:product-link-action}}

Action liên kết ở từng dòng đơn hàng mở trong thẻ mới (`OrderResource::table`):

{{snippet:order-row-link-action}}

- **Kiểm `can_run` trước khi tính URL:** máy chủ luôn chạy `.can_run(user, record)` **trước** và chỉ gọi closure `.url(..)` khi `can_run` trả `true` (trên dòng bảng, bản ghi đang trong thùng rác luôn trả `false` và không tính URL).
- **Ẩn theo từng bản ghi:** trả về `None` sẽ ẩn action cho bản ghi đó (`_can.actions[tên] = false` và không có trong `_action_urls` của dòng; bỏ khỏi `Page.actions` trên trang xem/sửa).
- **Luật URL tương đối an toàn:** URL phải bắt đầu bằng `/` (ký tự thứ hai không phải `/`), không chứa `\`, khoảng trắng hay ký tự điều khiển và dài tối đa `2048` ký tự (cùng một luật với `TextColumn::url` và `TextEntry::url`). URL sai bị bỏ và ghi cảnh báo `warn` tối đa một lần cho mỗi action trong một request.
- **`new_tab()`:** thêm `target="_blank" rel="noopener noreferrer"` cùng văn bản ẩn cho trình đọc màn hình báo mở thẻ mới.
- **Không chạy qua `POST _action`:** `POST {path}/_action/{resource}/{tên}` tới một action liên kết trả `404` ngay lập tức, trước khi đọc thân request hay kiểm quyền resource.
- **Phạm vi:** chỉ hỗ trợ trên `Action<M, U>` (`NoInput`); không dùng cho `Action::with_input`, `HeaderAction` hay `BulkCustomAction`.

## Quy tắc `can_run` bắt buộc và kiểm tra lúc boot {#kiem-tra-boot}

`Panel::check()` từ chối khởi động ứng dụng (`PanelError`) nếu một action vi phạm bất kỳ quy tắc an toàn nào sau đây:

1. **Bắt buộc khai báo `can_run` và `handle` / `handle_batch` (hoặc `.url(..)`):** không có mặc định cho phép chạy; quên `.can_run(...)` làm app dừng ngay lúc boot, còn action không phải liên kết bắt buộc có `.handle(...)` / `.handle_batch(...)`.
2. **Ràng buộc action liên kết:** `.url(..)` không được đi cùng `.handle(..)`, `.field(..)` hay bất kỳ `.confirm*(..)` nào; `.new_tab()` bắt buộc phải đi cùng `.url(..)`.
3. **Tên slug hợp lệ, không trùng, không lấy tên dành riêng:** tên phải khớp quy tắc slug (chữ thường, số, `-`) và không được trùng `bulk_delete`, `edit`, `delete`, `view`, `restore`, `force_delete`, `bulk_restore`, `bulk_force_delete`.
4. **Dùng lại trên dòng và đầu trang sửa:** chỉ cho phép cùng tên giữa `Table::action` và `Resource::header_actions` khi khai báo schema hoàn toàn khớp nhau (nên tách thành hàm helper dùng chung như ví dụ Shop).
5. **Kiểu người dùng và trường quan hệ khớp panel:** `User` của action phải khớp `Resource::User`, `min_reason` nằm trong `1..=500`, và mọi `Select` quan hệ trong hộp thoại phải trỏ tới model đã đăng ký resource trong panel.

## Máy chủ kiểm gì khi chạy action {#tren-may-chu}

`POST {path}/_action/{resource}/{action}` kiểm theo thứ tự sau, dừng ở bước đầu tiên không đạt:

1. Tên action có trên resource (`404` nếu không), người dùng được `can_view_any` (`403`).
2. Action một bản ghi: `key` phải là bản ghi trong `query(user)` (`404`). Action hàng loạt: `ids` từ 1 đến 100 khoá (`422`), một khoá ngoài `query(user)` thì cả lô `404`.
3. `can_run` chạy **trước** mọi bước kiểm dữ liệu: người không có quyền nhận `403`, không bao giờ nhận `422`. Với action hàng loạt, bản ghi `can_run` từ chối bị bỏ qua và thông báo ghi số bản ghi đã bỏ qua; nếu cả lô bị từ chối thì không chạy gì và trả thông báo cảnh báo.
4. Lý do được cắt khoảng trắng hai đầu, dài tối đa 1.000 ký tự và ít nhất `min_reason` ký tự khi action dùng `.confirm_reason(..)`; rồi đến các trường của hộp thoại. Khoá của trường quan hệ phải là bản ghi người dùng được xem ở resource đích. Sai thì `422` trên đúng trường.
5. Handler chạy trong một giao dịch trên kết nối của model. Handler lỗi thì mọi thay đổi bị huỷ. Với action một bản ghi, nếu sau khi chạy bản ghi không còn trong `query(user)` (đổi chủ, bị xoá) thì giao dịch bị huỷ và trả `403`.

Mỗi dòng của bảng có `_can.actions` cho biết người dùng chạy được action dòng nào, nên nút không được phép không hiện.

## Kết quả `ActionOutcome` (`redirect` và `fill_form`) {#action-outcome}

Mọi handler trả về `ActionOutcome` với 4 mức thông báo (`ActionOutcome::success`, `warning`, `danger`, `info`), tuỳ chọn nội dung phụ `.body(...)`, điều hướng nội bộ `.redirect("orders")` (chuyển tới id trang bên trong panel), và `.fill_form(map)` để điền sẵn các ô chưa lưu trên trang sửa:

```rust check="ActionOutcome,success,body,redirect"
Ok(ActionOutcome::success("Đã xác nhận đơn hàng")
    .body("Đơn đã chuyển sang trạng thái Đang giao.")
    .redirect("orders"))
```

### Điền sẵn trường trên trang sửa (`fill_form`) {#fill-form}

Các action một bản ghi của resource (action đầu trang sửa/xem và action dòng) có thể trả `.fill_form(map)` chứa giá trị chưa lưu cho các trường trong form. Máy chủ tự bỏ mọi khoá không phải tên trường đã khai báo trên form resource, và bỏ hẳn `fill_form` đối với action hàng loạt hoặc action đầu bảng. Khi người dùng bấm action trên đầu trang sửa của đúng bản ghi đó, renderer điền giá trị vào trạng thái chưa lưu (bật thanh lưu kèm nút Hoàn tác một bước, không tự lưu):

{{snippet:product-fill-description}}

Trang tạo mới không có `fill_form`; nếu cần soạn nháp từ đầu, tạo bản nháp bằng `HeaderAction` ở đầu bảng rồi gọi `.redirect(format!("products/{}/edit", record.id))`.

:::cards
- actions/modals-and-forms | Hộp thoại xác nhận và biểu mẫu | Hộp xác nhận, gõ tên, bắt buộc lý do và biểu mẫu có kiểu `Input`.
- actions/bulk-delete-action | BulkDeleteAction | Xoá hàng loạt tích hợp sẵn trong một giao dịch.
:::
