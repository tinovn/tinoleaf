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
- **`external_url()`** (chỉ bản Rust, từ `0.4.2`): địa chỉ mở một trang khác, luôn ở thẻ mới. Chỉ nhận địa chỉ `https://` đầy đủ, không kèm tên người dùng hay mật khẩu, như [`TextEntry::external_url`](/vi/docs/rust/0.x/infolists/text-entry#external-url). Địa chỉ khác, kể cả đường dẫn trong trang, thì action bị ẩn ở bản ghi đó.
- **Không chạy qua `POST _action`:** `POST {path}/_action/{resource}/{tên}` tới một action liên kết trả `404` ngay lập tức, trước khi đọc thân request hay kiểm quyền resource.
- **Phạm vi:** dùng được trên `Action<M, U>` và `HeaderAction<U>` không có biểu mẫu hộp thoại; không dùng cho `with_input` hay `BulkCustomAction`.
- **Bản ghi trong thùng rác:** trang của bản ghi đã xóa vẫn giữ action dạng liên kết, và bỏ các action chạy trên máy chủ, vì chúng chỉ nhận bản ghi ngoài thùng rác (từ `0.4.3`). Trên bảng, dòng đã xóa không có cả hai loại.

```rust check="Action,make,can_run,url,external_url"
Action::<Order, User>::make("invoice-site", "Mở hoá đơn")
    .can_run(|user: &User, _: &Order| user.role == "admin")
    .url(|order: &Order| order.invoice_url.clone())
    .external_url()
```

`HeaderAction` ở đầu trang danh sách hoặc trang tuỳ biến không gắn với bản ghi nào nên địa chỉ là cố định. Địa chỉ nhận cả tham số, để mở một trang của panel với việc đã bày sẵn:

```rust check="HeaderAction,url,can_run"
HeaderAction::<User>::make("schedule", "Lên lịch bài")
    .can_run(|user: &User| user.role == "admin")
    .url("/admin/calendar?post=new")
```

- Trang của chính panel này mở tại chỗ, không tải lại. Đường dẫn khác của ứng dụng thì tải cả trang.
- Ở đây nhận thêm địa chỉ `https://`, vì địa chỉ viết sẵn trong mã, và luôn mở thẻ mới.
- `Panel::check()` từ chối mọi dạng khác: `//máy-chủ`, `http://`, `javascript:`, địa chỉ kèm tên người dùng, `\`, khoảng trắng hay ký tự điều khiển.

## Quy tắc `can_run` bắt buộc và kiểm tra lúc boot {#kiem-tra-boot}

`Panel::check()` từ chối khởi động ứng dụng (`PanelError`) nếu một action vi phạm bất kỳ quy tắc an toàn nào sau đây:

1. **Bắt buộc khai báo `can_run` và `handle` / `handle_batch` (hoặc `.url(..)`):** không có mặc định cho phép chạy; quên `.can_run(...)` làm app dừng ngay lúc boot, còn action không phải liên kết bắt buộc có `.handle(...)` / `.handle_batch(...)`.
2. **Ràng buộc action liên kết:** `.url(..)` không được đi cùng `.handle(..)`, `.field(..)` hay bất kỳ `.confirm*(..)` nào; `.new_tab()` và `.external_url()` bắt buộc phải đi cùng `.url(..)`.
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

## Ngữ cảnh yêu cầu cho nhật ký kiểm toán {#ngu-canh-yeu-cau}

`tinoleaf::RequestContext::current()` cho biết yêu cầu panel đang xử lý: panel, id và vai trò của người dùng đang đăng nhập, địa chỉ IP và cổng nguồn của máy khách, mã yêu cầu. Gọi được trong handler của action, trong `create`, `update`, `delete` của resource, trong `before_reorder` và mọi đoạn mã chúng gọi tới, không phải đổi chữ ký hàm:

```rust check="RequestContext,current,panel_id,user_id,user_roles,ip,port,request_id,Resource,delete"
async fn delete(record: Payout) -> laravel::Result<()> {
    let request = tinoleaf::RequestContext::current().expect("a panel request");
    audit::record(
        "payout.delete",
        &request.user_id,
        request.ip,
        request.port,
        request.request_id.as_deref(),
    )
    .await?;
    record.delete().await?;
    Ok(())
}
```

| Trường | Giá trị |
|---|---|
| `panel_id` | Id của panel, ví dụ `admin`. |
| `user_id` | Auth id của người dùng dạng chữ, giống `GET _me`. |
| `user_roles` | Giá trị `Panel::user_roles` trả cho người dùng; `None` khi không khai. |
| `ip` | Địa chỉ máy khách theo framework (`request.ip()`): sau proxy tin cậy (`middleware.trust_proxies([..])`) là chặng gần nhất trong `X-Forwarded-For` không phải proxy tin cậy; còn lại là địa chỉ của kết nối. Framework bỏ header chuyển tiếp từ mọi máy khác. |
| `port` | Cổng nguồn của máy khách: cổng của chính kết nối khi `ip` là máy kết nối; sau proxy tin cậy là cổng proxy ghi kèm địa chỉ đó trong `X-Forwarded-For` (`203.0.113.7:54321`), không có thì `None`. Không bao giờ lấy `X-Forwarded-Port`, vì đó là cổng máy khách kết nối tới. |
| `request_id` | Mã mà mọi dòng log của yêu cầu mang theo, trả về trong `X-Request-Id`. Máy khách có thể tự gửi mã này, nên chỉ dùng để nối các dòng log, không dùng làm khoá bí mật hay khoá duy nhất. |

- **Sau nginx:** muốn ghi cổng nguồn thì cho proxy ghi cổng kèm địa chỉ, ví dụ `proxy_set_header X-Forwarded-For "$remote_addr:$remote_port";`.
- **Có ở đâu:** mọi yêu cầu đã đăng nhập của panel, sau `access(..)` và `login_guard(..)`; không có ở `_login`. Ngoài yêu cầu của panel, và trong task tách bằng `tokio::spawn` hay `laravel::task::spawn`, giá trị là `None`: đọc trước rồi chuyển bản sao vào task.
- **Phân quyền:** handler của action có sẵn người dùng ở `ctx.user`, nên ứng dụng tự kiểm luật riêng (vai trò, hạn mức số tiền) và từ chối bằng `422` hoặc `403` trước khi làm.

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
