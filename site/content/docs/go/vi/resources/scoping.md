---
title: Giới hạn phạm vi dòng
navTitle: Giới hạn phạm vi dòng
description: Giới hạn tập bản ghi mỗi người dùng được xem, chọn qua quan hệ hoặc ghi bằng Resource.Query(ctx, user) và kiểm tra hậu ghi trong transaction Go.
order: 35
---

`Query: func(ctx context.Context, user *U) *model.Builder[M]` là trường bắt buộc trên mọi `tinoleaf.Resource[M, U]` (`nil` sẽ dừng `laravel.New` lúc khởi động). Mọi thao tác đọc và ghi của Tinoleaf đều đi qua bộ truy vấn này.

## Truy vấn toàn bảng hoặc lọc theo người dùng {#khai-bao-query}

Khi mọi người dùng vượt qua policy của resource đều được làm việc trên toàn bộ bản ghi (như trong `go/examples/shop`), trả về `model.Query[M]()`:

{{go-snippet:product-access}}

Khi cần giới hạn mỗi nhân viên hoặc đơn vị chỉ thấy bản ghi của mình, gắn điều kiện lọc theo `user`:

```go check="Resource,Query"
Query: func(_ context.Context, user *models.User) *model.Builder[models.Order] {
	if user.IsAdmin {
		return model.Query[models.Order]()
	}
	return model.Query[models.Order]().WhereEq("staff_id", user.ID)
},
```

## Mọi nơi `Query(ctx, user)` được áp dụng {#pham-vi-ap-dung}

1. **Trang danh sách và tìm kiếm (`GET _rows/{slug}`):** phân trang, tìm không dấu, bộ lọc và sắp xếp đều nối thêm điều kiện vào `Query(ctx, user)`.
2. **Đọc chi tiết, trang sửa, cập nhật và xoá đơn lẻ:** tra bản ghi theo `{key}` luôn lọc trên `Query(ctx, user)`. Khoá nằm ngoài phạm vi trả `404` giống hệt bản ghi không tồn tại.
3. **Xoá hàng loạt (`POST _action/{slug}/bulk_delete`):** nạp các ID được chọn qua `Query(ctx, user)`. Chỉ cần một ID nằm ngoài phạm vi (hoặc sai dạng chuỗi khoá), cả lô trả `404` và không xoá dòng nào.
4. **`TableWidget` trên bảng điều khiển:** `NewTableWidget` đọc qua `resource.Query(ctx, ctx.User)`. (Trong closure của `StatsWidget`, hãy gọi `resource.Query(ctx, ctx.User)` tương tự.)
5. **Tiêu đề quan hệ và `_options`:** tiêu đề cột `belongs_to`, lựa chọn bộ lọc quan hệ và ô `NewSelect` trên form đều đọc qua `Query(ctx, user)` và `CanViewAny` của **resource đích**.

## Chốt chặn quan hệ khi ghi và quay lui ngoài phạm vi {#chot-chan-khi-ghi}

- **Kiểm tra giá trị quan hệ (`422`):** ở lệnh `POST` và `PATCH`, khoá ngoại gửi lên cho trường `.Relationship(..)` phải thuộc bản ghi mà người dùng liệt kê được ở resource đích (`CanViewAny` + `Query(ctx, user)` của đích). Gửi ID ngoài phạm vi sẽ trả lỗi trường `422` kể cả khi `model.Exists` trên bảng gốc khớp.
- **Quay lui transaction sau khi ghi (`403`):** `CreateWith` và `UpdateWith` chạy bên trong một transaction. Ngay sau khi lưu, Tinoleaf kiểm tra lại khoá bản ghi còn nằm trong `Query(ctx, user)` hay không; nếu thao tác ghi đẩy bản ghi ra ngoài phạm vi của người gọi, transaction tự quay lui và trả `403`.

:::cards
- resources/authorization | Phân quyền resource | Kết hợp phạm vi dòng `Query(ctx, user)` với năm policy `auth.Ability`.
- widgets/stats-widget | Widget số liệu | Giới hạn số liệu thống kê theo `resource.Query(ctx, ctx.User)`.
:::
