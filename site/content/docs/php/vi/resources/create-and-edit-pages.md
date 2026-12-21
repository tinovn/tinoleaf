---
title: Trang tạo và sửa
navTitle: Trang tạo và sửa
description: Xử lý rules(), sửa một phần PATCH tự chèn sometimes, biến đổi dữ liệu mutateFormDataBefore*, tuỳ biến deleteRecord() trả 409 và bảo vệ phiên trên form PHP.
order: 33
---

Trang tạo mới (`{path}/{slug}/create`) và trang chỉnh sửa (`{path}/{slug}/{key}/edit`) vẽ biểu mẫu từ `Resource::form()`, còn các lệnh ghi đi qua `rules()`, `mutateFormDataBeforeCreate()`, `mutateFormDataBeforeSave()`, `createRecord()`, `updateRecord()` và `deleteRecord()`.

## Luật kiểm dữ liệu `rules()` khi tạo và khi sửa một phần {#luat-kiem-du-lieu}

Khai báo luật Laravel `Validator` trong `Resource::rules(?Model $record = null)`. Tham số `$record` là `null` khi tạo mới (`POST`) và là bản ghi hiện tại khi sửa (`PATCH`), giúp viết `Rule::unique(...)->ignore($record)` gọn gàng trong một phương thức duy nhất:

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="Resource,Rule,Model"
public static function rules(?Model $record = null): array
{
    return [
        'category_id' => ['required', 'integer', Rule::exists('categories', 'id')],
        'name' => ['required', 'string', 'max:255'],
        'sku' => ['required', 'string', 'max:255', Rule::unique('products', 'sku')->ignore($record)],
        'price' => ['required', 'integer', 'min:0'],
        'compare_price' => ['nullable', 'integer', 'min:0'],
        'stock' => ['sometimes', 'integer', 'min:0'],
        'is_visible' => ['sometimes', 'boolean'],
        'description' => ['nullable', 'string', 'max:10000'],
    ];
}
```

- Khi gọi `PATCH {path}/_records/{slug}/{key}`, renderer **chỉ gửi các trường đã thay đổi**. `Resource::updateRules(Model $record)` mặc định tự chèn `'sometimes'` vào từng trường cấp 1 của `rules($record)` nên các cột không gửi lên được giữ nguyên trong CSDL.
- Nếu cần bộ luật khác hẳn giữa tạo và sửa, bạn có thể ghi đè trực tiếp `createRules()` hoặc `updateRules(Model $record)`.

## Biến đổi dữ liệu trước khi lưu (`mutateFormDataBefore*`) {#bien-doi-du-lieu}

Ghi đè `mutateFormDataBeforeCreate()` hoặc `mutateFormDataBeforeSave()` khi cần gán giá trị mặc định, sinh mã cho phần tử `Repeater` hoặc chuẩn hoá chuỗi sau khi đã qua `Validator`:

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="Resource,Authenticatable,Model"
public static function mutateFormDataBeforeCreate(array $data, Authenticatable $user): array
{
    return [
        'is_visible' => true,
        'stock' => 0,
        ...$data,
    ];
}

public static function mutateFormDataBeforeSave(Model $record, array $data, Authenticatable $user): array
{
    if (isset($data['sku']) && is_string($data['sku'])) {
        $data['sku'] = strtoupper(trim($data['sku']));
    }

    return $data;
}
```

## Lưu qua Eloquent và tuỳ biến `deleteRecord()` {#thao-tac-ghi}

- **Lưu qua Eloquent instance:** `createRecord()` và `updateRecord()` gán từng trường đã khai báo lên model và gọi `$record->save()` trong cùng transaction, giữ nguyên Eloquent observers, events, casts và timestamps.
- **Ràng buộc trước khi xoá:** ghi đè `deleteRecord(Model $record, Authenticatable $user)` khi cần chặn xoá theo nghiệp vụ và trả `409 Conflict` (ví dụ chặn xoá danh mục vẫn còn sản phẩm):

```php file="app/Tinoleaf/Admin/Resources/CategoryResource.php" check="Resource,Model,Authenticatable"
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

public static function deleteRecord(Model $record, Authenticatable $user): void
{
    /** @var \App\Models\Category $record */
    $count = $record->products()->count();
    if ($count > 0) {
        throw new ConflictHttpException("Không thể xoá danh mục đang có {$count} sản phẩm.");
    }

    $record->delete();
}
```

## Tiêu đề trang sửa và an toàn phiên trên trình duyệt {#an-toan-phien}

- **Quyền mở trang sửa:** `{path}/{slug}/{key}/edit` đòi đồng thời `viewAny`, `view($record)` và `update($record)` (người chỉ có `view` nhận `403`).
- **Kiểm tra đổi tài khoản trước khi ghi:** trước mọi `POST`, `PATCH` hoặc `DELETE`, renderer gọi `GET {path}/_me` và tải lại trang nếu tab khác đã đổi tài khoản.
- **Giữ bản nháp khi hết phiên (`401`):** khi phiên hết hạn lúc form còn dữ liệu chưa lưu, renderer giữ nguyên nội dung đang gõ và mở tab đăng nhập để người dùng đăng nhập lại rồi lưu tiếp.
- **Bản ghi liên quan dưới trang sửa:** khối `relations()` vẽ bên ngoài thẻ `</form>` của trang sửa nên thao tác trên bản ghi con không làm mất dữ liệu form cha.

:::cards
- resources/relation-managers | Quản lý bản ghi liên quan | Khai báo `HasManyRelation` và `BelongsToManyRelation` bên dưới trang sửa.
- forms | Form | Tổ chức khối `Section`, `Tab`, `Fieldset` và 15 trường nhập liệu.
- forms/validation | Kiểm tra dữ liệu | Chi tiết `rules()`, `createRules()`, `updateRules()` và bản dịch lỗi tiếng Việt.
:::
