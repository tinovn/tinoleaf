---
title: Bảng điều khiển và widget
navTitle: Tổng quan
sectionTitle: Bảng điều khiển và widget
description: Đưa các thẻ số liệu KPI, biểu đồ chuỗi thời gian và bảng bản ghi mới nhất lên trang tổng quan Go, phân quyền độc lập và cô lập lỗi từng widget.
order: 70
---

Trang tổng quan tại `{path}` hiển thị các widget đăng ký qua `Panel.Widget(..)` theo thứ tự khai báo. Tinoleaf Go cung cấp ba hàm tạo widget: `tinoleaf.NewStatsWidget` (hàng thẻ chỉ số KPI), `tinoleaf.NewChartWidget` (biểu đồ cột, đường và vùng hero trên `tino-ui`) và `tinoleaf.NewTableWidget` (danh sách bản ghi mới nhất của một resource).

:::preview stats

## Thư viện component Widget {#thu-vien-component}

:::gallery widgets

{{go-snippet:dashboard-widgets}}

## Độ rộng bố cục, phân quyền và cô lập lỗi {#bo-cuc-va-co-lap-loi}

- **Độ rộng (`schema.WidgetSpan`):** gọi `.Span(schema.WidgetSpanFull)` (trọn hàng), `schema.WidgetSpanMain` (hai phần ba chiều ngang) hoặc `schema.WidgetSpanSide` (một phần ba chiều ngang) trên cả ba loại widget. Ghép `NewChartWidget` (`Main`) cạnh `NewTableWidget` (`Side`) sẽ tự xếp hai cột trên màn hình rộng và rớt một cột ở di động.
- **Phân quyền từng widget (`CanView`):** `_schema?page=` ẩn các widget mà người dùng hiện tại không được xem, và `GET {path}/_widgets/{id}` chạy lại đúng `auth.Ability[U]` đó (`403`).
- **Cô lập lỗi độc lập:** mỗi widget nạp dữ liệu qua một request `GET {path}/_widgets/{id}` riêng. Khi một widget trả lỗi, Tinoleaf ghi nhận lỗi một lần (kèm id widget) và trả mã `500` chung không lộ chi tiết SQL, giữ cho các widget còn lại hiển thị bình thường.

> [!NOTE]
> Truy vấn của widget chạy trực tiếp mỗi lần tải trang tổng quan hoặc khi người dùng đổi khoảng thời gian trên `NewChartWidget`; bộ đệm truy vấn nằm trong lộ trình bản tiếp theo.

:::cards
- widgets/stats-widget | Widget số liệu | Tính chỉ số tiền tệ, số lượng, phần trăm kèm chip xu hướng, nhãn màu và múi giờ.
- widgets/chart-widget | Widget biểu đồ | Biểu đồ cột chồng, cột nhóm, đường và vùng hero vẽ thuần `tino-ui`, hỗ trợ đổi khoảng thời gian.
- widgets/table-widget | Widget bảng | Hiển thị 1–100 bản ghi mới nhất của một resource ngay trên bảng điều khiển.
- widgets/dashboard-period | Bộ chọn kỳ tổng quan | Chọn nhanh Hôm nay, 7 ngày, 30 ngày, Quý này hoặc khoảng ngày tuỳ chọn kèm so sánh kỳ trước.
:::
