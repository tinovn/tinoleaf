---
title: Infolist
navTitle: Tổng quan
sectionTitle: Infolist
description: Khai báo bố cục xem chi tiết chỉ đọc trong Go bằng NewInfolist, NewInfolistSection, cột phụ Aside và tám builder Entry có kiểm kiểu Go 1.27.
order: 55
---

`Resource.Infolist` nhận con trỏ mẫu `*M` và trả về `*tinoleaf.Infolist` mô tả các thẻ thông tin cùng mục hiển thị chỉ đọc trên trang xem bản ghi `{path}/{slug}/{key}`. Tương tự `Table` và `Form`, mọi mục đều nhận con trỏ trường (`&o.Code`, `&o.Total`) và được biên dịch qua `db.Fields` lúc khởi động mà không dùng chuỗi tên cột viết tay.

{{go-snippet:order-infolist}}

## Thư viện component Infolist {#thu-vien-component}

:::gallery infolists

## Các phương thức trên `Infolist` {#phuong-thuc-infolist}

| Phương thức | Công dụng |
| --- | --- |
| `tinoleaf.NewInfolist()` | Khởi tạo infolist trống một cột |
| `.Columns(n)` | Số cột mục mặc định trong mỗi section chính (`1`, `2` hoặc `3`; mặc định `1`) |
| `.Section(s)` | Thêm một thẻ `*InfolistSection` dựng bằng `NewInfolistSection("...")` |
| `.Entry(e)` | Thêm nhanh mục vào cuối section không tiêu đề gần nhất (hoặc tạo section không tiêu đề mới) |
| `.IsEmpty()` | Trả về `true` khi infolist là `nil` hoặc chưa khai báo mục nào |

## Tổ chức thẻ với `InfolistSection` {#infolist-section}

`NewInfolistSection` gom các mục thành từng thẻ sạch theo mẫu trang chi tiết:

- **Cột chính và cột phụ `.Aside()`:** khi có cả section chính và ít nhất một section `.Aside()`, giao diện tự chia hai cột chính/phụ và tự xếp dọc trên màn hình hẹp.
- **Danh sách cặp nhãn/giá trị hoặc lưới 2–3 cột:** section `1` cột (và mặc định của `.Aside()`) vẽ từng dòng nhãn–giá trị có đường kẻ phân cách; section `2` hoặc `3` cột vẽ lưới nhiều cột và tôn trọng `.ColumnSpanFull()` trên từng mục.

```go check="NewInfolist,NewInfolistSection,NewTextEntry,NewMoneyEntry,Columns,Section,Description,Aside,Entry,Label,Mono,Copyable,ColumnSpanFull"
tinoleaf.NewInfolist().
	Columns(2).
	Section(
		tinoleaf.NewInfolistSection("Thông tin đơn hàng").
			Description("Dữ liệu chỉ đọc của đơn hàng.").
			Entry(tinoleaf.NewTextEntry(&o.Code).Label("Mã đơn").Mono().Copyable()).
			Entry(tinoleaf.NewTextEntry(&o.Code).Label("Ghi chú").ColumnSpanFull()),
	).
	Section(
		tinoleaf.NewInfolistSection("Giá trị đơn").
			Aside().
			Entry(tinoleaf.NewMoneyEntry(&o.Total).Label("Tổng tiền")),
	)
```

| Phương thức trên `InfolistSection` | Công dụng |
| --- | --- |
| `tinoleaf.NewInfolistSection(title)` | Tạo section có tiêu đề thẻ (truyền `""` nếu không hiện tiêu đề) |
| `.Description(text)` | Dòng mô tả phụ nằm dưới tiêu đề thẻ |
| `.Aside()` | Đưa thẻ sang cột phụ hẹp bên phải |
| `.Columns(n)` | Ghi đè số cột (`1`, `2` hoặc `3`) riêng cho section này |
| `.Entry(e)` | Thêm một trong tám loại `Entry` (`NewTextEntry`, `NewNumberEntry`, `NewMoneyEntry`, `NewBadgeEntry`, `NewBooleanEntry`, `NewDateEntry`, `NewImageEntry`, `NewJSONEntry`) theo thứ tự khai báo |

## Kiểm tra lúc khởi động (`tinoleaf.New`) {#kiem-tra-khoi-dong}

Khi khởi tạo panel, `tinoleaf.New` tự động kiểm chứng hai quy tắc cho infolist:

1. Mọi `NewTextEntry(..).Relationship(..)` phải trỏ tới một model đã đăng ký `Resource` trong cùng panel.
2. Resource gọi `.ViewAction()` trên `Table` bắt buộc khai báo `Infolist` có ít nhất một mục; ngược lại `tinoleaf.New` trả lỗi ngay lúc khởi động.

:::cards
- resources/view-page | Trang xem chi tiết | Đường dẫn `{path}/{slug}/{key}`, `ViewAction`, endpoint `_infolist` và kiểm quyền `CanView`.
- infolists/text-entry | TextEntry | Mục văn bản hỗ trợ chữ đơn cách, nút sao chép, giữ chỗ và quan hệ `belongs_to`.
- infolists/badge-entry | BadgeEntry | Mục nhãn trạng thái ánh xạ giá trị sang năm màu ngữ nghĩa.
- infolists/image-entry | ImageEntry | Mục xem ảnh hoặc lưới ảnh cùng nguồn kèm hộp thoại phóng to.
- forms/json-input | JsonInput & JsonEntry | Nhập và xem dữ liệu JSON định dạng 2 dấu cách trên form và infolist.
- resources/authorization | Phân quyền resource | Phối hợp `CanViewAny`, `CanView`, `CanUpdate` và `CanDelete`.
:::
