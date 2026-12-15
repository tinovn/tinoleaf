---
title: Giới hạn phạm vi dòng
navTitle: Giới hạn phạm vi dòng
description: Giới hạn tập bản ghi mỗi người dùng được xem, chọn qua quan hệ hoặc ghi bằng Resource::query(user) và kiểm tra hậu ghi trong transaction.
order: 35
---

`Resource::query(user: &Self::User) -> Builder<Self::Model>` định nghĩa tập bản ghi mà người dùng đang đăng nhập được phép chạm tới. Toàn bộ crate `tinoleaf` không có bất kỳ đường nạp bản ghi nào đi vòng qua hàm này.

## Truy vấn toàn bảng hoặc lọc theo người dùng {#khai-bao-query}

Khi mọi người dùng vượt qua policy của resource đều được làm việc trên toàn bộ bản ghi (như trong `examples/shop`), trả về `Model::query()`:

{{snippet:product-access}}

Khi cần giới hạn mỗi nhân viên hay chi nhánh chỉ thấy dữ liệu của mình, gắn điều kiện lọc theo `user`:

```rust check="Resource,query"
fn query(user: &User) -> laravel::db::Builder<Order> {
    if user.is_admin {
        Order::query()
    } else {
        Order::query().filter(Order::staff_id.eq(user.id))
    }
}
```

## Mọi nơi `query(user)` được áp dụng {#pham-vi-ap-dung}

Tất cả thao tác đọc và ghi đều bắt đầu từ `R::query(user)`:

1. **Trang danh sách và tìm kiếm (`GET _rows/{slug}`):** phân trang, tìm không dấu, bộ lọc và sắp xếp đều nối thêm điều kiện vào `R::query(user)`.
2. **Đọc chi tiết, trang sửa, cập nhật và xoá đơn lẻ:** tra bản ghi theo `{key}` luôn lọc trên `R::query(user)`. Khoá nằm ngoài phạm vi trả `404` y hệt bản ghi không tồn tại, chống dò khoá chéo phạm vi.
3. **Xoá hàng loạt (`POST _action/{slug}/bulk_delete`):** đối chiếu danh sách ID gửi lên với `R::query(user)`. Chỉ cần một ID nằm ngoài phạm vi (hoặc sai định dạng), toàn bộ lô trả `404` và không xoá bản ghi nào.
4. **`TableWidget` trên bảng điều khiển:** `TableWidget::<R>::latest` luôn đọc qua `R::query(user)`. (Với closure tự viết trong `StatsWidget`, hãy gọi `R::query(&ctx.user)`.)
5. **Tiêu đề quan hệ và `_options`:** tiêu đề cột `belongs_to`, lựa chọn bộ lọc quan hệ và ô `Select` trên form đều truy vấn qua `query(user)` và `can_view_any(user)` của **resource đích**.

## Chốt chặn quan hệ khi ghi và quay lui ngoài phạm vi {#chot-chan-khi-ghi}

Tinoleaf ngăn thao tác ghi vượt ra ngoài `query(user)` bằng hai lớp bảo vệ:

- **Kiểm tra giá trị quan hệ (`422`):** khi tạo hoặc sửa, mọi giá trị khoá ngoại gửi lên cho trường `.relationship(..)` phải là bản ghi mà người dùng được phép liệt kê ở resource đích (`can_view_any` + `query(user)` của đích). Gửi một ID có thật trong bảng nhưng nằm ngoài phạm vi của người dùng sẽ bị trả lỗi trường `422`, kể cả khi luật `exists(..)` trên bảng thô cho qua.
- **Quay lui transaction sau khi ghi (`403`):** `create` và `update` chạy bên trong một transaction trên kết nối của model. Ngay sau khi lưu, Tinoleaf kiểm tra lại bản ghi vừa ghi còn nằm trong `R::query(user)` hay không; nếu lần sửa đẩy bản ghi sang chủ sở hữu khác ngoài phạm vi, transaction tự động quay lui và trả `403`.

:::cards
- resources/authorization | Phân quyền resource | Kết hợp phạm vi dòng `query(user)` với năm hàm `can_*`.
- widgets/stats-widget | Widget số liệu | Giới hạn số liệu thống kê theo `R::query(&ctx.user)`.
:::
