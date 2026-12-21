---
title: TableWidget
navTitle: TableWidget
groupTitle: Widget
description: Bảng rút gọn hiển thị 1 đến 100 bản ghi mới nhất theo phạm vi dòng của một Resource PHP trên trang tổng quan với TableWidget.
order: 72
---

`TableWidget::make($id, $resourceClass, $limit, $columns)` hiển thị bảng rút gọn gồm `1` đến `100` bản ghi mới nhất (sắp theo khoá chính giảm dần) của resource ngay trên trang tổng quan, tự động đi qua `Resource::query($user)` và kèm liên kết **Xem tất cả** sang trang danh sách đầy đủ.

:::showcase widget-table

## Cách dùng {#cach-dung}

```php check="TableWidget,TextColumn,MoneyColumn,DateColumn,WidgetSpan,title,span,label,mono,relationship"
TableWidget::make('don-moi', OrderResource::class, 5, static fn (): array => [
    TextColumn::make('code')->label('Mã đơn')->mono(),
    TextColumn::make('customer_id')->label('Khách hàng')->relationship(Customer::class, 'name'),
    MoneyColumn::make('total')->label('Tổng tiền'),
    DateColumn::make('placed_at')->label('Lúc đặt'),
])->title('Đơn mới nhất')->span(WidgetSpan::Main);
```

## Các tuỳ chọn {#tuy-chon}

### `TableWidget::make` {#make}

Khởi tạo widget bảng gắn với lớp `Resource` đã đăng ký trong `Panel`, với `$id` chuẩn slug duy nhất, `$limit` từ `1` đến `100` và closure dựng danh sách cột `fn (): array` (hoặc nối `->column(..)` / `->columns([...])`, phải có ít nhất 1 cột và được `Panel::check()` kiểm lúc khởi động).

```php check="TableWidget,TextColumn,MoneyColumn"
TableWidget::make('don-moi', OrderResource::class, 5, static fn (): array => [
    TextColumn::make('code'),
    MoneyColumn::make('total'),
]);
```

### `title` và `span` {#title-and-span}

Đặt tiêu đề đầu bảng và độ rộng trên trang tổng quan (`WidgetSpan::Full`, `WidgetSpan::Main` 2/3 hoặc `WidgetSpan::Side` 1/3).

```php check="TableWidget,TextColumn,title,span,WidgetSpan"
TableWidget::make('don-moi', OrderResource::class, 5, static fn (): array => [
    TextColumn::make('code'),
])->title('Đơn mới nhất')->span(WidgetSpan::Main);
```

### `canView` {#can-view}

Đặt thêm kiểm quyền cho widget ngoài `Panel::access` và `Policy::viewAny` của resource (cả hai điều kiện đều phải cho phép thì widget mới hiển thị trong `_schema?page=` và trả dữ liệu tại `GET _widgets/{id}`).

```php check="TableWidget,TextColumn,canView"
TableWidget::make('don-moi', OrderResource::class, 5, static fn (): array => [
    TextColumn::make('code'),
])->canView([AdminPanelPolicy::class, 'viewPanel']);
```

### `query` {#query}

Thu hẹp thêm tập dòng hiển thị trong widget (ví dụ chỉ lấy đơn chờ xử lý). Closure luôn chạy **sau** `Resource::query($user)` và bộ lọc bỏ thùng rác, đồng thời được bọc trong nhóm `where(fn (Builder $q) => ...)` nên kể cả `orWhere` cũng không thể vượt khỏi phạm vi của resource; lỗi trả về vẫn là `500` cô lập của riêng widget.

```php file="php/examples/shop/app/Tinoleaf/Admin/Widgets/DashboardWidgets.php" check="TableWidget,TextColumn,MoneyColumn,DateColumn,title,span,query,WidgetSpan,label,mono,relationship,limit"
use App\Models\Customer;
use App\Tinoleaf\Admin\Resources\OrderResource;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Tinoleaf\Schema\WidgetSpan;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Widgets\TableWidget;

TableWidget::make('don-cho-xac-nhan', OrderResource::class, 5, static fn (): array => [
    TextColumn::make('code')->label('Đơn')->mono(),
    TextColumn::make('customer_id')->label('Khách')->relationship(Customer::class, 'name'),
    TextColumn::make('note')->label('Ghi chú')->limit(40),
    MoneyColumn::make('total')->label('Tổng'),
    DateColumn::make('placed_at')->label('Lúc đặt'),
])
    ->title('Đơn chờ xử lý')
    ->span(WidgetSpan::Full)
    ->query(static fn (Builder $query, Authenticatable $user): Builder => $query->where('status', 'new'));
```

## Kiểm thử {#kiem-thu}

```php check="Json,TableWidgetData"
$response = $this->actingAs($admin)->getJson('/admin/_widgets/don-moi')->assertOk();
$payload = Json::decode(TableWidgetData::class, $response->getContent());

$this->actingAs($viewer)->getJson('/admin/_widgets/don-moi')->assertForbidden();
```

:::cards
- widgets/stats-widget | StatsWidget | Tạo hàng thẻ chỉ số KPI bằng `StatsWidget` và `StatValue::of`.
- tables/text-column | TextColumn | Tra cứu các lớp cột bảng dùng được bên trong `TableWidget`.
:::
