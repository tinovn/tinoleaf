---
title: Thanh tổng theo lựa chọn
navTitle: Thanh tổng theo lựa chọn
groupTitle: Hướng dẫn
description: Gắn .Sum(), .Avg(), .Min() và .Max() lên MoneyColumn và NumberColumn trong Go để tổng hợp trên đúng phạm vi truy vấn đang lọc và đối soát tức thì theo các dòng được đánh dấu kiểu Excel.
order: 52.8
---

Trên các bảng số liệu như đơn hàng, công nợ hoặc tồn kho, Tinoleaf hiển thị một **thanh tổng hợp một dòng** ngay ở chân thẻ bảng, phía trên thanh phân trang (`aria-live="polite"`). Khi chưa đánh dấu dòng nào, thanh hiển thị các chỉ số `Rows.summaries` do máy chủ gộp trên **toàn bộ truy vấn đã lọc** của người đang xem; ngay khi nhân viên tick chọn 2–3 dòng để đối soát nhanh kiểu bảng tính Excel, thanh đổi tức thì trên trình duyệt (không gọi mạng) sang tổng hợp của đúng các dòng đang chọn.

:::showcase table-summaries

## Khai báo phép tổng hợp trên `MoneyColumn` và `NumberColumn` {#khai-bao}

Chỉ hai cột kiểu số — `NewMoneyColumn` (`IntegerValue`) và `NewNumberColumn` (`NumberValue`) — mới có các phương thức `.Sum()`, `.Avg()`, `.Min()`, `.Max()` và `.Summarize(kinds...)`. Thứ tự khai báo quyết định thứ tự hiển thị trên thanh chân bảng và tự loại trùng nếu gọi lặp:

{{go-snippet:order-column-summaries}}

Có thể kết hợp nhiều cột tổng hợp trên cùng một bảng (ví dụ trung bình giá bán và tổng tồn kho trên `Products`), hoặc truyền danh sách `schema.SummaryKind` tường minh qua `.Summarize(..)`:

```go check="NewTable,Column,NewMoneyColumn,NewNumberColumn,Label,Suffix,Sortable,Avg,Min,Max,Summarize,SummarySum,SummaryAvg"
tinoleaf.NewTable().
	Column(
		tinoleaf.NewMoneyColumn(&p.Price).
			Label("Giá bán").
			Sortable().
			Avg().
			Min().
			Max(),
	).
	Column(
		tinoleaf.NewNumberColumn(&p.Stock).
			Label("Tồn kho").
			Suffix("cái").
			Sortable().
			Summarize(schema.SummarySum, schema.SummaryAvg),
	)
```

Bảng khai ít nhất một cột tổng hợp nhưng **không khai hành động hàng loạt** (`BulkActions` và `ExportCSV` đều trống, như bảng Đơn hàng) vẫn tự bật hộp kiểm chọn dòng để nhân viên đối soát nhanh mà không hiện thanh thao tác hàng loạt rỗng ở đầu bảng.

## Hai chế độ hoạt động: toàn truy vấn và dòng đang chọn {#hai-che-do}

- **Chưa chọn dòng nào (`selected.size === 0`):** bộ hiển thị đọc `Rows.summaries` từ phản hồi của `GET {path}/_rows/{resource}`, `GET {path}/_relations/{resource}/{key}/{relation}/_rows` hoặc `GET {path}/_pages/{page}/_tables/{block}`. Giá trị không đổi khi chuyển giữa trang 1 và trang 2 của cùng một bộ lọc, nhưng tự động thu hẹp theo `?tab=`, `?q=`, `?filter[...]`, `?rules=` và chế độ thùng rác `?trashed=`.
- **Đã chọn từ 1 dòng trở lên (`selected.size > 0`):** bộ hiển thị tính trực tiếp `Tổng`, `Trung bình`, `Thấp nhất` và `Cao nhất` trên các dòng đã tick của trang hiện tại với **0 lượt gọi mạng**. Những ô có giá trị `null` được bỏ qua khỏi mẫu số của `Trung bình` (không bao giờ chia sai hay sinh `NaN`). Nút **Xem tổng toàn bảng** chuyển thanh sang số liệu toàn truy vấn mà không bỏ chọn dòng hay ảnh hưởng thanh thao tác hàng loạt, đồng thời đổi thành **Xem tổng đã chọn** để quay lại (tick hoặc bỏ tick thêm dòng sẽ tự về chế độ đã chọn).
- **Bảng rỗng (`total == 0`):** máy chủ bỏ hoàn toàn khoá `summaries` khỏi JSON (không bao giờ phát số `0` giả khi chưa có đơn hàng khớp điều kiện) và bộ hiển thị ẩn thanh tổng hợp cùng thanh phân trang.

## Bảo mật phạm vi dữ liệu và kiểm tra lúc khởi động {#bao-mat}

- **Đúng một câu SQL tổng hợp trên truy vấn đã khoá phạm vi:** máy chủ bọc truy vấn đã lọc (bao gồm `Resource.Query(ctx, user)` của người đang xem, điều kiện xoá mềm, khoá ngoại của bảng quan hệ hoặc `PageTable.Narrow(..)`, cùng `?tab=`, `?q=`, `?filter[...]` và `?rules=`) vào một truy vấn con dẫn xuất `db.TableSub(..., "_tl_sum")` trước phân trang. Không có bất kỳ đường nào cộng nhầm bản ghi ngoài phạm vi chi nhánh, bản ghi đã xoá mềm khi đang xem danh sách sống, hay bản ghi của cha khác.
- **Danh sách trắng hoàn toàn từ máy chủ:** client không thể yêu cầu cột hay phép tính qua tham số URL. Tên cột trong biểu thức `SUM` / `AVG` / `MIN` / `MAX` chỉ lấy từ khai báo đã kiểm lúc khởi động và mọi giá trị lọc đều truyền qua tham số bind.
- **Chặn cột nhạy cảm và sai ngữ cảnh trong `tinoleaf.New`:** ứng dụng dừng khởi động ngay nếu khai tổng hợp trên khoá chính, khoá ngoại `*_id`, cột quan hệ `.BelongsTo(..)`, trường ẩn `json:"-"`, cột nằm trong `SensitiveFields` (bao gồm cả số dư ví hoặc lương nội bộ như `balance`, `credit`, `salary`), hoặc cột của `TableWidget` trên trang tổng quan.
- **Chuẩn hoá kiểu số trên 3 hệ quản trị CSDL:** PostgreSQL và MySQL trả `SUM(BIGINT)` và `AVG(...)` dưới dạng `NUMERIC`/`DECIMAL` (`[]byte` hoặc chuỗi trong `database/sql`); Tinoleaf đọc và chuẩn hoá về số JSON đồng nhất trên cả SQLite, PostgreSQL 18 và MySQL 8.4.

## Kiểm thử {#kiem-thu}

```go check="ActingAs,Get,AssertOK"
p1 := client.ActingAs(adminUser).Get("/admin/_rows/orders?per_page=10&page=1")
p1.AssertOK()

p2 := client.ActingAs(adminUser).Get("/admin/_rows/orders?per_page=10&page=2")
p2.AssertOK()
```

:::cards
- tables/money-column | MoneyColumn | Định dạng tiền tệ số nguyên VND và ISO 4217 trên cột và thanh tổng hợp.
- tables/number-column | NumberColumn | Cột số căn phải `tabular-nums` có chữ số lẻ và đơn vị đo.
- tables/shortcuts-and-tabs | Dải lối tắt và góc nhìn đã lưu | Kết hợp tab lọc nhanh với thanh tổng tự động thu hẹp theo từng lối tắt.
:::
