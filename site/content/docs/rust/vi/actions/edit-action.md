---
title: EditAction
navTitle: EditAction
groupTitle: Thao tác dòng
description: Thao tác mở biểu mẫu sửa bản ghi trên từng dòng bảng Rust, ẩn hiện tự động theo Resource::can_update và kiểm quyền lại trên máy chủ.
order: 60.1
---

`EditAction` gắn mục **Sửa** vào thực đơn thao tác trên từng dòng bảng danh sách. Bộ hiển thị chỉ vẽ thao tác này trên những dòng có `_can.update == true` từ `GET {path}/_rows/{resource}`, và máy chủ vẫn kiểm tra lại `Resource::can_view` khi nạp trang sửa cùng `Resource::can_update` trước khi đọc dữ liệu `PATCH`.

:::showcase action-edit

## Cách dùng {#cach-dung}

```rust check="Table,TextColumn,MoneyColumn,EditAction,make,label,sortable,action"
Table::new()
    .column(TextColumn::make(Product::name).label("Sản phẩm").sortable())
    .column(MoneyColumn::make(Product::price).label("Giá").sortable())
    .action(EditAction)
```

## Các tuỳ chọn {#tuy-chon}

### `Table::action(EditAction)` {#table-action}

Đăng ký thao tác sửa dòng vào `Table<M>`. `EditAction` là kiểu đơn vị (`pub struct EditAction;`) chuyển đổi trực tiếp sang `RowAction::Edit` trong lược đồ v1.

```rust check="Table,EditAction,action"
Table::new().action(EditAction)
```

### `Resource::can_update` và `Resource::can_view` {#can-update}

`can_update(user, &record)` quyết định cờ `_can.update` trên từng dòng bảng và chặn `PATCH {path}/_records/{resource}/{key}` với mã `403` ngay trước bước kiểm tra dữ liệu đầu vào. Khi mở trang `{path}/{slug}/{key}/edit`, máy chủ kiểm `can_view(user, &record)` trên bản ghi nằm trong `query(user)`.

```rust check="can_update,update"
fn can_update(user: &Self::User, record: &Self::Model) -> bool {
    ProductPolicy::update(user, record)
}
```

### `Resource::update` và `UpdateInput` {#update-handler}

Xử lý ghi một phần (`PATCH`) bên trong một giao dịch cơ sở dữ liệu. Nếu bản ghi sau khi sửa rơi ra ngoài phạm vi `Resource::query(user)`, Tinoleaf tự động quay lui giao dịch và trả `403`.

```rust check="Model,save"
async fn update(mut record: Product, input: UpdateProduct) -> laravel::Result<Product> {
    if let Some(price) = input.price {
        record.price = price;
    }
    record.save().await
}
```

## Kiểm thử {#kiem-thu}

```rust check="get,patch,acting_as,json,assert_ok,assert_status"
let rows = app.get("/admin/_rows/products").acting_as(&admin).await;
rows.assert_ok();

app.patch("/admin/_records/products/1")
    .acting_as(&viewer)
    .json(serde_json::json!({ "price": 120_000 }))
    .await
    .assert_status(403);
```

:::cards
- actions/delete-action | DeleteAction | Thao tác xoá một bản ghi kèm hộp thoại xác nhận nguy hiểm.
- resources/create-and-edit-pages | Trang tạo và trang sửa | Quy trình `UpdateInput`, kiểm tra quan hệ và hậu kiểm phạm vi dòng.
:::
