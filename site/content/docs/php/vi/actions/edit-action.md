---
title: EditAction
navTitle: EditAction
groupTitle: Thao tác dòng
description: Thao tác mở biểu mẫu sửa bản ghi trên từng dòng bảng PHP, ẩn hiện tự động theo Policy::update và kiểm quyền lại trên máy chủ.
order: 60.1
---

`Table::editAction()` gắn mục **Sửa** vào thực đơn thao tác trên từng dòng bảng danh sách. Bộ hiển thị chỉ vẽ thao tác này trên những dòng có `_can.update == true` từ `GET {path}/_rows/{resource}`, đồng thời máy chủ kiểm tra lại `Policy::view` và `Policy::update` khi nạp trang sửa cũng như trước khi kiểm dữ liệu `PATCH`.

:::showcase action-edit

## Cách dùng {#cach-dung}

```php check="Table,TextColumn,MoneyColumn,column,label,sortable,editAction"
Table::make()
    ->column(TextColumn::make('name')->label('Sản phẩm')->sortable())
    ->column(MoneyColumn::make('price')->label('Giá')->sortable())
    ->editAction();
```

## Các tuỳ chọn {#tuy-chon}

### `Table::editAction` {#table-edit-action}

Nối hành động dòng `RowActionType::Edit` vào `Table`.

```php check="Table,editAction"
Table::make()->editAction();
```

### `Policy::update` và `Policy::view` {#can-update}

`ProductPolicy::update(User $user, Product $record): bool` quyết định cờ `_can.update` trên từng dòng và chặn `PATCH {path}/_records/{resource}/{key}` với mã `403` trước bước chạy Laravel `Validator`. Khi mở trang `{path}/{slug}/{key}/edit`, máy chủ nạp bản ghi qua `Resource::query($user)` và yêu cầu đồng thời `viewAny`, `view($record)` và `update($record)`.

```php check="Table,editAction"
// app/Policies/ProductPolicy.php
public function update(User $user, Product $product): bool
{
    return $user->is_admin;
}

// Trong ProductResource::table(Table $table)
$table->editAction();
```

### `Resource::updateRules` và `Resource::updateRecord` {#update-with}

`PATCH {path}/_records/{resource}/{key}` tự động chèn `'sometimes'` vào từng trường cấp 1 của `rules($record)` qua `updateRules($record)`, áp `mutateFormDataBeforeSave($record, $data, $user)`, rồi gọi `updateRecord($record, $data, $user)` trong một `DB::transaction`. Nếu bản ghi sau khi lưu rơi ra ngoài `Resource::query($user)`, giao dịch tự quay lui và trả `403`.

```php check="Form,MoneyInput,label"
public static function form(Form $form): Form
{
    return $form->field(MoneyInput::make('price')->label('Giá bán'));
}

public static function rules(?Model $record = null): array
{
    return [
        'price' => ['required', 'integer', 'min:0'],
    ];
}
```

## Kiểm thử {#kiem-thu}

```php check="Json,Rows"
$response = $this->actingAs($admin)->getJson('/admin/_rows/products')->assertOk();
$rows = Json::decode(Rows::class, $response->getContent());

$this->actingAs($viewer)
    ->patchJson('/admin/_records/products/1', ['price' => 120000])
    ->assertForbidden();
```

:::cards
- actions/delete-action | DeleteAction | Thao tác xoá một bản ghi kèm hộp thoại xác nhận nguy hiểm.
- resources/create-and-edit-pages | Trang tạo và trang sửa | Quy trình `rules()`, kiểm tra quan hệ và hậu kiểm phạm vi dòng.
:::
