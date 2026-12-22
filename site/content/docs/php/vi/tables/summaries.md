---
title: Thanh tổng theo lựa chọn
navTitle: Thanh tổng theo lựa chọn
groupTitle: Hướng dẫn
description: Gắn ->sum(), ->avg(), ->min() và ->max() lên MoneyColumn và NumberColumn trong PHP để tổng hợp trên đúng phạm vi truy vấn đang lọc và đối soát tức thì theo các dòng được đánh dấu kiểu Excel.
order: 52.8
---

Trên các bảng số liệu như đơn hàng, công nợ hoặc tồn kho, Tinoleaf hiển thị một **thanh tổng hợp một dòng** ngay ở chân thẻ bảng, phía trên thanh phân trang (`aria-live="polite"`). Khi chưa đánh dấu dòng nào, thanh hiển thị các chỉ số `Rows.summaries` do máy chủ gộp trên **toàn bộ truy vấn đã lọc** của người đang xem; ngay khi nhân viên tick chọn 2–3 dòng để đối soát nhanh kiểu bảng tính Excel, thanh đổi tức thì trên trình duyệt (không gọi mạng) sang tổng hợp của đúng các dòng đang chọn.

:::showcase table-summaries

## Khai báo phép tổng hợp trên `MoneyColumn` và `NumberColumn` {#khai-bao}

Chỉ hai cột kiểu số — `MoneyColumn` và `NumberColumn` — mới có các phương thức `->sum()`, `->avg()`, `->min()`, `->max()` và `->summarize([...])`. Thứ tự khai báo quyết định thứ tự hiển thị trên thanh chân bảng và tự loại trùng nếu gọi lặp:

{{php-snippet:order-column-summaries}}

Có thể kết hợp nhiều cột tổng hợp trên cùng một bảng (ví dụ trung bình giá bán và tổng số lượng tồn kho trên `ProductResource`), hoặc truyền danh sách `SummaryKind` tường minh qua `->summarize(..)`:

```php check="Table,MoneyColumn,NumberColumn,SummaryKind,column,label,suffix,sortable,avg,min,max,summarize,Sum,Avg"
use Tinoleaf\Schema\SummaryKind;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Table;

Table::make()
    ->column(
        MoneyColumn::make('price')
            ->label('Giá bán')
            ->sortable()
            ->avg()
            ->min()
            ->max(),
    )
    ->column(
        NumberColumn::make('stock')
            ->label('Tồn kho')
            ->suffix('cái')
            ->sortable()
            ->summarize([SummaryKind::Sum, SummaryKind::Avg]),
    );
```

Bảng khai ít nhất một cột tổng hợp nhưng **không khai hành động hàng loạt** (`bulkActions` và `exportCsv` đều trống, như bảng Đơn hàng) vẫn tự bật hộp kiểm chọn dòng để nhân viên đối soát nhanh mà không hiện thanh thao tác hàng loạt rỗng ở đầu bảng.

## Hai chế độ hoạt động: toàn truy vấn và dòng đang chọn {#hai-che-do}

- **Chưa chọn dòng nào (`selected.size === 0`):** bộ hiển thị đọc `Rows.summaries` từ phản hồi của `GET {path}/_rows/{resource}`, `GET {path}/_relations/{resource}/{key}/{relation}/_rows` hoặc `GET {path}/_pages/{page}/_tables/{block}`. Giá trị không đổi khi chuyển giữa trang 1 và trang 2 của cùng một bộ lọc, nhưng tự động thu hẹp theo `?tab=`, `?q=`, `?filter[...]`, `?rules=` và chế độ thùng rác `?trashed=`.
- **Đã chọn từ 1 dòng trở lên (`selected.size > 0`):** bộ hiển thị tính trực tiếp `Tổng`, `Trung bình`, `Thấp nhất` và `Cao nhất` trên các dòng đã tick của trang hiện tại với **0 lượt gọi mạng**. Những ô có giá trị `null` được bỏ qua khỏi mẫu số của `Trung bình` (không bao giờ chia sai hay sinh `NaN`). Nút **Xem tổng toàn bảng** chuyển thanh sang số liệu toàn truy vấn mà không bỏ chọn dòng hay ảnh hưởng thanh thao tác hàng loạt, đồng thời đổi thành **Xem tổng đã chọn** để quay lại (tick hoặc bỏ tick thêm dòng sẽ tự về chế độ đã chọn).
- **Bảng rỗng (`total == 0`):** máy chủ bỏ hoàn toàn khoá `summaries` khỏi JSON (không bao giờ phát số `0` giả khi chưa có đơn hàng khớp điều kiện) và bộ hiển thị ẩn thanh tổng hợp cùng thanh phân trang.

## Bảo mật phạm vi dữ liệu và kiểm tra lúc khởi động {#bao-mat}

- **Đúng một câu SQL tổng hợp trên truy vấn đã khoá phạm vi:** máy chủ nhân bản truy vấn Eloquent đã lọc trước phân trang (bao gồm `Resource::query($user)` của người đang xem, điều kiện xoá mềm, khoá ngoại của bảng quan hệ hoặc `PageTable::narrow(..)`, cùng `?tab=`, `?q=`, `?filter[...]` và `?rules=`) và bọc vào một truy vấn con dẫn xuất `fromSub(..., '_tl_sum')`. Không có bất kỳ đường nào cộng nhầm bản ghi ngoài phạm vi chi nhánh, bản ghi đã xoá mềm khi đang xem danh sách sống, hay bản ghi của cha khác.
- **Danh sách trắng hoàn toàn từ máy chủ:** client không thể yêu cầu cột hay phép tính qua tham số URL. Tên cột trong biểu thức `SUM` / `AVG` / `MIN` / `MAX` chỉ lấy từ khai báo đã kiểm lúc khởi động, thoát định danh qua `Grammar::wrap` và mọi giá trị lọc đều truyền qua tham số bind.
- **Chặn cột nhạy cảm, cột không phải số và sai ngữ cảnh:** `Panel::check()` ném `PanelConfigurationException` ngay lúc `boot()` nếu khai tổng hợp trên khoá chính, khoá ngoại `*_id`, cột quan hệ `->belongsTo(..)`, thuộc tính ẩn trong `$hidden`, cột nằm trong `Resource::sensitiveFields()` (bao gồm cả số dư ví hoặc lương nội bộ như `balance`, `credit`, `salary`), cột có `$casts` hoặc trường `Resource::form()` không phải kiểu số, hoặc cột của `TableWidget`. Lệnh `php artisan tinoleaf:check` kiểm thêm kiểu cột thực tế trên CSDL trực tiếp qua `Schema::getColumns`.
- **Chuẩn hoá kiểu số trên 3 hệ quản trị CSDL:** MySQL và PostgreSQL trả `SUM(BIGINT)` và `AVG(...)` dưới dạng chuỗi `DECIMAL`; `RowProjector::summarize` chuyển đổi và chuẩn hoá về số JSON đồng nhất trên cả SQLite, PostgreSQL 18 và MySQL 8.4.

## Kiểm thử {#kiem-thu}

```php check="Json,Rows"
$p1 = Json::decode(
    Rows::class,
    $this->actingAs($admin)->getJson('/admin/_rows/orders?per_page=10&page=1')->assertOk()->getContent(),
);
$p2 = Json::decode(
    Rows::class,
    $this->actingAs($admin)->getJson('/admin/_rows/orders?per_page=10&page=2')->assertOk()->getContent(),
);
```

:::cards
- tables/money-column | MoneyColumn | Định dạng tiền tệ số nguyên VND và ISO 4217 trên cột và thanh tổng hợp.
- tables/number-column | NumberColumn | Cột số căn phải `tabular-nums` có chữ số lẻ và đơn vị đo.
- tables/shortcuts-and-tabs | Dải lối tắt và góc nhìn đã lưu | Kết hợp tab lọc nhanh với thanh tổng tự động thu hẹp theo từng lối tắt.
:::
