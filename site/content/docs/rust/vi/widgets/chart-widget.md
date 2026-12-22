---
title: ChartWidget
navTitle: ChartWidget
groupTitle: Widget
description: Biểu đồ cột chồng, cột nhóm, đường và vùng hero vẽ thuần tino-ui trên trang tổng quan Rust, hỗ trợ đổi khoảng thời gian và múi giờ panel.
order: 73
---

`ChartWidget::make(id, title)` hiển thị biểu đồ dữ liệu trên trang tổng quan mà không cài thêm thư viện biểu đồ ngoài. Renderer dựng trực tiếp năm biến thể (`bar`, `grouped_bar`, `line`, `area_hero`, `donut`) trên `BarChart`, `LineChart`, `AreaChart` và `DonutChart` của `tino-ui`, nạp dữ liệu độc lập qua `GET {path}/_widgets/{id}?range=<key>`, hỗ trợ dò điểm bằng chuột, chạm hoặc bàn phím (`Tab`, `ArrowLeft`, `ArrowRight`, `Home`, `End`) và tuỳ chọn chuyển sang bảng số hoặc tải CSV ngay trên trình duyệt.

:::showcase widget-chart

## Cách dùng {#cach-dung}

{{snippet:chart-widget}}

## Các tuỳ chọn {#tuy-chon}

### `ChartWidget::make` và biến thể hiển thị {#variants}

Khởi tạo widget với `id` chuẩn slug (duy nhất giữa mọi widget trên panel) và tiêu đề không rỗng. Mặc định dùng biểu đồ cột chồng `.bar()`, có thể đổi sang cột nhóm `.grouped_bar()`, biểu đồ đường `.line()`, khối hero nền tối `.area_hero()` hoặc biểu đồ tròn tỷ trọng `.donut()`.

```rust check="ChartWidget,ChartVariant,make,bar,grouped_bar,line,area_hero,donut,subtitle,span,WidgetSpan,Main"
ChartWidget::<User>::make("revenue-chart", "Doanh thu theo ngày")
    .subtitle("Đơn đã thanh toán theo múi giờ cửa hàng")
    .bar()
    .span(WidgetSpan::Main)
```

### Biểu đồ tròn Donut, chế độ Bảng số và tải CSV (`donut`, `table_view`, `csv_download`) {#donut-table-csv}

- `.donut()` vẽ vòng tròn tỷ trọng từ đúng `1` chuỗi số không âm (tối đa `6` lát lớn nhất + tự gom phần dư vào lát `"Khác"`, chú giải luôn kèm giá trị và `%` trên bảng màu độc lập với bộ màu giao diện). Nhiều hơn `1` chuỗi hoặc có số âm sẽ trả lỗi `500` cô lập riêng widget.
- `.table_view(true)` (mặc định tắt) bật thanh gạt `Biểu đồ | Bảng số` ngay đầu thẻ để xem số liệu chính xác dạng bảng mà không gọi lại máy chủ (riêng `donut` có thêm cột `Tỷ trọng`).
- `.csv_download(true)` (mặc định tắt) bật nút `Tải CSV` trên trình duyệt từ dữ liệu đang hiển thị (UTF-8 BOM và tự khử công thức CSV).

```rust check="ChartWidget,make,donut,span,WidgetSpan,Side,number,table_view,csv_download"
ChartWidget::<User>::make("orders-by-status", "Tỷ trọng đơn theo trạng thái")
    .donut()
    .span(WidgetSpan::Side)
    .number()
    .table_view(true)
    .csv_download(true)
```

### Định dạng giá trị (`number`, `money`, `percent`, `currency`) {#format}

Chọn cách định dạng số trong tooltip và trục tung theo ngôn ngữ của panel: `.number()`, `.money("VND")` (mã tiền tệ ISO 4217 ba chữ cái in hoa) hoặc `.percent()`.

```rust check="ChartWidget,ChartValueFormat,make,money,number,percent,currency,format"
ChartWidget::<User>::make("revenue-chart", "Doanh thu theo ngày")
    .money("VND")
    .y_axis(true)
    .highlight_last(true)
    .every(2)
```

### Trục tung, nhấn cột cuối và nhịp nhãn (`y_axis`, `highlight_last`, `every`) {#axis-options}

- `.y_axis(true)` hiện cột trục dọc rút gọn (ví dụ `12 tr`, `8,5 tr`) trên biểu đồ cột.
- `.highlight_last(true)` tô đậm cột cuối bằng màu chính và làm dịu các cột trước.
- `.every(n)` (`1..=31`) hiện nhãn trục ngang cách đều mỗi `n` cột và luôn giữ nhãn cuối.

### Bộ lọc khoảng thời gian (`ranges`, `default_range`) {#ranges}

Khai báo tối đa `6` khoảng thời gian dạng `(key, label)`. Trình duyệt vẽ bộ chọn `Segmented` ở góc phải đầu thẻ và tự gọi lại `GET {path}/_widgets/{id}?range=<key>` khi người dùng chuyển khoảng. `Panel::check` từ chối ngay lúc khởi động nếu số khoảng vượt quá `6`, khoá trùng, sai dạng slug hoặc `default_range` không nằm trong `ranges`.

```rust check="ChartWidget,make,ranges,default_range"
ChartWidget::<User>::make("revenue-chart", "Doanh thu theo ngày")
    .ranges([("7d", "7 ngày"), ("14d", "14 ngày"), ("30d", "30 ngày")])
    .default_range("14d")
```

### Nạp dữ liệu và phân quyền (`load`, `can_view`, `ChartData`, `ChartSeries`) {#load-and-auth}

Closure trong `.load(..)` nhận `WidgetContext<U>` gồm người dùng đang đăng nhập (`ctx.user`), múi giờ IANA của panel (`ctx.timezone()`) và khoảng thời gian đã kiểm danh sách trắng (`ctx.range()`). Dữ liệu trả về qua `ChartData` và `ChartSeries` luôn được kiểm trước khi phát JSON:

- Tối đa `366` nhãn và tối đa `8` chuỗi (`area_hero` chỉ cho phép tối đa `1` chuỗi).
- Độ dài `values` của mỗi chuỗi phải bằng đúng số lượng `labels`.
- Mọi giá trị phải là số hữu hạn (`NaN` hoặc vô cực khiến riêng widget trả `500` cô lập).

```rust check="ChartWidget,ChartData,ChartSeries,Color,make,can_view,load,new,summary,delta,delta_tone,series,color,Success"
ChartWidget::<User>::make("revenue-chart", "Doanh thu theo ngày")
    .can_view(OrderResource::can_view_any)
    .load(|ctx| async move {
        let _tz = ctx.timezone();
        let _range = ctx.range();
        Ok(ChartData::new(["14/12", "15/12"])
            .summary("1.200.000 đ")
            .delta("+14,2%")
            .delta_tone(Color::Success)
            .series(ChartSeries::new("Doanh thu", [600_000_i64, 600_000_i64]).color(Color::Success)))
    })
```

> [!WARNING]
> Luôn giới hạn quyền hiển thị bằng `.can_view(..)` và truy vấn thông qua `MyResource::query(&ctx.user)` giống như `StatsWidget`. Khi gom dữ liệu theo ngày, hãy tính ranh giới `[00:00 địa phương, …)` theo `ctx.timezone()` để tránh lệch ngày quanh nửa đêm UTC.

## Kiểm thử {#kiem-thu}

Có thể gọi trực tiếp `ChartWidget::data(&ctx, range)` trong unit test để kiểm tra logic gom ngày theo múi giờ và kiểm tra endpoint HTTP qua ứng dụng test:

```rust check="WidgetContext,ChartWidget,data,new"
let ctx = WidgetContext::new(user, "Asia/Ho_Chi_Minh");
let payload = chart.data(ctx, Some("7d")).await?;
```

:::cards
- widgets/dashboard-period | Bộ chọn kỳ tổng quan | Đồng bộ biểu đồ theo kỳ toàn trang và ưu tiên `?range=` cục bộ khi người dùng chuyển trên thẻ.
- widgets/stats-widget | StatsWidget | Ghép hàng thẻ số liệu KPI phía trên biểu đồ.
- widgets/table-widget | TableWidget | Bảng bản ghi mới nhất: nhiều cột thì để cả hàng; chỉ bảng ít cột mới ghép `span: Side` cạnh biểu đồ `span: Main`.
:::
