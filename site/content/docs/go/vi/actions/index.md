---
title: Action
navTitle: Tổng quan
sectionTitle: Action
description: Gắn các thao tác có sẵn (EditAction, DeleteAction, BulkDeleteAction) và thao tác tự định nghĩa (NewAction, NewHeaderAction, NewBulkAction) luôn kiểm quyền trên máy chủ cho Go.
order: 60
---

Tinoleaf hỗ trợ ba thao tác tích hợp sẵn (`.EditAction()`, `.DeleteAction()`, `.BulkDeleteAction()`) cùng hệ thống thao tác tự định nghĩa (`NewAction`, `NewHeaderAction`, `NewBulkAction` và các biến thể `WithInput`) cho nút trên từng dòng, đầu trang danh sách/sửa và thanh chọn nhiều dòng. Mọi thao tác đều bắt buộc khai báo quyền `CanRun` trả về `auth.Ability` và được kiểm lại trên máy chủ trước khi thực thi.

| Cách đăng ký | Vị trí hiển thị | Hàm quyền được hỏi |
| --- | --- | --- |
| `Table.EditAction()` | Trên từng dòng | `Resource.CanUpdate(record)` |
| `Table.DeleteAction()` | Trên từng dòng (có hộp thoại xác nhận) | `Resource.CanDelete(record)` |
| `Table.BulkDeleteAction()` | Thanh chọn nhiều dòng (có hộp thoại xác nhận) | `Resource.CanDelete(record)` từng bản ghi |
| `Table.Action(...)` / `Resource.HeaderActions` | Thực đơn dòng và/hoặc đầu trang sửa | `CanRun(record)` bắt buộc |
| `Table.HeaderAction(...)` | Đầu trang danh sách | `CanRun(ability)` bắt buộc |
| `Table.BulkAction(...)` | Thanh chọn nhiều dòng | `CanRun(record)` từng bản ghi |
| `Table.ExportCSV(...)` | Đầu trang danh sách và thanh chọn nhiều dòng | `Resource.CanViewAny` + `CanExport(ability)` bắt buộc |
| `Table.ImportCSV(...)` | Đầu trang danh sách (hộp thoại nhập CSV) | `Resource.CanCreate` + `CanImport(ability)` bắt buộc |

:::preview modal

## Thư viện component Action {#thu-vien-component}

:::gallery actions

## Ẩn hiện theo dòng và kiểm tra lại trên máy chủ {#quyen-tung-dong}

Mỗi dòng trả về từ `GET {path}/_rows/{resource}` đều kèm `_can: { view, update, delete, actions }`. Khi `CanUpdate`, `CanDelete` hoặc `CanRun` của action dòng từ chối một bản ghi, renderer ẩn mục tương ứng trên dòng đó, đồng thời `PATCH`, `DELETE` và `POST {path}/_action/{resource}/{action}` luôn chạy lại đúng hàm quyền trên máy chủ (`403`) trước khi kiểm dữ liệu (`422`).

## Xoá hàng loạt trong một transaction {#xoa-hang-loat}

`POST {path}/_action/{resource}/bulk_delete` nhận từ `1` đến `100` khoá bản ghi (`ids`, tự gộp trùng):

1. **Chốt phạm vi (`404`):** Tinoleaf nạp cả lô qua `Resource.Query(ctx, user)`. Chỉ cần một ID nằm ngoài phạm vi (hoặc sai dạng chuỗi khoá), toàn bộ yêu cầu trả `404` và không xoá dòng nào.
2. **Kiểm `CanDelete` từng bản ghi:** bản ghi không có quyền xoá sẽ bị bỏ qua; `ActionResult.notification` báo rõ số lượng đã xoá và số lượng bị bỏ qua (`warning` khi có bản ghi bị bỏ qua, `success` khi xoá hết).
3. **Transaction toàn lô:** mọi lệnh xoá (`Resource.Delete` hoặc `model.Delete`) chạy trong một transaction duy nhất. Nếu lỗi giữa chừng (như `409` hoặc khoá ngoại), toàn bộ lô tự quay lui an toàn:

{{go-snippet:category-delete}}

:::preview toast

:::cards
- actions/custom-actions | Thao tác tự định nghĩa | Khai báo `NewAction`, `NewHeaderAction`, `NewBulkAction` với `CanRun` bắt buộc.
- actions/modals-and-forms | Hộp thoại xác nhận và biểu mẫu | Hộp xác nhận thường, gõ tên, bắt buộc lý do và biểu mẫu `WithInput`.
- actions/exports-and-imports | Xuất và nhập CSV | Cấu hình `NewCSVExport` và `NewCSVImport` với BOM UTF-8, chống chèn công thức và giao dịch kiểm lỗi theo dòng.
- resources/authorization | Phân quyền resource | Cấu hình `CanUpdate`, `CanDelete` và phạm vi `Query`.
:::
