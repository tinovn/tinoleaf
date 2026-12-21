---
title: Infolist
navTitle: Tổng quan
sectionTitle: Infolist
description: Khai báo bố cục xem chi tiết chỉ đọc trong PHP bằng Infolist, InfolistSection, cột phụ aside và tám builder Entry trong Tinoleaf\Infolists.
order: 55
---

`Resource::infolist(Infolist $infolist)` trả về `Infolist` mô tả các thẻ thông tin cùng mục hiển thị chỉ đọc trên trang xem bản ghi `{path}/{slug}/{key}`. Tương tự `Table` và `Form`, mọi mục đều khai báo tên cột dạng chuỗi (`TextEntry::make('code')`, `MoneyEntry::make('total')`), được `Panel::check()` kiểm cấu trúc lúc khởi động và `php artisan tinoleaf:check` đối chiếu với bảng thật.

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/OrderResource.php" check="Infolist,InfolistSection,TextEntry,BadgeEntry,DateEntry,NumberEntry,MoneyEntry,Color"
use App\Models\Customer;
use Tinoleaf\Infolists\Entries\BadgeEntry;
use Tinoleaf\Infolists\Entries\DateEntry;
use Tinoleaf\Infolists\Entries\MoneyEntry;
use Tinoleaf\Infolists\Entries\NumberEntry;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Infolists\InfolistSection;
use Tinoleaf\Schema\Color;

public static function infolist(Infolist $infolist): Infolist
{
    return $infolist
        ->columns(2)
        ->section(
            InfolistSection::make('Thông tin đơn hàng')
                ->columns(2)
                ->entry(TextEntry::make('code')->label('Mã đơn')->mono()->copyable())
                ->entry(
                    TextEntry::make('customer_id')
                        ->label('Khách hàng')
                        ->relationship(Customer::class, 'name')
                        ->placeholder('Khách vãng lai')
                )
                ->entry(
                    BadgeEntry::make('status')
                        ->label('Trạng thái')
                        ->option('new', 'Chờ xử lý', Color::Warning)
                        ->option('ship', 'Đang giao', Color::Info)
                        ->option('paid', 'Hoàn tất', Color::Success)
                        ->option('cancel', 'Đã huỷ', Color::Danger)
                )
                ->entry(DateEntry::make('placed_at')->label('Đặt lúc'))
                ->entry(
                    TextEntry::make('note')
                        ->label('Ghi chú')
                        ->placeholder('Không có')
                        ->columnSpanFull()
                )
        )
        ->section(
            InfolistSection::make('Giá trị đơn')
                ->aside()
                ->entry(NumberEntry::make('items_count')->label('Số món')->suffix('món'))
                ->entry(MoneyEntry::make('total')->label('Tổng cộng'))
        );
}
```

## Thư viện component Infolist {#thu-vien-component}

:::gallery infolists

## Các phương thức trên `Infolist` {#phuong-thuc-infolist}

| Phương thức | Công dụng |
| --- | --- |
| `Infolist::make()` | Khởi tạo infolist trống một cột |
| `->columns($n)` | Số cột mục mặc định trong mỗi section chính (`1`, `2` hoặc `3`; mặc định `1`) |
| `->section($s)` / `->sections([...])` | Thêm một hoặc nhiều thẻ `InfolistSection` dựng bằng `InfolistSection::make('...')` |
| `->entry($e)` / `->entries([...])` | Thêm nhanh mục vào cuối section không tiêu đề gần nhất (hoặc tạo section không tiêu đề mới) |
| `->isEmpty()` | Trả về `true` khi infolist chưa khai báo mục nào |

## Tổ chức thẻ với `InfolistSection` {#infolist-section}

`InfolistSection::make` gom các mục thành từng thẻ sạch theo mẫu trang chi tiết:

- **Cột chính và cột phụ `->aside()`:** khi có cả section chính và ít nhất một section `->aside()`, giao diện tự chia hai cột chính/phụ và tự xếp dọc trên màn hình hẹp.
- **Danh sách cặp nhãn/giá trị hoặc lưới 2–3 cột:** section `1` cột (và mặc định của `->aside()`) vẽ từng dòng nhãn–giá trị có đường kẻ phân cách; section `2` hoặc `3` cột vẽ lưới nhiều cột và tôn trọng `->columnSpanFull()` trên từng mục.

```php check="Infolist,InfolistSection,TextEntry,MoneyEntry,columns,section,description,aside,entry,label,mono,copyable,columnSpanFull"
Infolist::make()
    ->columns(2)
    ->section(
        InfolistSection::make('Thông tin đơn hàng')
            ->description('Dữ liệu chỉ đọc của đơn hàng.')
            ->entry(TextEntry::make('code')->label('Mã đơn')->mono()->copyable())
            ->entry(TextEntry::make('note')->label('Ghi chú')->columnSpanFull())
    )
    ->section(
        InfolistSection::make('Giá trị đơn')
            ->aside()
            ->entry(MoneyEntry::make('total')->label('Tổng tiền'))
    );
```

| Phương thức trên `InfolistSection` | Công dụng |
| --- | --- |
| `InfolistSection::make($title)` | Tạo section có tiêu đề thẻ (truyền `''` nếu không hiện tiêu đề) |
| `->description($text)` | Dòng mô tả phụ nằm dưới tiêu đề thẻ |
| `->aside()` | Đưa thẻ sang cột phụ hẹp bên phải |
| `->columns($n)` | Ghi đè số cột (`1`, `2` hoặc `3`) riêng cho section này |
| `->entry($e)` / `->entries([...])` | Thêm một trong tám loại `Entry` (`TextEntry`, `NumberEntry`, `MoneyEntry`, `BadgeEntry`, `BooleanEntry`, `DateEntry`, `ImageEntry`, `JsonEntry`) theo thứ tự khai báo |

## Kiểm tra lúc khởi động (`Panel::check`) {#kiem-tra-khoi-dong}

Khi khởi động panel, `Panel::check()` tự động kiểm chứng hai quy tắc cho infolist:

1. Mọi `TextEntry::make(..)->relationship(..)` phải trỏ tới một model đã đăng ký `Resource` trong cùng panel.
2. Resource gọi `->viewAction()` trên `Table` bắt buộc khai báo `infolist()` có ít nhất một mục; ngược lại `Panel::check()` ném ngoại lệ ngay lúc khởi động.

:::cards
- resources/view-page | Trang xem chi tiết | Đường dẫn `{path}/{slug}/{key}`, `viewAction()`, endpoint `_infolist` và kiểm quyền `Policy::view`.
- infolists/text-entry | TextEntry | Mục văn bản hỗ trợ chữ đơn cách, nút sao chép, giữ chỗ và quan hệ `belongs_to`.
- infolists/badge-entry | BadgeEntry | Mục nhãn trạng thái ánh xạ giá trị sang năm màu ngữ nghĩa.
- infolists/image-entry | ImageEntry | Mục xem ảnh hoặc lưới ảnh cùng nguồn kèm hộp thoại phóng to.
- forms/json-input | JsonInput & JsonEntry | Nhập và xem dữ liệu JSON định dạng 2 dấu cách trên form và infolist.
- resources/authorization | Phân quyền resource | Phối hợp `viewAny`, `view`, `update` và `delete` trên Laravel Policy.
:::
