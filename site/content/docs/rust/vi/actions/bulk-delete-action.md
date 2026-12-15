---
title: BulkDeleteAction
navTitle: BulkDeleteAction
groupTitle: Thao tác hàng loạt
description: Xoá hàng loạt từ 1 đến 100 bản ghi trong một giao dịch trên bảng Rust, kiểm phạm vi query(user), lọc can_delete từng dòng và báo chính xác số dòng bỏ qua.
order: 60.3
---

`BulkDeleteAction` bật hộp kiểm chọn dòng trên bảng danh sách và thanh thao tác **Xoá đã chọn** kèm hộp thoại xác nhận. Khi gửi `POST {path}/_action/{resource}/bulk_delete`, máy chủ gộp trùng `ids` (giới hạn `1..=100`), xác minh mọi bản ghi đều thuộc `Resource::query(user)`, chạy `Resource::delete` trong một giao dịch duy nhất cho các bản ghi thoả `can_delete` và báo rõ số dòng bị bỏ qua.

:::showcase action-bulk-delete

## Cách dùng {#cach-dung}

```rust check="Table,TextColumn,EditAction,DeleteAction,BulkDeleteAction,make,label,action,bulk_action"
Table::new()
    .column(TextColumn::make(Product::name).label("Sản phẩm"))
    .action(EditAction)
    .action(DeleteAction)
    .bulk_action(BulkDeleteAction)
```

## Các tuỳ chọn {#tuy-chon}

### `Table::bulk_action(BulkDeleteAction)` {#bulk-action}

Bật chế độ chọn nhiều dòng trên `DataTable` và đăng ký `BulkAction::BulkDelete` trong lược đồ bảng.

```rust check="Table,BulkDeleteAction,bulk_action"
Table::new().bulk_action(BulkDeleteAction)
```

### Giới hạn lô `1..=100` và chốt phạm vi `404` {#scope-and-limits}

Mảng `ids` bắt buộc có từ `1` đến `100` khoá sau khi gộp trùng (rỗng hoặc quá `100` trả `422`). Toàn bộ khoá được nạp qua `Resource::query(user)`: chỉ cần một khoá sai định dạng hoặc nằm ngoài phạm vi dòng của người dùng, cả lô trả `404` mà không xoá dòng nào.

```rust check="Resource,query"
fn query(user: &Self::User) -> laravel::db::Builder<Product> {
    let _ = user;
    Product::query()
}
```

### Kiểm `can_delete` từng dòng và giao dịch toàn lô {#per-row-transaction}

Các bản ghi vượt qua `query(user)` nhưng bị `can_delete(user, &record)` từ chối sẽ được giữ nguyên và đếm vào phần bỏ qua (`NotificationStatus::Warning` báo số dòng đã xoá / số dòng không có quyền). Toàn bộ lệnh `Resource::delete` chạy chung trong một giao dịch: nếu một dòng lỗi giữa chừng (ví dụ trả `409`), các dòng xoá trước đó trong lô đều được hoàn tác.

```rust check="can_delete,delete"
fn can_delete(user: &Self::User, record: &Self::Model) -> bool {
    ProductPolicy::delete(user, record)
}
```

## Kiểm thử {#kiem-thu}

```rust check="post,acting_as,json,assert_ok,assert_status"
let ok = app
    .post("/admin/_action/products/bulk_delete")
    .acting_as(&admin)
    .json(serde_json::json!({ "ids": ["1", "2"] }))
    .await;
ok.assert_ok();

app.post("/admin/_action/products/bulk_delete")
    .acting_as(&admin)
    .json(serde_json::json!({ "ids": [] }))
    .await
    .assert_status(422);
```

:::cards
- actions/delete-action | DeleteAction | Thao tác xoá từng dòng đơn lẻ và xử lý lỗi ràng buộc `409`.
- reference/http-contract | Hợp đồng HTTP & Schema v1 | Quy cách đầy đủ của `POST {path}/_action/{resource}/bulk_delete`.
:::
