---
title: Giới hạn phạm vi dòng
navTitle: Giới hạn phạm vi dòng
description: Giới hạn tập bản ghi mỗi người dùng được xem, chọn qua quan hệ hoặc ghi bằng Resource::query($user) và kiểm tra hậu ghi trong transaction PHP.
order: 35
---

`public static function query(Authenticatable $user): Builder` là phương thức `abstract` bắt buộc cài đặt trên mọi lớp con `Tinoleaf\Resource`. Mọi thao tác đọc và ghi của Tinoleaf đều đi qua Eloquent `Builder` này.

## Truy vấn toàn bảng hoặc lọc theo người dùng {#khai-bao-query}

Khi mọi người dùng vượt qua Policy đều được thao tác trên toàn bộ bản ghi, trả về `Product::query()` như trong `php/examples/shop`:

{{php-snippet:product-access}}

Khi mỗi nhân viên hoặc chi nhánh chỉ được thấy dữ liệu thuộc phạm vi của mình, nối điều kiện `where(...)` theo `$user`:

```php file="app/Tinoleaf/Admin/Resources/OrderResource.php" check="Resource,Authenticatable,Builder"
public static function query(Authenticatable $user): Builder
{
    /** @var \App\Models\User $user */
    if ($user->is_admin) {
        return Order::query();
    }

    return Order::query()->where('store_id', $user->store_id);
}
```

## Mọi nơi `Resource::query($user)` được áp dụng {#pham-vi-ap-dung}

1. **Trang danh sách và tìm kiếm (`GET _rows/{slug}`):** phân trang, tìm tiếng Việt không dấu, bộ lọc và sắp xếp đều nối điều kiện vào `query($user)`.
2. **Đọc chi tiết, trang sửa, cập nhật và xoá đơn lẻ:** tìm bản ghi theo `{key}` luôn lọc trên `query($user)`. Khoá ngoài phạm vi trả `404` giống hệt bản ghi không tồn tại.
3. **Xoá hàng loạt và action tuỳ chỉnh:** nạp mọi ID được chọn qua `query($user)`. Chỉ cần một ID nằm ngoài phạm vi, cả lô trả `404` và không sửa đổi dòng nào.
4. **`TableWidget`, tìm kiếm toàn panel (`⌘K`) và xuất CSV:** đều đọc qua `Resource::query($user)`. (Trong closure của `StatsWidget` và `ChartWidget`, hãy dùng `OrderResource::query($ctx->user)` tương tự.)
5. **Tiêu đề quan hệ và `_options`:** tiêu đề cột `belongs_to`, bộ lọc quan hệ và ô `Select` / `MultiSelect` trên form đều đọc qua `query($user)` và `Policy::viewAny($user)` của **resource đích**.

## Chốt chặn quan hệ khi ghi và quay lui ngoài phạm vi {#chot-chan-khi-ghi}

- **Kiểm tra giá trị quan hệ (`422`):** ở lệnh `POST` và `PATCH`, khoá ngoại gửi cho trường có `->relationship(...)` phải trỏ tới bản ghi mà người gọi liệt kê được ở resource đích (`viewAny` + `query($user)` của đích). Gửi ID ngoài phạm vi trả lỗi trường `422` kể cả khi `Rule::exists` trên bảng gốc khớp.
- **Quay lui transaction sau khi ghi (`403`):** `createRecord()` và `updateRecord()` chạy trong một database transaction. Ngay sau khi lưu, Tinoleaf kiểm tra lại khoá bản ghi có nằm trong `Resource::query($user)` hay không; nếu lệnh ghi đẩy bản ghi ra ngoài phạm vi của người gọi, transaction quay lui và trả `403`.

:::cards
- resources/authorization | Phân quyền resource | Kết hợp `Resource::query($user)` với Laravel Policy.
- widgets/stats-widget | Widget số liệu | Giới hạn số liệu thống kê bằng `Resource::query($ctx->user)`.
:::
