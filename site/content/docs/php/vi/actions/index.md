---
title: Action
navTitle: Tổng quan
sectionTitle: Action
description: Gắn các thao tác có sẵn (editAction, deleteAction, bulkDeleteAction) và thao tác tự định nghĩa (Action, HeaderAction, BulkAction) luôn kiểm quyền trên máy chủ cho PHP.
order: 60
---

Tinoleaf hỗ trợ ba thao tác tích hợp sẵn (`->editAction()`, `->deleteAction()`, `->bulkDeleteAction()`) cùng hệ thống thao tác tự định nghĩa (`Action`, `HeaderAction`, `BulkAction` trong `Tinoleaf\Actions`) cho nút trên từng dòng, đầu trang danh sách/sửa và thanh chọn nhiều dòng. Mọi thao tác tự định nghĩa đều bắt buộc khai báo `->canRun(...)` và được kiểm lại trên máy chủ trước khi thực thi.

| Cách đăng ký | Vị trí hiển thị | Quyền được hỏi |
| --- | --- | --- |
| `Table::editAction()` | Trên từng dòng | `Policy::update($user, $record)` |
| `Table::deleteAction()` | Trên từng dòng (có hộp thoại xác nhận) | `Policy::delete($user, $record)` |
| `Table::bulkDeleteAction()` | Thanh chọn nhiều dòng (có hộp thoại xác nhận) | `Policy::delete($user, $record)` từng bản ghi |
| `Table::action(...)` / `Resource::headerActions()` | Thực đơn dòng và/hoặc đầu trang sửa | `Action::canRun` bắt buộc |
| `Table::headerAction(...)` | Đầu trang danh sách | `HeaderAction::canRun` bắt buộc |
| `Table::bulkAction(...)` | Thanh chọn nhiều dòng | `BulkAction::canRun` từng bản ghi |
| `Table::exportCsv(...)` | Đầu trang danh sách và thanh chọn nhiều dòng | `Policy::viewAny` + `CsvExport::canExport` bắt buộc |
| `Table::importCsv(...)` | Đầu trang danh sách (hộp thoại nhập CSV) | `Policy::create` + `CsvImport::canImport` bắt buộc |

:::preview modal

## Thư viện component Action {#thu-vien-component}

:::gallery actions

## Ẩn hiện theo dòng và kiểm tra lại trên máy chủ {#quyen-tung-dong}

Mỗi dòng trả về từ `GET {path}/_rows/{resource}` đều kèm `_can: { view, update, delete, actions }`. Khi `Policy::update`, `Policy::delete` hoặc `canRun` của action dòng từ chối một bản ghi, bộ hiển thị ẩn mục tương ứng trên dòng đó, đồng thời `PATCH`, `DELETE` và `POST {path}/_action/{resource}/{action}` luôn chạy lại đúng kiểm quyền trên máy chủ (`403`) trước khi kiểm dữ liệu (`422`).

## Xoá hàng loạt trong một transaction {#xoa-hang-loat}

`POST {path}/_action/{resource}/bulk_delete` nhận từ `1` đến `100` khoá bản ghi (`ids`, tự gộp trùng):

1. **Chốt phạm vi (`404`):** Tinoleaf nạp cả lô qua `Resource::query($user)`. Chỉ cần một ID nằm ngoài phạm vi (hoặc sai dạng chuỗi khoá), toàn bộ yêu cầu trả `404` và không xoá dòng nào.
2. **Kiểm `Policy::delete` từng bản ghi:** bản ghi không có quyền xoá sẽ bị bỏ qua; `ActionResult.notification` báo rõ số lượng đã xoá và số lượng bị bỏ qua (`warning` khi có bản ghi bị bỏ qua, `success` khi xoá hết).
3. **Transaction toàn lô:** mọi lệnh xoá (`Resource::deleteRecord`) chạy trong một giao dịch `DB::transaction` duy nhất. Nếu lỗi giữa chừng (như `409` hoặc khoá ngoại), toàn bộ lô tự quay lui an toàn:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/CategoryResource.php" check="Table,deleteAction,bulkDeleteAction"
use App\Models\Category;
use App\Models\Product;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Tinoleaf\Tables\Table;

public static function table(Table $table): Table
{
    return $table->deleteAction()->bulkDeleteAction();
}

public static function deleteRecord(Model $record, Authenticatable $user): void
{
    /** @var Category $record */
    $products = Product::query()->where('category_id', $record->id)->count();
    if ($products > 0) {
        throw new ConflictHttpException(
            "Danh mục {$record->name} còn {$products} sản phẩm: chuyển sản phẩm sang danh mục khác trước khi xoá."
        );
    }

    $record->delete();
}
```

:::preview toast

:::cards
- actions/custom-actions | Thao tác tự định nghĩa | Khai báo `Action`, `HeaderAction`, `BulkAction` với `canRun` bắt buộc.
- actions/modals-and-forms | Hộp thoại xác nhận và biểu mẫu | Hộp xác nhận thường, gõ tên, bắt buộc lý do và biểu mẫu hộp thoại với `field` và `rules`.
- actions/exports-and-imports | Xuất và nhập CSV | Cấu hình `CsvExport` và `CsvImport` với BOM UTF-8, chống chèn công thức và giao dịch kiểm lỗi theo dòng.
- resources/authorization | Phân quyền resource | Cấu hình Laravel Policy (`update`, `delete`) và phạm vi `Resource::query($user)`.
:::
