---
title: Action
navTitle: Tổng quan
sectionTitle: Action
description: Gắn các thao tác EditAction, DeleteAction và BulkDeleteAction chạy trong transaction, luôn kiểm quyền trên máy chủ cho bảng Rust.
order: 60
---

Bản `0.1.0` tích hợp sẵn ba thao tác trên bảng—`EditAction`, `DeleteAction` và `BulkDeleteAction`—mỗi thao tác đều kiểm tra theo từng bản ghi qua hàm policy của resource và được máy chủ xác minh lại trước khi thực thi.

| Thao tác | Cách gắn trên `Table` | Vị trí hiển thị | Hàm quyền được hỏi |
| --- | --- | --- | --- |
| `EditAction` | `.action(EditAction)` | Trên từng dòng | `Resource::can_update(user, record)` |
| `DeleteAction` | `.action(DeleteAction)` | Trên từng dòng (có hộp thoại xác nhận) | `Resource::can_delete(user, record)` |
| `BulkDeleteAction` | `.bulk_action(BulkDeleteAction)` | Thanh chọn nhiều dòng (có hộp thoại xác nhận) | `Resource::can_delete(user, record)` từng bản ghi |

:::preview modal

## Thư viện component Action {#thu-vien-component}

:::gallery actions

## Ẩn hiện theo dòng và kiểm tra lại trên máy chủ {#quyen-tung-dong}

Mỗi dòng trả về từ `GET {path}/_rows/{resource}` đều kèm `_can: { view, update, delete }`. Khi `can_update` hoặc `can_delete` trả `false` cho một bản ghi, renderer ẩn nút tương ứng trên dòng đó, đồng thời các endpoint `PATCH` / `DELETE` vẫn kiểm lại đúng hàm quyền đó trên máy chủ (`403`).

## Xoá hàng loạt trong một transaction {#xoa-hang-loat}

`POST {path}/_action/{resource}/bulk_delete` nhận từ `1` đến `100` khoá bản ghi (`ids`, tự gộp trùng):

1. **Chốt phạm vi (`404`):** Tinoleaf nạp cả lô qua `R::query(user)`. Chỉ cần một ID nằm ngoài phạm vi (hoặc sai dạng chuỗi khoá), toàn bộ yêu cầu trả `404` và không xoá dòng nào.
2. **Kiểm `can_delete` từng bản ghi:** những bản ghi không được phép xoá sẽ bị bỏ qua; `ActionResult.notification` báo chính xác số bản ghi đã xoá và số bị bỏ qua (`warning` khi có bản ghi bị bỏ qua, `success` khi xoá đủ).
3. **Transaction toàn lô:** mọi lời gọi `R::delete(record)` chạy chung trong một transaction trên kết nối của model. Nếu một bản ghi lỗi giữa chừng (ví dụ lỗi `409` hoặc ràng buộc khoá ngoại), toàn bộ lô được quay lui an toàn:

{{snippet:category-delete}}

:::preview toast

> [!NOTE]
> Action tuỳ biến do lập trình viên tự định nghĩa (có hoặc không kèm hộp thoại form) nằm trong lộ trình sau bản `0.1.0`.

:::cards
- resources/authorization | Phân quyền resource | Cấu hình `can_update` và `can_delete` cho từng bản ghi.
- project/roadmap | Lộ trình | Xem kế hoạch bổ sung action tuỳ chỉnh và xuất CSV.
:::
