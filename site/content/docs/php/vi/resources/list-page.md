---
title: Trang danh sách
navTitle: Trang danh sách
description: Cách Resource::table() chiếu cột chặt chẽ, nạp tiêu đề quan hệ belongs_to trong phạm vi quyền, sắp xếp ổn định và phân trang trong bản PHP.
order: 32
---

Trang danh sách của resource nằm tại `{path}/{slug}` và nạp dữ liệu từ `GET {path}/_rows/{slug}` sau khi người dùng vượt qua `Policy::viewAny($user)`.

## Chiếu dòng chặt chẽ {#chieu-dong}

Tinoleaf không bao giờ trả nguyên `$model->toArray()` về trình duyệt. Mỗi phần tử trong `Rows.data` chỉ chứa:

- `_key`: khoá chính của bản ghi chuyển sang chuỗi (`"12"`, UUID hoặc ULID).
- `_can`: `{ "view": bool, "update": bool, "delete": bool }` tính riêng trên từng model qua `Policy::view`, `Policy::update` và `Policy::delete`.
- Các cột đã khai báo trong `Resource::table()` (kèm cột phụ gắn qua `TextColumn::description()` nếu có).

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="Table,TextColumn,MoneyColumn,NumberColumn,ToggleColumn,SelectFilter,TernaryFilter,Breakpoint,SortDirection"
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
        ->viewAction()
        ->editAction()
        ->deleteAction();
}
```

## Tải tiêu đề quan hệ `belongs_to` theo phạm vi quyền {#tieu-de-quan-he}

Khi cột gọi `->relationship(Category::class, 'name')` (hoặc truyền tên quan hệ Eloquent), Tinoleaf điền khoá phẳng `"category.name"` thông qua resource đích (`CategoryResource`):

1. Nếu người dùng không vượt qua `CategoryPolicy::viewAny($user)`, ô quan hệ nhận giá trị `null`.
2. Nếu được phép, Tinoleaf gom lô đọc qua `CategoryResource::query($user)`, giữ nguyên mọi giới hạn phạm vi dòng trên `Category`.

## Sắp xếp, phân trang và trạng thái rỗng {#sap-xep-va-phan-trang}

- **Thứ tự mặc định và khoá phụ chống trượt trang:** `->defaultSort('name', SortDirection::Asc)` đặt thứ tự ban đầu (mặc định sắp theo khoá chính giảm dần). Khi sắp theo cột khác khoá chính, Tinoleaf tự nối thêm khoá chính có gắn tên bảng làm thứ tự phụ để phân trang ổn định.
- **Kích thước trang:** `->perPage(25)` chỉ nhận các giá trị trong `{10, 25, 50, 100}` (kiểm lúc `boot()`; tham số `per_page` ngoài tập hợp sẽ quay về mặc định của bảng).
- **Trạng thái rỗng và nút hành động:** `->emptyState('Chưa có sản phẩm', 'Thêm sản phẩm đầu tiên vào cửa hàng.')` đặt nội dung khi bảng trống; tuỳ chọn `->emptyAction('Xem hướng dẫn', '/admin/categories')` gắn thêm nút liên kết cùng nguồn.

```php check="Table,SortDirection"
Table::make()
    ->defaultSort('id', SortDirection::Desc)
    ->perPage(50)
    ->emptyState('Chưa có sản phẩm', 'Thêm sản phẩm đầu tiên vào cửa hàng.');
```

:::cards
- tables/columns | Các loại cột | Xem bảy builder cột PHP và cách ẩn cột trên màn hình hẹp.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Cấu hình tìm tiếng Việt không dấu, chip lọc và bộ lọc ba trạng thái.
:::
