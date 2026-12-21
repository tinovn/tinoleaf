---
title: Trang xem chi tiết
navTitle: Trang xem chi tiết
description: Bật trang xem bản ghi chỉ đọc {path}/{slug}/{key} bằng Resource::infolist() và Table::viewAction() trong PHP, chiếu đúng trường qua _infolist và kiểm quyền Policy::view.
order: 33.5
---

Trang xem chi tiết (`{path}/{slug}/{key}`) hiển thị hồ sơ chỉ đọc của một bản ghi bằng bố cục `Resource::infolist()`, tách biệt hoàn toàn với biểu mẫu chỉnh sửa `Resource::form()`. Người dùng chỉ có quyền `Policy::view` (không có `Policy::update`) vẫn xem đầy đủ bản ghi mà không thấy bất kỳ ô nhập hay nút sửa nào.

## Bật trang xem trên resource {#bat-trang-xem}

Để mở trang xem cho một resource, khai báo `infolist(Infolist $infolist): Infolist` và gọi `->viewAction()` trên `table()`:

```php file="app/Tinoleaf/Admin/Resources/OrderResource.php" check="Infolist,InfolistSection,TextEntry,MoneyEntry,BadgeEntry,BooleanEntry,DateEntry,Color"
public static function infolist(Infolist $infolist): Infolist
{
    return $infolist
        ->columns(2)
        ->section(
            InfolistSection::make('Thông tin đơn hàng')
                ->columns(2)
                ->entry(TextEntry::make('code')->label('Mã đơn')->mono()->copyable())
                ->entry(TextEntry::make('customer_id')->label('Khách hàng')->relationship(Customer::class, 'name'))
                ->entry(DateEntry::make('placed_at')->label('Đặt lúc'))
                ->entry(TextEntry::make('note')->label('Ghi chú')->placeholder('Không có ghi chú')->columnSpanFull()),
        )
        ->section(
            InfolistSection::make('Thanh toán')
                ->aside()
                ->entry(MoneyEntry::make('total')->label('Tổng tiền'))
                ->entry(
                    BadgeEntry::make('status')
                        ->label('Trạng thái')
                        ->option('new', 'Chờ xử lý', Color::Warning)
                        ->option('paid', 'Đã thanh toán', Color::Success)
                        ->option('cancel', 'Đã huỷ', Color::Danger),
                )
                ->entry(BooleanEntry::make('is_paid')->label('Thanh toán')->trueLabel('Đã thu')->falseLabel('Chưa thu')),
        );
}
```

Trong `Resource::table()`, gọi thêm `->viewAction()`:

```php check="Table"
Table::make()
    // ...
    ->viewAction()
    ->editAction();
```

- Khi `infolist()` trả về rỗng, đường dẫn xem không được bật và bấm vào dòng mở thẳng trang sửa.
- Khi bảng gắn `->viewAction()` mà `infolist()` rỗng, `Panel::check()` dừng khởi động ngay lúc `boot()` kèm hướng dẫn sửa.

## Luồng điều hướng và nút đầu trang {#dieu-huong-va-nut}

- **Từ bảng danh sách:** khi bảng có `viewAction()` và dòng có `_can.view === true`, bấm vào dòng hoặc chọn **Xem** mở `{path}/{slug}/{key}`. Nếu `_can.view` là `false`, bấm dòng rơi về trang sửa khi `_can.update === true`.
- **Trên trang xem:** thanh đầu trang hiện breadcrumb, tiêu đề bản ghi, các `headerActions()` (nếu có), nút **Xoá** (chỉ khi `can.delete === true`) và nút **Sửa** dẫn tới `{path}/{slug}/{key}/edit` (chỉ khi `can.update === true`).
- **Hoàn toàn chỉ đọc:** trang xem không vẽ ô nhập hay thanh lưu biểu mẫu. Nếu resource khai báo `relations()`, bảng bản ghi liên quan hiện bên dưới ở chế độ chỉ đọc (chỉ bật nút ghi khi relation gọi `->allowOnView()`).

## Chiếu dữ liệu chặt chẽ và kiểm quyền {#chieu-du-lieu-va-quyen}

Trang xem dùng hai endpoint JSON riêng để tách bố cục khỏi dữ liệu:

| Endpoint | Quyền kiểm tra | Phản hồi |
| --- | --- | --- |
| `GET {path}/_schema?page={slug}/{key}` | panel + `viewAny` + `query($user)` + `view($record)` | `200 Page` (`kind: "view"`, chứa `infolist` và `can`) |
| `GET {path}/_infolist/{slug}/{key}` | panel + `viewAny` + `query($user)` + `view($record)` | `200 InfolistRecord` (`key`, `data`, `can`) |

1. **Chỉ chiếu đúng mục khai báo trong `infolist()`:** endpoint `_infolist` tách riêng khỏi `_records` nên trường chỉ dùng ở form sửa hay cột nội bộ của Eloquent model không bao giờ lọt sang trang xem.
2. **Tiêu đề quan hệ tôn trọng quyền resource đích:** `TextEntry::make('customer_id')->relationship(Customer::class, 'name')` nạp tiêu đề qua `CustomerPolicy::viewAny($user)` và `CustomerResource::query($user)`; thiếu quyền hoặc không tìm thấy sẽ trả `null` và vẽ `placeholder` hoặc `—`.
3. **Mặc định từ chối:** thiếu `viewAny` hoặc `view` trả `403`; bản ghi ngoài `query($user)` hoặc resource không có `infolist()` trả `404`.

:::cards
- resources/relation-managers | Quản lý bản ghi liên quan | Hiển thị bản ghi `HasManyRelation` và `BelongsToManyRelation` dưới trang xem.
- infolists | Infolist | Tổ chức khối `InfolistSection`, cột phụ `aside()` và 8 loại mục xem chỉ đọc.
- resources/authorization | Phân quyền resource | Cách phối hợp `viewAny`, `view`, `update` và `delete` trên Laravel Policy.
:::
