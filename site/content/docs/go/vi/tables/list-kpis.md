---
title: Dải số liệu đầu danh sách
navTitle: Dải số liệu đầu danh sách
groupTitle: Hướng dẫn
description: Khai báo Resource.ListKPIs trong Go để gắn 1–6 chỉ số nghiệp vụ cố định đầu trang danh sách (gộp 1 câu SQL qua LoadBatch, bấm lọc theo TableTab) và tối đa 2 biểu đồ chi tiết đóng sẵn.
order: 52.9
---

Trên các danh sách vận hành như đơn hàng, công nợ hoặc kho hàng, `Resource.ListKPIs` hiển thị **dải 1–6 chỉ số nghiệp vụ cố định** ngay phía trên bảng dữ liệu, kèm tuỳ chọn **1–2 biểu đồ chi tiết trong khối đóng sẵn**. Khác với [thanh tổng theo lựa chọn](tables/summaries) ở chân bảng (đổi theo bộ lọc và dòng đang chọn), dải số đầu danh sách giữ số liệu nghiệp vụ cố định trong phạm vi `Query(ctx, user)` của người đang xem và **không gọi lại** khi chuyển trang, sắp xếp hay tìm kiếm.

## Khai báo `ListKPIs` với 1 câu SQL gộp {#khai-bao}

Gán hàm `ListKPIs: func() *tinoleaf.ListKPIs[User]` trên `Resource` (mặc định `nil`, không đổi JSON khi chưa bật). Khuyến nghị dùng `.LoadBatch(..)` để gom tất cả các ô vào **đúng 1 câu SQL tổng hợp** trên `Query(ctx, w.User)`:

{{snippet:order-list-kpis}}

Với từng ô đơn lẻ, có thể gắn trực tiếp `.Load(..)` và ghi chú phụ `.WithNote(..)`:

```go check="NewListKPIs,NewNumberKPI,NewMoneyKPI,NewPercentKPI,KPIVal,WithNote,Decimals,Icon,Color,FilterTab,Load,ChartsLabel"
tinoleaf.NewListKPIs[models.User]().
	KPI(
		tinoleaf.NewNumberKPI[models.User]("pending", "Chờ xử lý").
			Icon(schema.IconClock).
			Color(schema.ColorWarning).
			FilterTab("pending").
			Load(func(ctx context.Context, w tinoleaf.WidgetContext[models.User]) (tinoleaf.ListKPIValue, error) {
				cnt, err := model.Query[models.Order]().WhereEq("status", models.OrderStatusNew).Count(ctx)
				return tinoleaf.KPIVal(float64(cnt)).WithNote("Đơn mới"), err
			}),
		tinoleaf.NewPercentKPI[models.User]("cancel-rate", "Tỷ lệ huỷ").
			Decimals(1).
			Color(schema.ColorDanger).
			Load(func(context.Context, tinoleaf.WidgetContext[models.User]) (tinoleaf.ListKPIValue, error) {
				return tinoleaf.KPIVal(2.5), nil
			}),
	).
	ChartsLabel("Xem biểu đồ đơn hàng")
```

## Lối tắt lọc một chạm và biểu đồ đóng sẵn {#tuong-tac}

- **Bấm ô để lọc bảng:** gắn `.FilterTab("pending")` trỏ tới một `TableTab` đã khai trên `Table` (không dùng tab `IsAll`). Bấm vào ô sẽ áp `?tab=pending` và đánh dấu ô đang bật; bấm lại chính ô đó để quay về tab tất cả. Khi lối tắt tương ứng bị ẩn với người đang xem, ô vẫn hiện số nhưng không bấm được.
- **0 lượt gọi mạng thừa khi duyệt bảng:** bộ nhớ đệm ở trình duyệt chỉ gắn theo slug resource nên đổi trang, sắp xếp, tìm kiếm hay bấm lọc **không gọi lại** `GET {path}/_list-kpis/{resource}`; mọi thao tác tạo, sửa, xoá hay chạy hành động tự làm tươi dải số.
- **Biểu đồ chi tiết đóng mặc định:** gắn tối đa 2 `*ChartWidget[U]` bằng `.Chart(..)`. Khi khối biểu đồ đang đóng, không có request `GET {path}/_widgets/{id}` và không có câu SQL nào chạy cho tới khi người dùng bấm mở.

## Phạm vi dữ liệu, cô lập lỗi và kiểm tra lúc khởi động {#bao-mat}

- **Luôn đi qua `Query(ctx, w.User)`:** mọi câu truy vấn trong `LoadBatch` và `Load` phải xây từ `Query(ctx, w.User)` (thêm `.WhereNull("deleted_at")` với model có xoá mềm) để hai người dùng khác phạm vi thấy đúng hai bộ số khớp danh sách của từng người.
- **Tự động bọc `CanViewAny` cho biểu đồ chi tiết:** ngay cả khi `ChartWidget` trong `ListKPIs.Chart(..)` không gắn `.CanView(..)`, `GET {path}/_widgets/{id}` tự kiểm `Resource.CanViewAny` trước khi xét `?range=` (`403` trước `422`).
- **Cô lập lỗi từng ô và lỗi cả cụm:** lỗi ở một ô, giá trị `NaN`/`±Inf`, hay lỗi từ chính `LoadBatch` đều được ghi qua `laravel.Report` một lần và trả `200 ListKPIsData` với `"error": true`, không bao giờ lộ lỗi SQL ra JSON và không làm hỏng bảng.
- **Kiểm tra lúc khởi động:** ứng dụng dừng ngay nếu khai 0 hoặc > 6 ô KPI, trùng `id`, sai mã tiền tệ ISO 4217 trên `NewMoneyKPI`, thiếu `Load`/`LoadBatch`, `FilterTab` trỏ tới tab không tồn tại hoặc `IsAll`, > 2 biểu đồ, hoặc trùng `id` widget trên toàn panel.

:::cards
- tables/summaries | Thanh tổng theo lựa chọn | Tổng hợp theo bộ lọc hiện tại và các dòng đang tick ở chân bảng.
- tables/shortcuts-and-tabs | Dải lối tắt và góc nhìn đã lưu | Khai báo `TableTab` nối với `.FilterTab(..)` trên dải KPI.
- widgets/chart-widget | Biểu đồ (`ChartWidget`) | Cấu hình biểu đồ đường, cột, tròn dùng trong khối chi tiết đóng sẵn.
:::
