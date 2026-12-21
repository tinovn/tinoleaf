---
title: Bảng điều khiển và widget
navTitle: Tổng quan
sectionTitle: Bảng điều khiển và widget
description: Đưa các thẻ số liệu KPI, biểu đồ chuỗi thời gian và bảng bản ghi mới nhất lên trang tổng quan Rust, phân quyền độc lập và cô lập lỗi từng widget.
order: 70
---

Trang tổng quan tại `{path}` hiển thị các widget đăng ký qua `Panel::widget(..)` theo đúng thứ tự khai báo. Tinoleaf cung cấp ba builder widget: `StatsWidget` (hàng thẻ số liệu KPI), `ChartWidget` (biểu đồ cột, đường, vùng hero trên `tino-ui`) và `TableWidget` (danh sách bản ghi mới nhất của một resource).

:::preview stats

## Thư viện component Widget {#thu-vien-component}

:::gallery widgets

{{snippet:dashboard-widgets}}

## Độ rộng bố cục, phân quyền và cô lập lỗi {#bo-cuc-va-co-lap-loi}

- **Độ rộng (`WidgetSpan`):** gọi `.span(WidgetSpan::Full)` (trọn hàng), `WidgetSpan::Main` (hai phần ba chiều ngang) hoặc `WidgetSpan::Side` (một phần ba chiều ngang) trên cả ba loại widget. Ghép `ChartWidget` (`Main`) cạnh `TableWidget` (`Side`) sẽ tự xếp hai cột trên màn hình rộng và rớt một cột ở thiết bị di động.
- **Phân quyền từng widget (`can_view`):** `_schema?page=` chỉ trả về danh sách widget mà người dùng hiện tại được xem, và `GET {path}/_widgets/{id}` kiểm tra lại đúng điều kiện đó (`403`).
- **Cô lập lỗi độc lập:** mỗi widget được nạp qua một request `GET {path}/_widgets/{id}` riêng. Khi một widget gặp lỗi 5xx, Tinoleaf gửi lỗi gốc (kèm id widget) qua `laravel::report` đúng một lần và trả mã `500` chung không chứa chi tiết SQL, nhờ đó các widget còn lại trên trang vẫn hiển thị bình thường.

> [!NOTE]
> Truy vấn của widget chạy trực tiếp mỗi lần mở trang tổng quan hoặc khi người dùng đổi khoảng thời gian trên `ChartWidget`; bộ đệm truy vấn widget nằm trong lộ trình bản tiếp theo.

:::cards
- widgets/stats-widget | Widget số liệu | Tính số liệu tiền tệ, số lượng, phần trăm kèm chip xu hướng, nhãn màu và múi giờ.
- widgets/chart-widget | Widget biểu đồ | Biểu đồ cột chồng, cột nhóm, đường và vùng hero vẽ thuần `tino-ui`, hỗ trợ đổi khoảng thời gian.
- widgets/table-widget | Widget bảng | Hiển thị 1–100 bản ghi mới nhất của một resource ngay trên bảng điều khiển.
- widgets/dashboard-period | Bộ chọn kỳ tổng quan | Chọn nhanh Hôm nay, 7 ngày, 30 ngày, Quý này hoặc khoảng ngày tuỳ chọn kèm so sánh kỳ trước.
:::
