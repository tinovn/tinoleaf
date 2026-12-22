---
title: Ngăn xem nhanh bản ghi
navTitle: Ngăn xem nhanh
groupTitle: Hướng dẫn
description: Bật ngăn kéo xem nhanh bên phải ngay trên trang danh sách trong Go bằng Table.QuickView(), dùng lại Infolist, kiểm quyền CanView và thao tác đầu trang.
order: 53.5
---

Ngăn xem nhanh mở một `Drawer` bên phải (`640 px`) ngay trên trang danh sách để tra cứu chi tiết bản ghi, xem lại các trường đang được che trên bảng và chạy thao tác nghiệp vụ mà không mất bộ lọc, trang hiện tại hay vị trí cuộn của bảng.

## Bật xem nhanh trên `Table` {#bat-xem-nhanh-table}

Gọi `.QuickView()` trên `*tinoleaf.Table` của resource đã khai báo `Infolist`:

{{go-snippet:customer-table}}

Hoặc khai báo tối giản trên bảng chưa cần nút `ViewAction` rời:

```go check="NewTable,NewTextColumn,QuickView,NewInfolist,NewInfolistSection,NewTextEntry"
Table: func(c *models.Customer) *tinoleaf.Table {
	return tinoleaf.NewTable().
		Column(tinoleaf.NewTextColumn(&c.Name).Label("Khách")).
		QuickView()
},
Infolist: func(c *models.Customer) *tinoleaf.Infolist {
	return tinoleaf.NewInfolist().Section(
		tinoleaf.NewInfolistSection("Hồ sơ khách hàng").
			Entry(tinoleaf.NewTextEntry(&c.Name).Label("Tên")),
	)
},
```

- **Mặc định tắt:** không gọi `.QuickView()` thì JSON của `_schema`, `_rows` và `_infolist` giữ nguyên hoàn toàn như phiên bản cũ.
- **Kiểm tra lúc khởi động:** dừng ứng dụng nếu bật `.QuickView()` trên resource chưa khai báo `Infolist` có ít nhất một mục.
- **Bảng nhúng:** khi bảng được nhúng trong `RelationManager` hoặc `CustomPage` (`PageTable`), máy chủ tự lược bỏ `quick_view`.

## Điều hướng, bàn phím và đường dẫn `?preview=<key>` {#dieu-huong-ban-phim}

- **Mở ngăn:** bấm nút biểu tượng **Xem nhanh** ở cuối dòng (chỉ hiện với dòng có `_can.view = true`), hoặc đưa tiêu điểm bàn phím lên dòng `<tr>` rồi nhấn phím **`Space`** (không chặn phím `Space` khi tiêu điểm đang ở ô nhập, hộp chọn, nút, hộp kiểm hay ô sửa trực tiếp).
- **Lên / xuống trong trang hiện tại:** thanh đầu ngăn có hai nút **Bản ghi trước** và **Bản ghi tiếp theo** (cùng phím tắt `Alt+↑` / `Alt+↓`) bước qua các dòng có quyền xem trên trang hiện tại.
- **Lịch sử trình duyệt:** mở từ danh sách thêm một bước lịch sử (`?preview=<key>`) để bấm nút **Lùi** của trình duyệt hoặc nút đóng là quay về đúng bảng; chuyển giữa các dòng thay URL tại chỗ nên chỉ cần bấm Lùi một lần. Tải lại trang hoặc gửi đường dẫn có `?preview=<key>` mở sẵn đúng bản ghi đó.

## Quyền, dữ liệu che và thao tác trong ngăn {#quyen-du-lieu-thao-tac}

- **Cùng mô hình quyền với trang chi tiết:** mỗi lần mở dòng chỉ gọi một yêu cầu `GET {path}/_infolist/{resource}/{key}` (cấu trúc `infolist` đi kèm sẵn trong `_schema` của trang danh sách). Máy chủ kiểm `CanViewAny` (`403`), lọc qua `Query` (`404`) rồi kiểm `CanView` (`403`) trước khi tính `title` và `actions`.
- **Không rò rỉ dữ liệu ẩn hoặc che:** bảng `_rows` phía sau vẫn giữ nguyên chuỗi đã che (`.MaskVNPhone()`, `.MaskVNID()`) và không gửi thêm dữ liệu gốc. Phản hồi `_infolist` chỉ chiếu các mục khai báo trong `Infolist`; mọi trường bị ẩn khỏi `Infolist` không lọt vào bất kỳ phần nào của phản hồi, kể cả `title`.
- **Thao tác nghiệp vụ:** các `HeaderActions` được phép chạy (không gồm bản ghi trong thùng rác) xuất hiện ở chân ngăn kéo, gửi kèm `expected_version` nếu resource bật `ConflictCheck`. Chạy xong thì cả ngăn kéo lẫn bảng cùng làm mới.

:::cards
- infolists | Trang xem (Infolist) | Khai báo các khối và mục chỉ đọc dùng chung cho trang chi tiết và ngăn xem nhanh.
- tables/columns | Các loại cột | Che số điện thoại và căn cước trên bảng danh sách.
- actions | Action | Khai báo `HeaderActions` với kiểm quyền `CanRun`.
:::
