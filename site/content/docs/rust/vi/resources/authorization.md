---
title: Phân quyền resource
navTitle: Phân quyền resource
description: Áp năm hàm kiểm quyền bắt buộc trên mọi Resource Rust, kiểm quyền trước khi kiểm tra dữ liệu đầu vào và điều khiển cờ _can từng dòng.
order: 34
---

Mọi `Resource` trong Tinoleaf bắt buộc cài đặt đủ năm hàm phân quyền. Trait `Resource` không đặt giá trị mặc định cho bất kỳ hàm nào nên viết thiếu sẽ dừng biên dịch ngay, còn `make:tinoleaf-resource` luôn sinh policy trả `false` cho cả năm quyền.

## Năm quyền của một resource {#nam-quyen}

{{snippet:product-access}}

| Phương thức | Chữ ký | Phạm vi bảo vệ |
| --- | --- | --- |
| `can_view_any` | `fn(&User) -> bool` | Hiện mục menu thanh bên, `_schema` trang danh sách, `GET _rows/{slug}`, `TableWidget`, tiêu đề cột quan hệ và `_options` |
| `can_view` | `fn(&User, &Model) -> bool` | Mở một bản ghi cụ thể: `_schema?page={slug}/{key}/edit` và `GET _records/{slug}/{key}` (kiểm `can_view_any` trước) |
| `can_create` | `fn(&User) -> bool` | Nút Tạo mới, `_schema?page={slug}/create`, `_options` trên form tạo và `POST _records/{slug}` |
| `can_update` | `fn(&User, &Model) -> bool` | Nút `EditAction` trên dòng, `_options` có `?record={key}` và `PATCH _records/{slug}/{key}` |
| `can_delete` | `fn(&User, &Model) -> bool` | Nút `DeleteAction` trên dòng, `DELETE _records/{slug}/{key}` và quyền xoá từng bản ghi trong `POST _action/{slug}/bulk_delete` |

> [!WARNING]
> `can_view` chỉ chặn mở chi tiết một bản ghi theo khoá, **không** ẩn dòng đó khỏi `GET _rows/{slug}`, widget bảng hay danh sách lựa chọn quan hệ. Muốn ẩn hẳn bản ghi khỏi danh sách của người dùng, hãy lọc trong `Resource::query(user)`.

## Hai quyền bổ sung khi bật xoá mềm {#quyen-xoa-mem}

Khi resource khai báo `soft_delete_column()` để bật vòng đời xoá mềm, tổng số quyền bảo vệ tăng lên **bảy quyền**. Hai phương thức mới có mặc định an toàn trả `false` để mọi resource hiện có không phải sửa mã:

| Phương thức | Chữ ký | Phạm vi bảo vệ |
| --- | --- | --- |
| `can_restore` | `fn(&User, &Model) -> bool` | Nút `RestoreAction` trên dòng trong thùng rác, nút **Khôi phục** trên banner trang Xem/Sửa và endpoint `POST _action/{slug}/restore` / `bulk_restore` (mặc định `false`) |
| `can_force_delete` | `fn(&User, &Model) -> bool` | Nút `ForceDeleteAction` trên dòng trong thùng rác và endpoint `POST _action/{slug}/force_delete` / `bulk_force_delete` (mặc định `false`) |

## Kiểm quyền luôn chạy trước kiểm tra dữ liệu {#truoc-kiem-du-lieu}

Trên mọi endpoint ghi (`POST`, `PATCH`, `DELETE` và `bulk_delete`), Tinoleaf kiểm tra quyền vào panel, nạp bản ghi qua `query(user)` (trả `404` nếu ngoài phạm vi), rồi chạy hàm policy **trước khi** gọi `request.validate::<Input>()`.

Người không có quyền luôn nhận `403`—không bao giờ thấy `422`—nhờ vậy không thể lợi dụng các quy tắc `unique(Product::sku)` hay `exists(Category::id)` để dò dữ liệu trong CSDL.

## Cờ `page.can` và `_can` trên từng dòng {#co-can}

- Trong phản hồi `_schema` của trang danh sách, `page.can.create` là kết quả của `can_create(user)`, còn `page.can.update` và `page.can.delete` báo cho giao diện biết bảng có khai báo `EditAction` / `DeleteAction` (hoặc `BulkDeleteAction`) hay không.
- Trong phản hồi `_rows`, mỗi dòng mang đối tượng `_can: { view, update, delete }` (và thêm `restore`, `force_delete`, `trashed` khi có giá trị `true` trên resource bật xoá mềm) tính riêng trên chính bản ghi đó để ẩn nút không được phép, và máy chủ vẫn kiểm tra lại đúng policy đó khi có lệnh ghi gửi lên.

:::cards
- resources/soft-deletes | Xoá mềm và thùng rác | Khai báo `soft_delete_column`, `can_restore` và `can_force_delete`.
- resources/scoping | Giới hạn phạm vi dòng | Lọc tập bản ghi người dùng được đọc và ghi bằng `query(user)`.
- access | Người dùng và quyền | Kết hợp `Panel::access`, `login_guard` và policy của từng resource.
:::
