---
title: Kiểm tra dữ liệu
navTitle: Kiểm tra dữ liệu
groupTitle: Hướng dẫn
description: Kiểm tra dữ liệu tạo mới và sửa một phần trên máy chủ PHP với Resource::rules(), Laravel Validator, Rule::unique()->ignore($record) và kiểm tra phạm vi quan hệ.
order: 43
---

Luật kiểm tra dữ liệu đặt trong `Resource::rules(?Model $record = null): array` (hoặc tách riêng `createRules()` / `updateRules(Model $record)`), đảm bảo máy chủ luôn kiểm chứng độc lập bằng Laravel `Validator` sau khi kiểm quyền Policy (`403` luôn chạy trước `422`).

## Luật tạo mới và giá trị mặc định tuỳ chọn {#create-input}

`POST {path}/_records/{resource}` chạy `createRules()` (mặc định gọi `rules(null)`), sau đó gọi `mutateFormDataBeforeCreate($data, $user)` rồi lưu qua `createRecord($data, $user)`:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Form,TextInput,MoneyInput,NumberInput,Toggle"
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;

public static function rules(?Model $record = null): array
{
    return [
        'category_id' => ['required', 'integer', Rule::exists('categories', 'id')],
        'name' => ['required', 'string', 'max:255'],
        'sku' => ['required', 'string', 'max:255', Rule::unique('products', 'sku')->ignore($record)],
        'price' => ['required', 'integer', 'min:0'],
        'stock' => ['sometimes', 'integer', 'min:0'],
        'is_visible' => ['sometimes', 'boolean'],
    ];
}

public static function mutateFormDataBeforeCreate(array $data, Authenticatable $user): array
{
    return [
        'is_visible' => true,
        'stock' => 0,
        ...$data,
    ];
}
```

Dùng `'sometimes'` cho các trường như `stock` và `is_visible` rồi gộp mảng mặc định trước `...$data` trong `mutateFormDataBeforeCreate` để phân biệt rõ trường không gửi lên với trường người dùng chủ động gửi `false` hoặc `0`.

## Cập nhật một phần với `updateRules` {#update-input}

Ở lệnh `PATCH {path}/_records/{resource}/{key}`, bộ hiển thị chỉ gửi những trường đã đổi. `Resource::updateRules(Model $record)` mặc định tự chèn `'sometimes'` vào từng trường cấp 1 của `rules($record)`, nhờ đó một phương thức `rules(?Model $record = null)` duy nhất dùng chung được cho cả tạo lẫn sửa, kèm `Rule::unique('products', 'sku')->ignore($record)` để bỏ qua chính bản ghi đang sửa:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Form,Textarea,Condition"
public static function rules(?Model $record = null): array
{
    return [
        'category_id' => ['required', 'integer', Rule::exists('categories', 'id')],
        'name' => ['required', 'string', 'max:255'],
        'sku' => ['required', 'string', 'max:255', Rule::unique('products', 'sku')->ignore($record)],
        'price' => ['required', 'integer', 'min:0'],
        'compare_price' => ['nullable', 'integer', 'min:0'],
        'on_sale' => ['sometimes', 'boolean'],
        'sale_price' => ['nullable', 'integer', 'min:0'],
        'hidden_reason' => ['nullable', 'string', 'max:500'],
    ];
}
```

## Kiểm tra phạm vi quan hệ và hiển thị lỗi `422` {#kiem-tra-quan-he}

- **Đối chiếu phạm vi `belongs_to`:** ngoài `Rule::exists('categories', 'id')`, Tinoleaf kiểm tra khoá ngoại gửi lên cho trường `->relationship(..)` phải thuộc bản ghi mà người dùng liệt kê được ở resource đích (`Policy::viewAny` + `Resource::query($user)`). Gửi ID ngoài phạm vi sẽ trả lỗi `422` trên trường đó (`"Lựa chọn này không có trong danh sách."` khi để `Locale::Vi`).
- **Hiển thị lỗi theo từng trường:** khi không hợp lệ, máy chủ trả `422 ValidationError`. Bộ hiển thị gắn thông báo dưới từng ô nhập tương ứng và ẩn câu `message` tổng bằng tiếng Anh của framework.

:::cards
- resources/create-and-edit-pages | Trang tạo và sửa | Đưa dữ liệu từ `rules()` vào `mutateFormDataBeforeCreate`, `createRecord` và `updateRecord`.
- resources/scoping | Giới hạn phạm vi dòng | Cách transaction tự quay lui nếu bản ghi sau khi lưu rơi khỏi `Resource::query($user)`.
:::
