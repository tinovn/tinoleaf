---
title: EditAction
navTitle: EditAction
groupTitle: Thao tác dòng
description: Thao tác mở biểu mẫu sửa bản ghi trên từng dòng bảng Go, ẩn hiện tự động theo Resource.CanUpdate và kiểm quyền lại trên máy chủ.
order: 60.1
---

`Table.EditAction()` gắn mục **Sửa** vào thực đơn thao tác trên từng dòng bảng danh sách. Bộ hiển thị chỉ vẽ thao tác này trên những dòng có `_can.update == true` từ `GET {path}/_rows/{resource}`, đồng thời máy chủ kiểm tra lại `Resource.CanView` khi nạp trang sửa và `Resource.CanUpdate` trước khi kiểm dữ liệu `PATCH`.

:::showcase action-edit

## Cách dùng {#cach-dung}

```go check="NewTable,NewTextColumn,NewMoneyColumn,Column,Label,Sortable,EditAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm").Sortable()).
	Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Giá").Sortable()).
	EditAction()
```

## Các tuỳ chọn {#tuy-chon}

### `Table.EditAction` {#table-edit-action}

Nối `schema.RowAction{Type: schema.RowActionEdit}` vào bảng danh sách `*tinoleaf.Table`.

```go check="NewTable,EditAction"
tinoleaf.NewTable().EditAction()
```

### `Resource.CanUpdate` và `Resource.CanView` {#can-update}

`CanUpdate(record)` trả về `auth.Ability[U]` quyết định cờ `_can.update` trên từng dòng và chặn `PATCH {path}/_records/{resource}/{key}` với mã `403` trước bước kiểm tra dữ liệu đầu vào. Khi mở trang `{path}/{slug}/{key}/edit`, máy chủ nạp bản ghi qua `Query(ctx, user)` và kiểm `CanView(record)`.

```go check="CanUpdate"
CanUpdate: func(record *models.Product) auth.Ability[models.User] {
	return policies.CanUpdateProduct(record)
},
```

### `Resource.Update` và `tinoleaf.UpdateWith` {#update-with}

`tinoleaf.UpdateWith` giải mã và kiểm tra đầu vào một phần (`validation.Sometimes`) rồi chạy hàm cập nhật bên trong `db.Transaction`. Nếu bản ghi sau khi lưu nằm ngoài `Resource.Query(ctx, user)`, giao dịch tự động quay lui và trả `403`.

```go check="UpdateWith"
Update: tinoleaf.UpdateWith(func(ctx context.Context, user *models.User, record *models.Product, in UpdateProductInput) error {
	if val, ok := in.Price.Get(); ok {
		record.Price = val
	}
	return model.Save(ctx, record)
}),
```

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,PatchJSON,AssertOK,AssertForbidden"
client.ActingAs(adminUser).Get("/admin/_rows/products").AssertOK()

client.ActingAs(viewerUser).
	PatchJSON("/admin/_records/products/1", map[string]any{"price": 120000}).
	AssertForbidden()
```

:::cards
- actions/delete-action | DeleteAction | Thao tác xoá một bản ghi kèm hộp thoại xác nhận nguy hiểm.
- resources/create-and-edit-pages | Trang tạo và trang sửa | Quy trình `UpdateWith`, kiểm tra quan hệ và hậu kiểm phạm vi dòng.
:::
