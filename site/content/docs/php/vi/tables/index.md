---
title: Bảng
navTitle: Tổng quan
sectionTitle: Bảng
description: Khai báo bảng danh sách trong PHP với builder cột fluent, tìm kiếm tiếng Việt không dấu trên SQLite, PostgreSQL và MySQL, bộ lọc chip và ba trạng thái, sắp xếp và phân trang.
order: 50
---

`Resource::table(Table $table)` trả về `Table` mô tả các cột, bộ lọc, thứ tự sắp xếp mặc định, số dòng mỗi trang, thông báo khi rỗng cùng thao tác trên từng dòng hoặc hàng loạt. `GET {path}/_rows/{resource}` thực thi truy vấn trong phạm vi `Resource::query($user)` cho từng request.

{{php-snippet:product-table}}

:::preview table

## Thư viện component Bảng {#thu-vien-component}

:::gallery tables

## Các phương thức trên `Table` {#phuong-thuc-table}

| Phương thức | Công dụng |
| --- | --- |
| `->column(..)` / `->columns([...])` | Thêm `TextColumn`, `MoneyColumn`, `NumberColumn`, `BadgeColumn`, `ToggleColumn`, `DateColumn` hoặc `ImageColumn` |
| `->filter(..)` / `->filters([...])` | Thêm `SelectFilter` (hộp chọn hoặc `->chips()`), `TernaryFilter` hoặc `DateRangeFilter` trên đầu bảng |
| `->advancedFilters(..)` | Mở khung dựng câu điều kiện nâng cao (`?rules=`, tối đa 10 dòng `và`/`hoặc`) từ các cột không nhạy cảm của bảng hoặc danh sách `AdvancedFilterField` tường minh (`->advancedFilterField(..)`) |
| `->tab(..)`, `->tabs([...])`, `->defaultTab(..)` | Khai báo tối đa 12 tab lọc định sẵn `TableTab` trên dải `PageTabs`, kèm huy hiệu số đếm bất đồng bộ `->badge()` theo phạm vi quyền |
| `->savedViews()` | Cho phép người dùng lưu, đổi tên, cập nhật và xoá lối tắt cá nhân hoặc chia sẻ nhóm trên cùng dải `PageTabs` (cần `$panel->savedViews`) |
| `->quickView()` | Bật ngăn xem nhanh bên phải (`?preview=<key>`) ngay trên trang danh sách, dùng lại `infolist()`, `canView()` và `headerActions()` |
| `->defaultSort($col, $dir)` | Cột và chiều sắp xếp ban đầu `SortDirection::Asc` / `SortDirection::Desc` (mặc định khoá chính giảm dần) |
| `->reorderable($col)` | Bật kéo thả / bàn phím sắp xếp dòng, ghi thứ tự `1..n` vào cột số nguyên và sắp mặc định theo cột đó |
| `->beforeReorder($fn)` | Hook chạy trong transaction `_reorder` với `Collection` bản ghi theo thứ tự mới; ném `ValidationException` để chặn `422` |
| `->perPage($n)` | Số dòng mặc định mỗi trang trong `{10, 25, 50, 100}` (mặc định `25`, kiểm lúc khởi động) |
| `->emptyState($title, $desc)` | Tiêu đề và câu mô tả khi bảng chưa có dòng nào khớp |
| `->emptyAction($label, $url)` | Nút liên kết chính đặt dưới mô tả của trạng thái trống (URL tương đối cố định, nhãn `1..60` ký tự; đòi có `emptyState`) |
| `->viewAction()`, `->editAction()`, `->deleteAction()` | Bật nút xem (`Policy::view`), sửa (`Policy::update`) và xoá đơn lẻ (`Policy::delete`) trên từng dòng |
| `->bulkDeleteAction()` | Bật xoá nhiều dòng trong một transaction (`Policy::delete` từng bản ghi) |
| `->exportCsv(..)` | Bật nút xuất CSV trên đầu trang và thanh chọn nhiều dòng qua `CsvExport` (`canExport` bắt buộc) |
| `->importCsv(..)` | Bật nút nhập CSV mở hộp thoại tải tệp mẫu và kiểm lỗi theo dòng qua `CsvImport` (`canImport` bắt buộc) |

## Nút ở trạng thái trống (`emptyAction`) {#nut-trang-thai-trong}

Gắn một nút liên kết chính (`<a href>` tải cả trang) ngay dưới mô tả của trạng thái trống khi bảng hoàn toàn chưa có dữ liệu. Bộ hiển thị chỉ hiện nút này khi bảng **thật sự trống** (không có chữ tìm kiếm, không có bộ lọc đang bật và không ở chế độ thùng rác).

### URL cố định trên bảng resource (`Table::emptyAction`) {#empty-action-table}

```php check="Table,column,TextColumn,label,emptyState,emptyAction"
Table::make()
    ->column(TextColumn::make('name')->label('Tên'))
    ->emptyState('Chưa có danh mục', 'Tạo danh mục đầu tiên để phân loại sản phẩm.')
    ->emptyAction('Tạo danh mục', '/admin/categories/create');
```

### URL tính theo bản ghi cha trên bảng quan hệ (`RelationManager::emptyAction`) {#empty-action-relation}

Trên `HasManyRelation` hoặc `BelongsToManyRelation`, dùng `->emptyAction($label, fn (Model $parent): ?string)` để tính URL theo bản ghi cha đã nạp ở cả trang sửa lẫn trang xem. Ví dụ quan hệ **Nhãn** của sản phẩm trong Shop PHP:

{{php-snippet:product-tags-empty-action}}

- **Ưu tiên nút động:** nếu bảng của quan hệ cũng khai `Table::emptyAction`, nút động trên quan hệ sẽ đè lên nút cố định; closure trả `''` hoặc `null` sẽ ẩn hẳn nút (bỏ cả nút cố định).
- **Luật URL và cảnh báo:** URL theo cùng quy tắc URL tương đối an toàn (bắt đầu `/`, không `//`, không `\`, không khoảng trắng/ký tự điều khiển, tối đa `2048` ký tự). URL sai từ closure bị bỏ nút và ghi `warn` một lần.
- **Kiểm tra lúc khởi động:** dừng nếu bảng (của resource hay quan hệ) khai `emptyAction` mà không có `emptyState`, nhãn rỗng hoặc dài quá `60` ký tự, hoặc URL cố định vi phạm luật URL.

## Kéo thả sắp xếp dòng (`reorderable` & `beforeReorder`) {#reorderable}

Gọi `->reorderable('position')` trên một cột số nguyên để bật tay nắm kéo thả, nút chuyển lên/xuống và phím tắt trên danh sách. Khi URL không có tham số `sort`, `GET {path}/_rows/{resource}` tự động sắp theo cột thứ tự tăng dần rồi theo khoá chính:

{{php-snippet:category-reorderable}}

Có thể gắn thêm `->beforeReorder(fn (Authenticatable $user, Collection $records): void)` để kiểm tra quy tắc nghiệp vụ trên thứ tự mới trước khi ghi vào cơ sở dữ liệu. Nếu hook ném `ValidationException`, máy chủ huỷ transaction và trả `422`:

```php check="Table,column,TextColumn,reorderable,beforeReorder"
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Validation\ValidationException;

Table::make()
    ->column(TextColumn::make('name'))
    ->reorderable('position')
    ->beforeReorder(static function (Authenticatable $user, Collection $records): void {
        if ($records->isNotEmpty() && $records->first()->slug === 'archive') {
            throw ValidationException::withMessages([
                'keys' => ['Không đưa danh mục lưu trữ lên vị trí đầu.'],
            ]);
        }
    });
```

### Quy tắc máy chủ của `POST {path}/_records/{resource}/_reorder` {#hop-dong-reorder}

- Bảng chưa gọi `->reorderable(..)` trả `404`.
- Kiểm `Policy::viewAny` trước khi đọc body (`403` trước `422`), rồi kiểm `Policy::update` trên từng bản ghi trong phạm vi (`403` nếu thiếu dù chỉ một dòng).
- Thân gửi `{"keys": [...]}` phải chứa `1..200` khoá không trùng và khớp **chính xác toàn bộ** bản ghi còn sống trong `Resource::query($user)` (bỏ thùng rác); lệch danh sách trả `422` (`"Danh sách đã thay đổi, hãy tải lại trang."`).
- Ghi cột thứ tự `1..n` theo đúng thứ tự `keys` trong một `DB::transaction` và trả `204`.

:::cards
- tables/columns | Các loại cột | Cấu hình bảy loại cột PHP, dòng phụ `->description(..)`, nhãn màu và ẩn cột trên màn hẹp.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Tìm tiếng Việt không dấu trên SQLite, PostgreSQL và MySQL, lọc theo quan hệ, chip lọc và sắp xếp.
- tables/shortcuts-and-tabs | Dải lối tắt và góc nhìn đã lưu | Gộp tab lọc định sẵn có huy hiệu đếm bất đồng bộ và lối tắt cá nhân / chia sẻ nhóm trên một dải PageTabs.
- tables/quick-view | Ngăn xem nhanh | Tra cứu chi tiết bản ghi, đối chiếu dữ liệu đang che và chạy thao tác ngay trên trang danh sách.
- tables/summaries | Thanh tổng theo lựa chọn | Hiển thị Tổng, Trung bình, Thấp nhất và Cao nhất của truy vấn đang lọc ở chân bảng và đối soát tức thì theo dòng tick.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Xem biểu thức gấp dấu theo dialect và cách đánh chỉ mục cho bảng lớn.
- tables/sqlitefold | Lớp SqliteFold và Fold | Cơ chế tăng tốc tìm tiếng Việt không dấu trên SQLite với `Tinoleaf\Search\SqliteFold` và `Fold`.
- actions | Action | Cơ chế cờ `_can` từng dòng và xoá hàng loạt trong một transaction.
- actions/exports-and-imports | Xuất và nhập CSV | Cấu hình `CsvExport` và `CsvImport` trên `Table` với kiểm quyền bắt buộc.
:::
