---
title: Xoá mềm và thùng rác
navTitle: Xoá mềm & thùng rác
description: Bật vòng đời xoá mềm với cột deleted_at trên Resource Rust, tách quyền can_restore / can_force_delete và bộ lọc Thùng rác ?trashed=with|only.
order: 34.5
---

Xoá mềm giữ lại các bản ghi đã xoá trong bảng bằng cột mốc thời gian có thể rỗng (`deleted_at: Option<Timestamp>`), ẩn chúng khỏi danh sách mặc định, ô chọn quan hệ và widget bảng, đồng thời cho phép người có quyền xem thùng rác, khôi phục hoặc xoá vĩnh viễn.

## Khai báo cột xoá mềm trên Resource {#khai-bao}

Vì ORM của `laravel-rust` không tự gắn global scope `WHERE deleted_at IS NULL`, bạn chỉ cần trả cột có kiểm kiểu từ `Resource::soft_delete_column()` để Tinoleaf tự động bật cờ `table.soft_deletes` và lọc bản ghi đã xoá trên mọi đường đọc mặc định:

```rust check="Resource,Column,Timestamp,soft_delete_column,can_restore,can_force_delete,deleted_at"
fn soft_delete_column() -> Option<Column<Self::Model, Option<Timestamp>>> {
    Some(SoftProduct::deleted_at)
}

fn can_restore(user: &Self::User, _record: &Self::Model) -> bool {
    user.role == "admin"
}

fn can_force_delete(user: &Self::User, _record: &Self::Model) -> bool {
    user.role == "admin"
}
```

Các resource không ghi đè `soft_delete_column()` giữ mặc định `None` và tiếp tục xoá cứng như bản `0.1.0`. Hai quyền `can_restore` và `can_force_delete` mặc định luôn trả `false` (từ chối mọi tài khoản cho đến khi bạn mở tường minh).

## Gắn thao tác thùng rác trên bảng {#thao-tac-bang}

Gắn bộ bốn thao tác dựng sẵn `RestoreAction`, `ForceDeleteAction`, `BulkRestoreAction` và `BulkForceDeleteAction` cùng với `EditAction`, `DeleteAction`, `BulkDeleteAction`:

```rust check="Table,TextColumn,EditAction,DeleteAction,RestoreAction,ForceDeleteAction,BulkDeleteAction,BulkRestoreAction,BulkForceDeleteAction,make,label,action,bulk_action"
Table::new()
    .column(TextColumn::make(SoftProduct::name).label("Sản phẩm"))
    .action(EditAction)
    .action(DeleteAction)
    .action(RestoreAction)
    .action(ForceDeleteAction)
    .bulk_action(BulkDeleteAction)
    .bulk_action(BulkRestoreAction)
    .bulk_action(BulkForceDeleteAction)
```

> [!WARNING]
> `Panel::check` kiểm tra ngay lúc khởi động: nếu bảng gắn bất kỳ action nào trong bốn action trên mà resource chưa khai báo `soft_delete_column()`, ứng dụng sẽ dừng khởi động kèm thông báo chỉ dẫn.

## Hành vi giao diện và hợp đồng HTTP {#giao-dien-http}

| Thành phần | Hành vi khi bật `soft_deletes` |
| --- | --- |
| Bộ lọc **Thùng rác** | Tự hiện trên hàng lọc với 3 chế độ: **Thùng rác: mặc định** (ẩn đã xoá), **Cả đã xoá** (`?trashed=with`) và **Chỉ thùng rác** (`?trashed=only`) |
| `GET _rows/{slug}` | Mặc định chỉ trả dòng có `deleted_at IS NULL`; truyền giá trị `trashed` lạ hoặc truyền trên resource không bật xoá mềm trả `422` |
| Ô chọn `_options` và `TableWidget` | Luôn ẩn bản ghi đã xoá mềm để không gán nhầm bản ghi trong thùng rác vào quan hệ mới |
| Dòng trong thùng rác (`_can.trashed`) | Gắn nhãn **Đã xoá**, ẩn nút **Sửa** / **Xoá** thường, chỉ hiện **Khôi phục** và **Xoá vĩnh viễn** theo `_can.restore` và `_can.force_delete` |
| Trang Xem và trang Sửa (`page.trashed`) | Hiển thị cảnh báo vàng `"Bản ghi này đang nằm trong thùng rác."` đầu trang kèm nút **Khôi phục** khi có quyền. Trang Sửa chỉ xem: các trường bị khóa, không có nút lưu |
| Bảng quan hệ của bản ghi trong thùng rác | Chỉ xem. Thêm, sửa, xóa, sắp xếp, gắn hay gỡ bản ghi con trả `409` kèm câu báo khôi phục bản ghi cha trước |
| `DELETE _records/{slug}/{key}` | Chuyển bản ghi chưa xoá vào thùng rác (`ConfirmDialog` xác nhận nhẹ nhàng); bản ghi đã ở trong thùng rác trả `404` |
| `POST _action/{slug}/restore` và `bulk_restore` | Nạp bản ghi đang ở trong thùng rác qua `query(user)`, kiểm `can_restore` trong một giao dịch và đặt `deleted_at = NULL` |
| `POST _action/{slug}/force_delete` và `bulk_force_delete` | Chỉ nạp bản ghi đang ở trong thùng rác (bản ghi chưa xoá trả `404`), kiểm `can_force_delete`, yêu cầu gõ đúng tên bản ghi ở giao diện đơn lẻ, xoá cứng khỏi CSDL; vướng khoá ngoại trả `409 Conflict` và không xoá gì |
| Custom action | Chỉ chạy trên bản ghi chưa xoá: bản ghi trong thùng rác trả `404`, và dòng trong thùng rác có mọi `_can.actions` là `false` |

Khi bật xoá mềm, Tinoleaf tự đặt `deleted_at` lúc **Xoá**; hàm `Resource::delete` của bạn chỉ còn được gọi khi **Xoá vĩnh viễn**. Lệnh `make:tinoleaf-resource --generate` thấy model có `deleted_at: Option<Timestamp>` thì tự sinh `soft_delete_column()`, bốn thao tác thùng rác và hai quyền `restore`, `force_delete` trong policy (đều trả `false` kèm `TODO(tinoleaf)`).

## Lưu ý ràng buộc `UNIQUE` trong cơ sở dữ liệu {#unique-index}

Chỉ mục `UNIQUE` (như `products.sku`) vẫn bao gồm các bản ghi đang nằm trong thùng rác. Khi người dùng tạo mới một bản ghi có SKU trùng với bản ghi đã xoá mềm, quy tắc `unique(...)` của `laravel-rust` kiểm toàn bảng nên trả `422` rõ ràng theo trường thay vì để CSDL ném lỗi `500`. Nếu nghiệp vụ cho phép tái sử dụng SKU của bản ghi đã xoá mềm, hãy dùng chỉ mục duy nhất từng phần (`WHERE deleted_at IS NULL`) trên PostgreSQL hoặc đổi tên SKU trước khi xoá mềm.

:::cards
- actions/restore-action | RestoreAction | Khôi phục từng dòng và hàng loạt từ thùng rác.
- actions/force-delete-action | ForceDeleteAction | Xoá vĩnh viễn bản ghi với hộp gõ tên xác nhận và xử lý 409.
- resources/authorization | Phân quyền resource | Đầy đủ 7 quyền trên trait Resource khi bật xoá mềm.
:::
