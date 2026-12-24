---
title: Quản lý bản ghi liên quan
navTitle: Bản ghi liên quan
description: Khai báo HasManyRelation và BelongsToManyRelation trong Resource::relations() của Laravel PHP, tách khỏi biểu mẫu cha và kiểm tra lúc khởi động.
order: 33.8
---

Quản lý bản ghi liên quan (`Tinoleaf\Relations\RelationManager`) hiển thị danh sách bản ghi con ngay bên dưới trang **Chỉnh sửa** (`{path}/{slug}/{key}/edit`) và trang **Xem chi tiết** (`{path}/{slug}/{key}`), giúp quản trị viên xem, tìm kiếm, tạo mới, sửa, xoá hoặc gắn/gỡ bản ghi liên kết mà không làm mất dữ liệu đang nhập ở trang cha.

:::showcase relation-manager

## Khai báo `HasManyRelation` và `BelongsToManyRelation` {#khai-bao}

Trả về danh sách relation manager trong `Resource::relations()`:

- **`HasManyRelation::make($name, $childResourceClass, $foreignKey)`:** quản lý bản ghi con có cột khoá ngoại trỏ tới bản ghi cha (ví dụ đơn hàng của khách hàng, sản phẩm thuộc danh mục). Hỗ trợ `->table(...)` và `->form(...)` cho hộp thoại tạo/sửa nhanh.
- **`BelongsToManyRelation::make($name, $eloquentRelation, $childResourceClass, $titleColumn = 'name')`:** quản lý bản ghi nối qua bảng trung gian (ví dụ nhãn gắn trên sản phẩm). Hỗ trợ hộp thoại **Thêm** (`_attach-options` + `_attach`) và **Gỡ** từng dòng hoặc hàng loạt (`_detach`) mà không xoá bản ghi gốc.

```php file="app/Tinoleaf/Admin/Resources/CustomerResource.php" check="HasManyRelation,Table,Form,Section,TextColumn,MoneyColumn,BadgeColumn,DateColumn,TextInput,MoneyInput,Icon,Color,SortDirection"
public static function relations(): array
{
    return [
        HasManyRelation::make('orders', OrderResource::class, 'customer_id')
            ->title('Đơn hàng của khách')
            ->icon(Icon::Clipboard)
            ->table(static fn (Table $t): Table => $t
                ->column(TextColumn::make('code')->label('Mã đơn')->mono()->searchable()->sortable())
                ->column(MoneyColumn::make('total')->label('Tổng')->sortable())
                ->column(
                    BadgeColumn::make('status')
                        ->label('Trạng thái')
                        ->option('new', 'Chờ xử lý', Color::Warning)
                        ->option('paid', 'Đã thanh toán', Color::Success)
                        ->option('cancel', 'Đã huỷ', Color::Danger),
                )
                ->column(DateColumn::make('placed_at')->label('Đặt lúc')->sortable())
                ->viewAction()
                ->editAction()
                ->deleteAction()
                ->defaultSort('placed_at', SortDirection::Desc))
            ->form(static fn (Form $f): Form => $f
                // Không khai báo cột 'customer_id' trong form: máy chủ tự gán theo bản ghi cha.
                ->columns(2)
                ->section(
                    Section::make('Thông tin đơn hàng')
                        ->field(TextInput::make('code')->label('Mã đơn')->required()->mono())
                        ->field(MoneyInput::make('total')->label('Tổng')->required()),
                )),
    ];
}
```

Với quan hệ nhiều-nhiều (`belongs_to_many`), truyền tên method quan hệ trên Eloquent model cha, lớp resource con và tên cột tiêu đề:

```php file="app/Tinoleaf/Admin/Resources/ProductResource.php" check="BelongsToManyRelation,Table,TextColumn,SortDirection"
public static function relations(): array
{
    return [
        BelongsToManyRelation::make('tags', 'tags', TagResource::class, 'name')
            ->title('Nhãn sản phẩm')
            ->table(static fn (Table $t): Table => $t
                ->column(TextColumn::make('name')->label('Tên')->searchable()->sortable())
                ->defaultSort('name', SortDirection::Asc)
                ->emptyState('Sản phẩm chưa có nhãn', 'Gắn nhãn để lọc sản phẩm nhanh hơn.'))
            ->emptyAction('Xem danh sách nhãn', static fn (): string => '/admin/tags')
            ->allowOnView(),
    ];
}
```

| Phương thức | Mặc định | Công dụng |
| --- | --- | --- |
| `->title(string $s)` | `$childResource::$pluralLabel` | Tiêu đề thẻ `Card` hoặc nhãn tab |
| `->icon(Icon $icon)` | `$childResource::$icon` | Biểu tượng hai lớp ở khối khi chưa có dòng nào |
| `->table(Closure $fn)` | `$childResource::table()` | Tuỳ biến cột, bộ lọc, thao tác dòng, `reorderable()` và `beforeReorder()` (cho `has_many`; `belongs_to_many` tự tắt `reorderable`) |
| `->form(Closure $fn)` | `null` | Biểu mẫu hộp thoại tạo/sửa nhanh cho `has_many` (hỗ trợ `visibleWhen`, `disabledWhen` và `Repeater`) |
| `->allowOnView()` | `false` (chỉ đọc) | Cho phép giữ các nút ghi (`create`, `attach`, `detach`, `reorder`) trên trang Xem chi tiết |
| `->hiddenOnEdit()` | `false` | Ẩn quan hệ khỏi trang Sửa, chỉ hiện ở trang Xem; đòi resource cha có `infolist()` |
| `->emptyAction($label, $urlResolver)` | `null` | Gắn nút liên kết ở trạng thái trống với URL tính theo bản ghi cha (`fn (Model $parent): ?string`); đòi bảng có `emptyState()` |

## Quan hệ chỉ ở trang xem (`hiddenOnEdit()`) {#chi-o-trang-xem}

Khi trang sửa cần gọn cho biểu mẫu chính còn danh sách bản ghi con chỉ nên hiện ở trang xem, gọi `->hiddenOnEdit()` trên `HasManyRelation` hoặc `BelongsToManyRelation` (kết hợp `->allowOnView()` nếu vẫn muốn tạo/gắn bản ghi con ngay từ trang xem). `Panel::check()` chặn `hiddenOnEdit()` nếu resource cha không khai báo `infolist()`.

{{php-snippet:customer-orders-view-only}}

## Sắp xếp dòng trong quan hệ `has_many` {#sap-xep-quan-he}

Trong `HasManyRelation`, gọi `->reorderable('sort_order')` (hoặc `'position'`) và tuỳ chọn `->beforeReorder(...)` ngay bên trong `->table(...)`:

{{php-snippet:category-products-reorder}}

- Endpoint: `POST {path}/_relations/{resource}/{key}/{relation}/_reorder` với thân `{"keys": [...]}`.
- `BelongsToManyRelation` tự tắt `reorderable()` kể cả khi kế thừa từ bảng con (`POST .../_reorder` trả `404`).
- Trên trang **Xem chi tiết**, tay nắm sắp xếp bị tắt trừ khi khai `->allowOnView()`.
- Phạm vi kiểm tra là toàn bộ bản ghi con còn sống của bản ghi cha trong `ChildResource::query($user)` (tối đa `200` dòng), yêu cầu `ParentPolicy::update($user, $parent)` và `ChildPolicy::update($user, $child)` cho **mọi** bản ghi trong phạm vi.

## Kiểm tra lúc khởi động (`Panel::check()`) {#kiem-tra-khoi-dong}

1. **Resource con phải đăng ký trong cùng `Panel`:** bảo đảm `ChildResource::query($user)` và `ChildPolicy` luôn canh giữ dữ liệu.
2. **Tên quan hệ là slug duy nhất trên resource cha:** chỉ gồm `a-z`, `0-9`, `-`.
3. **Form `has_many` không được chứa cột `$foreignKey` của cha:** máy chủ tự gán cứng khoá ngoại theo bản ghi cha.
4. **Quan hệ `hiddenOnEdit()` đòi resource cha có `infolist()`.**
5. **Quan hệ `emptyAction()` đòi bảng có `emptyState()` và nhãn dài `1..60` ký tự.**

## Hợp đồng HTTP và phân quyền cha trước, con sau {#hop-dong-http}

Mọi endpoint dưới `{path}/_relations/{resource}/{key}/{relation}/...` kiểm **cha trước, con sau**: `ParentPolicy::viewAny`, nạp cha qua `ParentResource::query($user)` (`404` nếu ngoài phạm vi), `ParentPolicy::view($user, $parent)`, rồi `ChildPolicy::viewAny` và giao với `ChildResource::query($user)`:

| Endpoint | Quyền bổ sung | Phản hồi |
| --- | --- | --- |
| `GET _relations/{res}/{key}/{rel}/_rows` | Cha `view` + con `viewAny` | `200 Rows` (tìm kiếm, sắp xếp, phân trang `10/25/50`) |
| `POST _relations/{res}/{key}/{rel}/_records` | Cha `update` + con `create` (`has_many`) | `201 Saved` |
| `PATCH _relations/{res}/{key}/{rel}/_records/{child_key}` | Cha `update` + con thuộc cha + con `update` | `200 Saved` |
| `DELETE _relations/{res}/{key}/{rel}/_records/{child_key}` | Cha `update` + con thuộc cha + con `delete` | `204` |
| `POST _relations/{res}/{key}/{rel}/_reorder` | Cha `update` + con `viewAny` + con `update` từng dòng (`has_many`) | `204` |
| `GET _relations/{res}/{key}/{rel}/_attach-options?q=` | Cha `update` + con `viewAny` (`belongs_to_many`) | `200 Options` (loại sẵn dòng đã gắn) |
| `POST _relations/{res}/{key}/{rel}/_attach` | Cha `update` + con nằm trong `ChildResource::query($user)` | `200 ActionResult` |
| `POST _relations/{res}/{key}/{rel}/_detach` | Cha `update` (`belongs_to_many`, 1–100 khoá) | `200 ActionResult` |

> [!NOTE]
> Trên trang **Xem chi tiết**, máy chủ ép `can.create = can.attach = can.detach = false` trừ khi khai `->allowOnView()`. Trên trang **Tạo mới**, khối bản ghi liên quan không hiện vì bản ghi cha chưa có khoá chính.

:::cards
- resources/create-and-edit-pages | Trang tạo và sửa | Quản lý biểu mẫu sửa cha và giữ dữ liệu nháp an toàn.
- resources/view-page | Trang xem chi tiết | Xem hồ sơ chỉ đọc kết hợp danh sách bản ghi liên quan bên dưới.
- resources/scoping | Giới hạn phạm vi dòng | Cách `query($user)` của cha và con giao nhau ở mọi truy vấn.
:::
