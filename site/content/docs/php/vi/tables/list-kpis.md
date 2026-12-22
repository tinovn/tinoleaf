---
title: Dải số liệu đầu danh sách
navTitle: Dải số liệu đầu danh sách
groupTitle: Hướng dẫn
description: Khai báo Resource::listKpis() trong PHP để gắn 1–6 chỉ số nghiệp vụ cố định đầu trang danh sách (gộp 1 câu SQL qua loadBatch, bấm lọc theo TableTab) và tối đa 2 biểu đồ chi tiết đóng sẵn.
order: 52.9
---

Trên các danh sách vận hành như đơn hàng, công nợ hoặc kho hàng, `Resource::listKpis()` hiển thị **dải 1–6 chỉ số nghiệp vụ cố định** ngay phía trên bảng dữ liệu, kèm tuỳ chọn **1–2 biểu đồ chi tiết trong khối đóng sẵn**. Khác với [thanh tổng theo lựa chọn](tables/summaries) ở chân bảng (đổi theo bộ lọc và dòng đang tick), dải số đầu danh sách phản ánh số liệu toàn cục của resource trong phạm vi `static::query($user)` của người đang xem và **không gọi lại** khi đổi trang, sắp xếp hay tìm kiếm.

## Khai báo `listKpis()` với 1 câu SQL gộp {#khai-bao}

Ghi đè `public static function listKpis(): ?ListKpis` trên `Resource` (mặc định trả `null`, không đổi JSON khi chưa dùng). Dùng `->loadBatch(..)` để gom tất cả các ô vào **đúng 1 câu SQL tổng hợp** trên `self::query($ctx->user)` (tự loại bản ghi trong thùng rác với model dùng `SoftDeletes`):

{{snippet:order-list-kpis}}

Với các ô tính riêng lẻ, gắn trực tiếp `->load(..)` và ghi chú phụ qua `ListKpiValue::of($value, $note)`:

```php check="ListKpis,ListKpi,ListKpiValue,Icon,Color,make,kpis,number,percent,decimals,icon,color,filterTab,load,chartsLabel,of"
ListKpis::make()
    ->kpis([
        ListKpi::number('pending', 'Chờ xử lý')
            ->icon(Icon::Clock)
            ->color(Color::Warning)
            ->filterTab('pending')
            ->load(static fn (WidgetContext $ctx): ListKpiValue => ListKpiValue::of(
                self::query($ctx->user)->where('status', 'new')->count(),
                'Đơn mới',
            )),
        ListKpi::percent('cancel-rate', 'Tỷ lệ huỷ')
            ->decimals(1)
            ->color(Color::Danger)
            ->load(static fn (): ListKpiValue => ListKpiValue::of(2.5)),
    ])
    ->chartsLabel('Xem biểu đồ đơn hàng');
```

## Lối tắt lọc một chạm và biểu đồ đóng sẵn {#tuong-tac}

- **Bấm ô để lọc bảng:** gắn `->filterTab('pending')` trỏ tới một `TableTab` đã khai trên `table()` (không dùng tab `TableTab::all(...)`). Bấm vào ô sẽ áp `?tab=pending` và đánh dấu ô đang chọn; bấm lại chính ô đó để quay về tab tất cả. Khi lối tắt tương ứng bị ẩn với người đang xem, ô vẫn hiện số nhưng không bấm được.
- **0 lượt gọi mạng thừa khi duyệt bảng:** bộ nhớ đệm ở trình duyệt chỉ gắn theo slug resource nên đổi trang, đổi kích cỡ trang, sắp xếp, tìm kiếm hay bấm lọc **không gọi lại** `GET {path}/_list-kpis/{resource}`; mọi thao tác ghi trên resource tự làm tươi lại dải số.
- **Biểu đồ chi tiết đóng mặc định:** gắn tối đa 2 `ChartWidget` qua `->charts([...])` hoặc `->chart(...)`. Khi khối biểu đồ đóng sẵn, không có request `GET {path}/_widgets/{id}` và không có câu SQL nào chạy cho tới khi người dùng bấm mở.

## Phạm vi dữ liệu, cô lập lỗi và kiểm tra lúc khởi động {#bao-mat}

- **Luôn đi qua `static::query($ctx->user)`:** mọi câu truy vấn trong `loadBatch` và `load` phải bắt đầu từ `self::query($ctx->user)` để hai người dùng khác phạm vi thấy hai bộ số khớp đúng với danh sách của từng người (và tự loại bản ghi đã xoá mềm nhờ `SoftDeletes`).
- **Tự động bọc `canViewAny` cho biểu đồ chi tiết:** ngay cả khi `ChartWidget` trong `ListKpis::charts([...])` không gắn `->canView(..)`, `GET {path}/_widgets/{id}` tự động kiểm `$resourceClass::canViewAny($user)` trước khi xét `?range=` (`403` trước `422`).
- **Cô lập lỗi từng ô và lỗi cả cụm:** ngoại lệ ở một ô, giá trị `NAN`/`INF`, hoặc ngoại lệ từ chính `loadBatch` đều được ghi qua `report()` một lần và trả `200 ListKpisData` với `"error": true`, không bao giờ lộ lỗi SQL ra JSON và không làm hỏng bảng.
- **Kiểm tra lúc khởi động (`Panel::check()`):** báo lỗi ngay nếu khai 0 hoặc > 6 ô KPI, trùng `id`, sai mã tiền ISO 4217 3 chữ in hoa trên `ListKpi::money`, thiếu `load`/`loadBatch`, `filterTab` trỏ tới tab không tồn tại hoặc `isAll`, > 2 biểu đồ, hoặc trùng `id` widget trong panel.

:::cards
- tables/summaries | Thanh tổng theo lựa chọn | Tổng hợp theo bộ lọc hiện tại và các dòng đang tick ở chân bảng.
- tables/shortcuts-and-tabs | Dải lối tắt và góc nhìn đã lưu | Khai báo `TableTab` nối với `->filterTab(..)` trên dải KPI.
- widgets/chart-widget | Biểu đồ (`ChartWidget`) | Cấu hình biểu đồ đường, cột, tròn dùng trong khối chi tiết đóng sẵn.
:::
