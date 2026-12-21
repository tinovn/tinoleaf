---
title: Resource
navTitle: Tổng quan
sectionTitle: Resource
description: Một lớp con Tinoleaf\Resource biến một Eloquent model thành trang danh sách, tạo mới, chỉnh sửa và xem chi tiết, được canh giữ ở mọi lần đọc và ghi bởi query($user) cùng Laravel Policy.
order: 30
---

Một lớp con của `Tinoleaf\Resource` nối một Eloquent model với khu quản trị. Bạn khai báo `table()`, `form()`, `infolist()`, `rules()` và `query($user)` trong một lớp: Tinoleaf phục vụ đầy đủ endpoint danh sách, xem, tạo, sửa, xoá, xoá hàng loạt, tra cứu quan hệ và hiển thị theo Tino Design System v2.

## Một resource trong một lớp {#mot-resource-trong-mot-lop}

Dưới đây là cấu trúc `ProductResource` theo `php/examples/shop`, gồm bảng danh sách, biểu mẫu, truy vấn phạm vi dòng và luật kiểm dữ liệu Laravel `Validator`:

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="Resource,Table,Form,Section,TextColumn,MoneyColumn,NumberColumn,ToggleColumn,SelectFilter,TernaryFilter,TextInput,Select,MoneyInput,NumberInput,Toggle,Textarea,Breakpoint,SortDirection,Icon,Rule,Builder,Model,Authenticatable"
<?php

declare(strict_types=1);

namespace App\Tinoleaf\Admin\Resources;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\Rule;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\Section;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Breakpoint;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Filters\TernaryFilter;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;

final class ProductResource extends Resource
{
    protected static string $model = Product::class;
    protected static ?string $slug = 'products';
    protected static Icon $icon = Icon::Cube;
    protected static string $label = 'sản phẩm';
    protected static string $pluralLabel = 'Sản phẩm';

    public static function query(Authenticatable $user): Builder
    {
        return Product::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Sản phẩm')->searchable()->sortable())
            ->column(TextColumn::make('sku')->label('SKU')->mono()->searchable()->sortable()->hideBelow(Breakpoint::Md))
            ->column(TextColumn::make('category_id')->label('Danh mục')->relationship(Category::class, 'name')->hideBelow(Breakpoint::Md))
            ->column(MoneyColumn::make('price')->label('Giá')->sortable())
            ->column(NumberColumn::make('stock')->label('Tồn kho')->suffix('cái')->sortable())
            ->column(ToggleColumn::make('is_visible')->label('Hiện'))
            ->filter(SelectFilter::make('category_id')->label('Danh mục')->relationship(Category::class, 'name'))
            ->filter(TernaryFilter::make('is_visible')->label('Trên cửa hàng')->trueLabel('Đang hiện')->falseLabel('Đang ẩn'))
            ->defaultSort('name', SortDirection::Asc)
            ->editAction()
            ->deleteAction()
            ->bulkDeleteAction();
    }

    public static function form(Form $form): Form
    {
        return $form
            ->columns(3)
            ->section(
                Section::make('Thông tin sản phẩm')
                    ->columns(2)
                    ->field(TextInput::make('name')->label('Tên')->required())
                    ->field(TextInput::make('sku')->label('SKU')->mono()->required())
                    ->field(Select::make('category_id')->label('Danh mục')->relationship(Category::class, 'name')->required())
                    ->field(Textarea::make('description')->label('Mô tả')->columnSpanFull()),
            )
            ->section(
                Section::make('Giá & hiển thị')
                    ->aside()
                    ->field(MoneyInput::make('price')->label('Giá bán')->required())
                    ->field(NumberInput::make('stock')->label('Tồn kho')->min(0)->suffix('cái'))
                    ->field(Toggle::make('is_visible')->label('Hiện trên cửa hàng')->default(true)),
            );
    }

    public static function rules(?Model $record = null): array
    {
        return [
            'category_id' => ['required', 'integer', Rule::exists('categories', 'id')],
            'name' => ['required', 'string', 'max:255'],
            'sku' => ['required', 'string', 'max:255', Rule::unique('products', 'sku')->ignore($record)],
            'price' => ['required', 'integer', 'min:0'],
            'stock' => ['sometimes', 'integer', 'min:0'],
            'is_visible' => ['sometimes', 'boolean'],
            'description' => ['nullable', 'string', 'max:10000'],
        ];
    }
}
```

## Trang nào sinh ra từ đâu {#trang-nao-sinh-ra-tu-dau}

Khi đăng ký `->resource(ProductResource::class)` vào panel ở `/admin`, Tinoleaf tạo bốn màn hình cùng nhóm endpoint JSON phía sau:

| Màn hình | Đường dẫn trình duyệt | Khai báo nguồn | Endpoint JSON phía sau |
| --- | --- | --- | --- |
| Trang danh sách | `/admin/products` | `Resource::table()` | `GET _schema?page=products`, `GET _rows/products`, `POST _action/products/bulk_delete` |
| Trang xem chi tiết | `/admin/orders/{key}` | `Resource::infolist()` + `viewAction()` | `GET _schema?page=orders/{key}`, `GET _infolist/orders/{key}` |
| Trang tạo mới | `/admin/products/create` | `Resource::form()` + `Policy::create` | `GET _schema?page=products/create`, `GET _options/products/{field}`, `POST _records/products` |
| Trang chỉnh sửa | `/admin/products/{key}/edit` | `Resource::form()` + `Policy::update` / `Policy::delete` | `GET _schema?page=products/{key}/edit`, `GET _records/products/{key}`, `PATCH` / `DELETE _records/products/{key}` |

> [!NOTE]
> Trang xem chi tiết chỉ đọc được bật khi resource khai báo `infolist()` không rỗng và gọi `->viewAction()` trên bảng. Nếu bỏ qua `infolist()`, bấm vào dòng mở thẳng trang chỉnh sửa.

## Được canh giữ ở mọi lần đọc và ghi {#duoc-canh-giu-moi-lan-doc-ghi}

Mọi request tới panel đều tuân thủ ba chốt chặn trên máy chủ:

1. **Giới hạn phạm vi dòng (`Resource::query($user)`):** phương thức `abstract` bắt buộc cài đặt trên mọi `Resource`. Danh sách, đọc theo khoá, xoá hàng loạt, action tuỳ chỉnh, widget bảng, tiêu đề quan hệ và `_options` đều đọc qua `query($user)`. Bản ghi ngoài phạm vi trả `404`.
2. **Laravel Policy mặc định từ chối:** Tinoleaf lấy Policy qua `$policy` hoặc `Gate::getPolicyFor($model)` và đòi đủ 5 phương thức `viewAny`, `view`, `create`, `update`, `delete` ngay lúc `boot()`. Kiểm quyền luôn chạy trước `Validator` (`403` trước `422`).
3. **Ghi qua Eloquent trong transaction và kiểm hậu ghi:** `createRecord()` và `updateRecord()` chỉ ghi các trường đã khai báo trên `form()` và qua `rules()`, đối chiếu khoá ngoại với `query($user)` + `viewAny` của resource đích, và quay lui với `403` nếu sau khi lưu bản ghi rời khỏi `query($user)`.

## Danh sách hướng dẫn {#danh-sach-huong-dan}

:::cards
- resources/creating-resources | Tạo resource | Sinh mã bằng `php artisan make:tinoleaf-resource --generate`, lọc cột nhạy cảm và đăng ký vào `Panel`.
- resources/list-page | Trang danh sách | Chiếu cột, tải tiêu đề quan hệ, sắp xếp, phân trang và trạng thái rỗng.
- resources/create-and-edit-pages | Trang tạo và sửa | `rules()`, sửa một phần `PATCH`, `mutateFormDataBefore*` và tuỳ biến `deleteRecord()`.
- resources/view-page | Trang xem chi tiết | Khai báo `infolist()`, `viewAction()`, endpoint `_infolist` và kiểm quyền `Policy::view`.
- resources/relation-managers | Quản lý bản ghi liên quan | Khai báo `HasManyRelation` và `BelongsToManyRelation` trong `relations()`.
- resources/authorization | Phân quyền resource | Năm quyền bắt buộc + hai quyền xoá mềm trên Laravel Policy và cờ `_can` từng dòng.
- resources/scoping | Giới hạn phạm vi dòng | Áp `Resource::query($user)` xuyên suốt đọc, chọn quan hệ, xoá hàng loạt và transaction ghi.
- resources/navigation-and-labels | Nhãn, đường dẫn và số đếm menu | Quy tắc `$slug`, khoá chuẩn tắc, 48 biểu tượng 2 lớp, nhóm menu và `navigationBadge()`.
- navigation/global-search | Tìm kiếm toàn panel (⌘K) | Khai báo `globallySearchableColumns()` và `globalSearchSubtitle()`.
:::

## Tham chiếu lớp `Tinoleaf\Resource` {#tham-chieu-lop}

| Thuộc tính / Phương thức | Kiểu | Công dụng |
| --- | --- | --- |
| `$model` | `class-string<Model>` | Lớp Eloquent model gắn với resource (bắt buộc) |
| `$slug`, `$icon` | `?string`, `Icon` | Đoạn URL (`a-z`, `0-9`, `-`; mặc định kebab plural từ model) và biểu tượng 2 lớp |
| `$label`, `$pluralLabel` | `string` | Nhãn số ít và số nhiều |
| `$hiddenInNavigation` | `bool` | Ẩn khỏi thanh bên nhưng vẫn giữ route, tìm toàn panel và quan hệ |
| `$policy` | `?class-string` | Ghi đè Policy khi nhiều panel dùng chung một Eloquent model |
| `query(Authenticatable $user)` | `Builder` | Phạm vi dòng bắt buộc cho mọi thao tác đọc và ghi |
| `table(Table $table)` / `form(Form $form)` / `infolist(Infolist $infolist)` | `Table` / `Form` / `Infolist` | Khai báo bảng danh sách, biểu mẫu và trang xem chi tiết |
| `rules(?Model $record = null)` | `array` | Luật Laravel `Validator` dùng chung (`updateRules()` tự chèn `'sometimes'` ở cấp 1 khi `PATCH`) |
| `mutateFormDataBeforeCreate` / `mutateFormDataBeforeSave` | `array` | Biến đổi dữ liệu sau `Validator` trước khi ghi vào Eloquent |
| `createRecord` / `updateRecord` / `deleteRecord` | `Model` / `void` | Tuỳ biến thao tác lưu/xoá Eloquent (giữ nguyên observers, casts và events) |
| `headerActions()` | `list<Action>` | Action 1 bản ghi ở đầu trang sửa và trang xem |
| `relations()` | `list<RelationManager>` | Danh sách `HasManyRelation` và `BelongsToManyRelation` dưới trang sửa/xem |
| `navigationBadge(Authenticatable $user)` | `?int` | Số đếm trực tiếp cạnh mục menu (`null` để ẩn) |
| `globallySearchableColumns()` / `globalSearchSubtitle(Model $record)` | `list<string>` / `?string` | Cấu hình tìm kiếm toàn panel (`⌘K`) |
| `softDeleteColumn()` | `?string` | Tự phát hiện trait `SoftDeletes` của `$model` và trả tên cột `deleted_at` |
