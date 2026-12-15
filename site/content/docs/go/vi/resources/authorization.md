---
title: Phân quyền resource
navTitle: Phân quyền resource
description: Áp năm hàm auth.Ability bắt buộc trên mọi Resource Go, kiểm quyền trước khi kiểm tra dữ liệu đầu vào và điều khiển cờ _can từng dòng.
order: 34
---

Mọi `tinoleaf.Resource[M, U]` bắt buộc gán đủ năm trường policy `auth.Ability[U]` khác `nil`. Nếu bỏ trống bất kỳ trường nào, `laravel.New` sẽ dừng ngay lúc khởi động kèm hướng dẫn sửa, còn lệnh `make:tinoleaf-resource` luôn sinh policy trả `auth.Allow(false)`.

## Năm quyền của một resource {#nam-quyen}

{{go-snippet:product-access}}

| Trường | Kiểu | Phạm vi bảo vệ |
| --- | --- | --- |
| `CanViewAny` | `auth.Ability[U]` | Hiện mục menu thanh bên, `_schema` trang danh sách, `GET _rows/{slug}`, `TableWidget`, tiêu đề cột quan hệ và `_options` |
| `CanView` | `func(*M) auth.Ability[U]` | Mở chi tiết một bản ghi: `_schema?page={slug}/{key}/edit` và `GET _records/{slug}/{key}` (kiểm `CanViewAny` trước) |
| `CanCreate` | `auth.Ability[U]` | Nút Tạo mới, `_schema?page={slug}/create`, `_options` trên form tạo và `POST _records/{slug}` |
| `CanUpdate` | `func(*M) auth.Ability[U]` | Nút `EditAction` trên dòng, `_options` có `?record={key}` và `PATCH _records/{slug}/{key}` |
| `CanDelete` | `func(*M) auth.Ability[U]` | Nút `DeleteAction` trên dòng, `DELETE _records/{slug}/{key}` và quyền xoá từng bản ghi trong `POST _action/{slug}/bulk_delete` |

> [!WARNING]
> `CanView` chỉ chặn mở một bản ghi theo khoá, **không** ẩn dòng đó khỏi `GET _rows/{slug}`, widget bảng hay danh sách lựa chọn quan hệ. Muốn ẩn hẳn bản ghi khỏi danh sách, hãy lọc trong `Resource.Query(ctx, user)`.

## Hai quyền bổ sung khi bật xoá mềm {#quyen-xoa-mem}

Khi resource khai báo `SoftDelete` để bật vòng đời xoá mềm, tổng số quyền bảo vệ tăng lên **bảy quyền**. Hai trường tuỳ chọn mới để `nil` mặc định **từ chối** để không làm thay đổi các resource hiện có:

| Trường | Kiểu | Phạm vi bảo vệ |
| --- | --- | --- |
| `CanRestore` | `func(*M) auth.Ability[U]` | Nút `RestoreAction` trên dòng trong thùng rác, nút **Khôi phục** trên banner trang Xem/Sửa và endpoint `POST _action/{slug}/restore` / `bulk_restore` (`nil` = từ chối) |
| `CanForceDelete` | `func(*M) auth.Ability[U]` | Nút `ForceDeleteAction` trên dòng trong thùng rác và endpoint `POST _action/{slug}/force_delete` / `bulk_force_delete` (`nil` = từ chối) |

## Kiểm quyền luôn chạy trước kiểm tra dữ liệu {#truoc-kiem-du-lieu}

Trên mọi endpoint ghi (`POST`, `PATCH`, `DELETE` và `bulk_delete`), Tinoleaf kiểm tra quyền vào panel, nạp bản ghi qua `Query(ctx, user)` (trả `404` nếu ngoài phạm vi), rồi chạy hàm `auth.Ability[U]` **trước khi** chạy `Rules` của struct input.

Người không có quyền luôn nhận `403`—không bao giờ thấy `422`—nên không thể dùng các luật `model.Unique` hay `model.Exists` để dò dữ liệu trong CSDL.

## Cờ `page.can` và `_can` trên từng dòng {#co-can}

- Trong phản hồi `_schema` trang danh sách, `page.can.create` phản ánh `CanCreate` (và `Create != nil`), còn `page.can.update` và `page.can.delete` báo bảng có bật `EditAction`, `DeleteAction` hoặc `BulkDeleteAction` hay không.
- Trong phản hồi `_rows`, mỗi dòng mang `_can: { view, update, delete }` (và thêm `restore`, `force_delete`, `trashed` khi `true` trên resource bật `SoftDelete`) tính riêng trên con trỏ bản ghi đó để ẩn nút không được phép, đồng thời máy chủ kiểm tra lại đúng policy khi thực thi lệnh ghi.

:::cards
- resources/soft-deletes | Xoá mềm và thùng rác | Khai báo `SoftDelete`, `CanRestore` và `CanForceDelete`.
- resources/scoping | Giới hạn phạm vi dòng | Lọc tập bản ghi người dùng được đọc và ghi bằng `Query(ctx, user)`.
- access | Người dùng và quyền | Kết hợp `Panel.Access`, `LoginGuard` và các policy `auth.Ability`.
:::
