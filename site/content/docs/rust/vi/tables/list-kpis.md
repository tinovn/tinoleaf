---
title: Dải số liệu đầu danh sách
navTitle: Dải số liệu đầu danh sách
groupTitle: Hướng dẫn
description: Khai báo Resource::list_kpis() trong Rust để gắn 1–6 chỉ số nghiệp vụ cố định ngay đầu trang danh sách (gộp 1 câu SQL qua load_batch, bấm lọc nhanh theo TableTab) và tối đa 2 biểu đồ chi tiết đóng sẵn.
order: 52.9
---

Trên các danh sách vận hành như đơn hàng, công nợ hoặc kho hàng, `Resource::list_kpis()` cho phép hiển thị **dải 1–6 chỉ số nghiệp vụ cố định** ngay phía trên bảng dữ liệu, kèm tuỳ chọn **1–2 biểu đồ chi tiết đặt trong khối đóng sẵn**. Tính năng này tách bạch hoàn toàn với [thanh tổng theo lựa chọn](tables/summaries) ở chân bảng: thanh tổng thay đổi theo bộ lọc và dòng đang tick, còn dải số đầu danh sách phản ánh tình trạng toàn cục của resource trong phạm vi `Self::query(user)` của người đang xem và **không chạy lại** khi chuyển trang, sắp xếp hay tìm kiếm.

## Khai báo `list_kpis()` với 1 câu SQL gộp {#khai-bao}

Ghi đè `fn list_kpis() -> Option<ListKpis<Self::User>>` trên `Resource` (mặc định trả `None`, không đổi một byte JSON nào cho các resource không dùng). Dùng `.load_batch(..)` để gộp toàn bộ các ô vào **đúng 1 câu SQL tổng hợp** trên `Self::query(&ctx.user)`:

{{snippet:order-list-kpis}}

Khi chỉ cần tính độc lập 1–2 ô đơn giản, mỗi ô `ListKpi` có thể gắn trực tiếp `.load(..)` và ghi chú phụ `.note(..)`:

```rust check="ListKpis,ListKpi,ListKpiValue,Icon,Color,new,kpi,number,money,percent,decimals,icon,color,filter_tab,load,note,charts_label"
ListKpis::new()
    .kpi(
        ListKpi::number("pending", "Chờ xử lý")
            .icon(Icon::Clock)
            .color(Color::Warning)
            .filter_tab("pending")
            .load(|ctx| async move {
                let count = OrderResource::query(&ctx.user)
                    .filter(Order::status.eq(OrderStatus::New))
                    .count()
                    .await?;
                Ok(ListKpiValue::new(count).note("Đơn mới"))
            }),
    )
    .kpi(
        ListKpi::percent("cancel-rate", "Tỷ lệ huỷ")
            .decimals(1)
            .color(Color::Danger)
            .load(|_ctx| async { Ok(ListKpiValue::new(2.5)) }),
    )
    .charts_label("Xem biểu đồ đơn hàng")
```

## Lối tắt lọc một chạm và biểu đồ đóng sẵn {#tuong-tac}

- **Bấm ô để lọc bảng:** gắn `.filter_tab("pending")` trỏ tới một `TableTab` đã khai trên `Self::table()` (không được trỏ vào tab `is_all`). Bấm ô sẽ chuyển bảng sang `?tab=pending` và đánh dấu ô đang bật; bấm lại chính ô đó sẽ bỏ lọc quay về tab tất cả. Nếu lối tắt tương ứng bị ẩn với người đang xem, ô vẫn hiện số nhưng không bấm được.
- **0 gọi mạng thừa khi duyệt bảng:** trình duyệt lưu bộ đệm dải số theo khoá resource nên đổi trang, đổi số dòng, sắp xếp, tìm kiếm hay bấm lọc **không gọi lại** `GET {path}/_list-kpis/{resource}`. Mọi thao tác tạo, sửa, xoá, hành động tuỳ chỉnh hoặc sửa ô trực tiếp tự làm tươi lại dải số.
- **Biểu đồ chi tiết đóng mặc định:** gắn tối đa 2 `ChartWidget` bằng `.chart(..)`. Khi trang danh sách mới mở, khối biểu đồ đóng kín — không gắn DOM biểu đồ, không gọi `GET {path}/_widgets/{id}` và không chạy câu SQL nào cho tới khi người dùng bấm mở.

## Phạm vi dữ liệu, cô lập lỗi và kiểm tra lúc khởi động {#bao-mat}

- **Luôn đi qua `Self::query(&ctx.user)`:** mọi truy vấn trong `load_batch` và `load` phải bắt đầu từ `Self::query(&ctx.user)` (và lọc thêm `deleted_at.is_null()` với resource có xoá mềm) để mỗi người dùng chỉ thấy số liệu khớp với danh sách của riêng mình.
- **Tự động bọc `can_view_any` cho biểu đồ chi tiết:** ngay cả khi `ChartWidget` gắn trong `ListKpis::chart(..)` không tự gọi `.can_view(..)`, `GET {path}/_widgets/{id}` vẫn tự kiểm `Self::can_view_any(user)` trước khi xét `?range=` (`403` trước `422`).
- **Cô lập lỗi từng ô và lỗi cả cụm:** nếu một ô trả `Err` hoặc số `NaN`/`Infinity`, hay chính hàm `load_batch` gặp lỗi CSDL, máy chủ ghi log qua `laravel::report` một lần và vẫn trả `200 ListKpisData` với `"error": true` cho các ô lỗi, tuyệt đối không lộ chuỗi lỗi SQL và không làm hỏng bảng danh sách.
- **Kiểm tra lúc khởi động (`Panel::check`):** dừng ứng dụng ngay nếu khai 0 hoặc > 6 ô KPI, trùng `id`, thiếu mã tiền ISO 4217 3 chữ in hoa trên `ListKpi::money`, thiếu loader, trỏ `filter_tab` tới tab không tồn tại hoặc `is_all`, gắn > 2 biểu đồ, hoặc trùng `id` biểu đồ với bất kỳ widget nào khác trong panel.

:::cards
- tables/summaries | Thanh tổng theo lựa chọn | Tổng hợp theo bộ lọc hiện tại và các dòng đang tick ở chân bảng.
- tables/shortcuts-and-tabs | Dải lối tắt và góc nhìn đã lưu | Khai báo `TableTab` để nối với `.filter_tab(..)` trên dải KPI.
- widgets/chart-widget | Biểu đồ (`ChartWidget`) | Cấu hình biểu đồ đường, cột, tròn dùng trong khối chi tiết đóng sẵn.
:::
