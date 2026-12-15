---
title: Action
navTitle: Tổng quan
sectionTitle: Action
description: Gắn các thao tác có sẵn (EditAction, DeleteAction, BulkDeleteAction) và thao tác tự định nghĩa (Action, HeaderAction, BulkCustomAction) luôn kiểm quyền trên máy chủ cho Rust.
order: 60
---

Tinoleaf hỗ trợ cả ba thao tác tích hợp sẵn (`EditAction`, `DeleteAction`, `BulkDeleteAction`) lẫn hệ thống thao tác tự định nghĩa (`Action`, `HeaderAction`, `BulkCustomAction`) cho nút trên từng dòng, đầu trang danh sách/sửa và thanh chọn nhiều dòng. Mọi thao tác đều phải khai báo quyền `can_run` (hoặc hàm policy trên `Resource`) và luôn được máy chủ kiểm lại trước khi ghi dữ liệu.

| Thao tác | Cách đăng ký | Vị trí hiển thị | Hàm quyền được hỏi |
| --- | --- | --- | --- |
| `EditAction` | `Table::action(EditAction)` | Trên từng dòng | `Resource::can_update(user, record)` |
| `DeleteAction` | `Table::action(DeleteAction)` | Trên từng dòng (có hộp thoại xác nhận) | `Resource::can_delete(user, record)` |
| `BulkDeleteAction` | `Table::bulk_action(BulkDeleteAction)` | Thanh chọn nhiều dòng (có hộp thoại xác nhận) | `Resource::can_delete(user, record)` từng bản ghi |
| `Action` | `Table::action(...)` / `Resource::header_actions()` | Thực đơn dòng và/hoặc đầu trang sửa | `can_run(user, record)` bắt buộc |
| `HeaderAction` | `Table::header_action(...)` | Đầu trang danh sách | `can_run(user)` bắt buộc |
| `BulkCustomAction` | `Table::bulk_action(...)` | Thanh chọn nhiều dòng | `can_run(user, record)` từng bản ghi |
| `CsvExport` | `Table::export_csv(...)` | Đầu trang danh sách và thanh chọn nhiều dòng | `Resource::can_view_any` + `can_export(user)` bắt buộc |
| `CsvImport` | `Table::import_csv(...)` | Đầu trang danh sách (hộp thoại nhập CSV) | `Resource::can_create` + `can_import(user)` bắt buộc |

:::preview modal

## Thư viện component Action {#thu-vien-component}

:::gallery actions

## Ẩn hiện theo dòng và kiểm tra lại trên máy chủ {#quyen-tung-dong}

Mỗi dòng trả về từ `GET {path}/_rows/{resource}` đều kèm `_can: { view, update, delete, actions }`. Khi `can_update`, `can_delete` hoặc `can_run` của một action dòng trả `false`, renderer tự ẩn mục tương ứng trên dòng đó, đồng thời các endpoint `PATCH`, `DELETE` và `POST {path}/_action/{resource}/{action}` luôn xác minh lại đúng hàm quyền đó trên máy chủ (`403`) trước khi kiểm dữ liệu đầu vào (`422`).

## Xoá hàng loạt trong một transaction {#xoa-hang-loat}

`POST {path}/_action/{resource}/bulk_delete` nhận từ `1` đến `100` khoá bản ghi (`ids`, tự gộp trùng):

1. **Chốt phạm vi (`404`):** Tinoleaf nạp cả lô qua `R::query(user)`. Chỉ cần một ID nằm ngoài phạm vi (hoặc sai dạng chuỗi khoá), toàn bộ yêu cầu trả `404` và không xoá dòng nào.
2. **Kiểm `can_delete` từng bản ghi:** những bản ghi không được phép xoá sẽ bị bỏ qua; `ActionResult.notification` báo chính xác số bản ghi đã xoá và số bị bỏ qua (`warning` khi có bản ghi bị bỏ qua, `success` khi xoá đủ).
3. **Transaction toàn lô:** mọi lời gọi `R::delete(record)` chạy chung trong một transaction trên kết nối của model. Nếu một bản ghi lỗi giữa chừng (ví dụ lỗi `409` hoặc ràng buộc khoá ngoại), toàn bộ lô được quay lui an toàn:

{{snippet:category-delete}}

:::preview toast

:::cards
- actions/custom-actions | Thao tác tự định nghĩa | Khai báo `Action`, `HeaderAction`, `BulkCustomAction` với `can_run` bắt buộc.
- actions/modals-and-forms | Hộp thoại xác nhận và biểu mẫu | Hộp xác nhận thường, gõ tên, bắt buộc lý do và biểu mẫu có kiểu `Input`.
- actions/exports-and-imports | Xuất và nhập CSV | Cấu hình `CsvExport` và `CsvImport` với BOM UTF-8, chống chèn công thức và giao dịch kiểm lỗi theo dòng.
- resources/authorization | Phân quyền resource | Cấu hình `can_update`, `can_delete` và phạm vi `query(user)`.
:::
