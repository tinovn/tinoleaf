---
title: Action
navTitle: Tổng quan
sectionTitle: Action
description: Gắn các thao tác EditAction, DeleteAction và BulkDeleteAction chạy trong transaction, luôn kiểm quyền trên máy chủ cho bảng Go.
order: 60
---

Bản `go/v0.1.0` tích hợp sẵn ba thao tác trên bảng—`.EditAction()`, `.DeleteAction()` và `.BulkDeleteAction()`—mỗi thao tác đều kiểm tra theo từng bản ghi qua hàm `auth.Ability` của resource và được máy chủ xác minh lại trước khi thực thi.

| Phương thức trên `*Table` | Vị trí hiển thị | Hàm quyền được hỏi |
| --- | --- | --- |
| `.EditAction()` | Trên từng dòng | `Resource.CanUpdate(record)` |
| `.DeleteAction()` | Trên từng dòng (có hộp thoại xác nhận) | `Resource.CanDelete(record)` |
| `.BulkDeleteAction()` | Thanh chọn nhiều dòng (có hộp thoại xác nhận) | `Resource.CanDelete(record)` từng bản ghi |

:::preview modal

## Thư viện component Action {#thu-vien-component}

:::gallery actions

## Ẩn hiện theo dòng và kiểm tra lại trên máy chủ {#quyen-tung-dong}

Mỗi dòng trả về từ `GET {path}/_rows/{resource}` đều kèm `_can: { view, update, delete }`. Khi `CanUpdate` hoặc `CanDelete` từ chối một bản ghi, renderer ẩn nút tương ứng trên dòng đó, đồng thời `PATCH` / `DELETE` luôn chạy lại đúng hàm quyền đó trên máy chủ (`403`).

## Xoá hàng loạt trong một transaction {#xoa-hang-loat}

`POST {path}/_action/{resource}/bulk_delete` nhận từ `1` đến `100` khoá bản ghi (`ids`, tự gộp trùng):

1. **Chốt phạm vi (`404`):** Tinoleaf nạp cả lô qua `Resource.Query(ctx, user)`. Chỉ cần một ID nằm ngoài phạm vi (hoặc sai dạng chuỗi khoá), toàn bộ yêu cầu trả `404` và không xoá dòng nào.
2. **Kiểm `CanDelete` từng bản ghi:** bản ghi không có quyền xoá sẽ bị bỏ qua; `ActionResult.notification` báo rõ số lượng đã xoá và số lượng bị bỏ qua (`warning` khi có bản ghi bị bỏ qua, `success` khi xoá hết).
3. **Transaction toàn lô:** mọi lệnh xoá (`Resource.Delete` hoặc `model.Delete`) chạy trong một transaction duy nhất. Nếu lỗi giữa chừng (như `409` hoặc khoá ngoại), toàn bộ lô tự quay lui an toàn:

{{go-snippet:category-delete}}

:::preview toast

> [!NOTE]
> Action tuỳ biến do lập trình viên tự định nghĩa (có hoặc không kèm hộp thoại form) nằm trong lộ trình sau bản `go/v0.1.0`.

:::cards
- resources/authorization | Phân quyền resource | Cấu hình `CanUpdate` và `CanDelete` cho từng bản ghi.
- project/roadmap | Lộ trình | Xem kế hoạch bổ sung action tuỳ chỉnh và xuất CSV.
:::
