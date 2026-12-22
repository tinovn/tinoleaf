---
title: Bảng
navTitle: Tổng quan
sectionTitle: Bảng
description: Khai báo bảng danh sách trong Go với con trỏ trường có kiểm kiểu, tìm kiếm tiếng Việt không dấu trên SQLite, PostgreSQL và MySQL, bộ lọc chip và ba trạng thái, sắp xếp và phân trang.
order: 50
---

`Resource.Table` nhận một con trỏ mẫu `*M` và trả về `*tinoleaf.Table` mô tả các cột, bộ lọc, thứ tự sắp xếp mặc định, số dòng mỗi trang, thông báo khi rỗng cùng thao tác trên từng dòng hoặc hàng loạt. `GET {path}/_rows/{resource}` thực thi truy vấn trong phạm vi người dùng cho từng request.

{{go-snippet:product-table}}

:::preview table

## Thư viện component Bảng {#thu-vien-component}

:::gallery tables

## Các phương thức trên `Table` {#phuong-thuc-table}

| Phương thức | Công dụng |
| --- | --- |
| `.Column(..)` | Thêm `NewTextColumn`, `NewMoneyColumn`, `NewNumberColumn`, `NewBadgeColumn`, `NewToggleColumn` hoặc `NewDateColumn` |
| `.Filter(..)` | Thêm `NewSelectFilter` (hộp chọn hoặc `.Chips()`), `NewTernaryFilter` hoặc `NewDateRangeFilter` trên đầu bảng |
| `.AdvancedFilters()` | Mở khung dựng câu điều kiện nâng cao (`?rules=`, tối đa 10 dòng `và`/`hoặc`) từ các cột không nhạy cảm của bảng; bổ sung hoặc ghi đè bằng `.AdvancedFilterField(..)` / `.AdvancedFilterFields(..)` |
| `.Tab(..)`, `.Tabs(..)`, `.DefaultTab(..)` | Khai báo tối đa 12 tab lọc định sẵn `TableTab` trên dải `PageTabs`, kèm huy hiệu số đếm bất đồng bộ `.Badge()` theo phạm vi quyền |
| `.SavedViews()` | Cho phép người dùng lưu, đổi tên, cập nhật và xoá lối tắt cá nhân hoặc chia sẻ nhóm trên cùng dải `PageTabs` (cần `Panel.SavedViews`) |
| `.QuickView()` | Bật ngăn xem nhanh bên phải (`?preview=<key>`) ngay trên trang danh sách, dùng lại `Infolist`, `CanView` và `HeaderActions` |
| `.DefaultSort(&p.Col, dir)` | Cột và chiều sắp xếp ban đầu `tinoleaf.Asc` / `tinoleaf.Desc` (mặc định khoá chính giảm dần) |
| `.Reorderable(&c.Position)` | Bật kéo thả / bàn phím sắp xếp dòng, ghi thứ tự `1..n` vào cột số nguyên và sắp mặc định theo cột đó |
| `.BeforeReorder(fn)` | Hook chạy trong transaction `_reorder` với danh sách bản ghi theo thứ tự mới; trả `*web.InputError` để chặn `422` |
| `.PerPage(int)` | Số dòng mặc định mỗi trang trong `{10, 25, 50, 100}` (mặc định `25`, kiểm lúc khởi động) |
| `.EmptyState(title, desc)` | Tiêu đề và câu mô tả khi bảng chưa có dòng nào khớp |
| `.EmptyAction(label, url)` | Nút liên kết chính đặt dưới mô tả của trạng thái trống (URL tương đối cố định, nhãn `1..60` ký tự; đòi có `EmptyState`) |
| `.EditAction()`, `.DeleteAction()` | Bật nút sửa (`CanUpdate`) và xoá đơn lẻ (`CanDelete`) trên từng dòng |
| `.BulkDeleteAction()` | Bật xoá nhiều dòng trong một transaction (`CanDelete` từng bản ghi) |
| `.ExportCSV(..)` | Bật nút xuất CSV trên đầu trang và thanh chọn nhiều dòng qua `NewCSVExport` (`CanExport` bắt buộc) |
| `.ImportCSV(..)` | Bật nút nhập CSV mở hộp thoại tải tệp mẫu và kiểm lỗi theo dòng qua `NewCSVImport` (`CanImport` bắt buộc) |

## Nút ở trạng thái trống (`EmptyAction`) {#nut-trang-thai-trong}

Gắn một nút liên kết chính (`<a href>` tải cả trang) ngay dưới mô tả của trạng thái trống khi bảng hoàn toàn chưa có dữ liệu. Bộ hiển thị chỉ hiện nút này khi bảng **thật sự trống** (không có chữ tìm kiếm, không có bộ lọc đang bật và không ở chế độ thùng rác).

### URL cố định trên bảng resource (`Table.EmptyAction`) {#empty-action-table}

```go check="NewTable,Column,NewTextColumn,EmptyState,EmptyAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên")).
	EmptyState("Chưa có danh mục", "Tạo danh mục đầu tiên để phân loại sản phẩm.").
	EmptyAction("Tạo danh mục", "/admin/categories/create")
```

### URL tính theo bản ghi cha trên bảng quan hệ (`Relation.EmptyAction`) {#empty-action-relation}

Trên `NewHasMany` hoặc `NewBelongsToMany`, dùng `.EmptyAction(label, func(*M) string)` để tính URL theo bản ghi cha đã nạp ở cả trang sửa lẫn trang xem. Ví dụ quan hệ **Nhãn** của sản phẩm trong Shop Go:

{{go-snippet:product-tags-empty-action}}

- **Ưu tiên nút động:** nếu bảng của quan hệ cũng khai `Table.EmptyAction`, nút động trên quan hệ sẽ đè lên nút cố định; closure trả `""` sẽ ẩn hẳn nút (bỏ cả nút cố định).
- **Luật URL và cảnh báo:** URL theo cùng quy tắc URL tương đối an toàn (bắt đầu `/`, không `//`, không `\`, không khoảng trắng/ký tự điều khiển, tối đa `2048` ký tự). URL sai từ closure bị bỏ nút và ghi `warn` một lần.
- **Kiểm tra lúc khởi động:** dừng nếu bảng (của resource hay quan hệ) khai `EmptyAction` mà không có `EmptyState`, nhãn rỗng hoặc dài quá `60` ký tự, hoặc URL cố định vi phạm luật URL.

## Kéo thả sắp xếp dòng (`Reorderable` & `BeforeReorder`) {#reorderable}

Gọi `.Reorderable(&c.Position)` (nhận cột số nguyên `IntegerValue`: `int*` / `uint*`) để bật tay nắm kéo thả, nút chuyển lên/xuống và phím tắt trên danh sách. Khi URL không có tham số `sort`, `GET {path}/_rows/{resource}` tự động sắp theo cột thứ tự tăng dần rồi theo khoá chính:

{{go-snippet:category-reorderable}}

Có thể gắn thêm `.BeforeReorder(func(ctx context.Context, user *U, records []*M) error)` để kiểm tra quy tắc nghiệp vụ trên thứ tự mới trước khi ghi vào CSDL. Nếu hook trả `*web.InputError`, máy chủ huỷ transaction và trả `422`:

```go check="NewTable,Column,NewTextColumn,Reorderable,BeforeReorder"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&c.Name)).
	Reorderable(&c.Position).
	BeforeReorder(func(ctx context.Context, user *models.User, records []*models.Category) error {
		if len(records) > 0 && records[0].Slug == "archive" {
			return &web.InputError{Fields: validation.Errors{{
				Field:    "keys",
				Messages: []string{"Không đưa danh mục lưu trữ lên vị trí đầu."},
			}}}
		}
		return nil
	})
```

### Quy tắc máy chủ của `POST {path}/_records/{resource}/_reorder` {#hop-dong-reorder}

- Bảng chưa gọi `.Reorderable(..)` trả `404`.
- Kiểm `CanViewAny` trước khi đọc body (`403` trước `422`), rồi kiểm `CanUpdate` trên từng bản ghi trong phạm vi (`403` nếu thiếu dù chỉ một dòng).
- Thân gửi `{"keys": [...]}` phải chứa `1..=200` khoá không trùng và khớp **chính xác toàn bộ** bản ghi còn sống trong `Query(ctx, user)` (bỏ thùng rác); lệch danh sách trả `422` (`"Danh sách đã thay đổi, hãy tải lại trang."`).
- Ghi cột thứ tự `1..n` theo đúng thứ tự `keys` trong một transaction và trả `204`.

:::cards
- tables/columns | Các loại cột | Cấu hình sáu loại cột Go, dòng phụ `.Description(..)`, nhãn màu và ẩn cột trên màn hẹp.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Tìm tiếng Việt không dấu trên SQLite, PostgreSQL và MySQL, lọc theo quan hệ, chip lọc và sắp xếp.
- tables/shortcuts-and-tabs | Dải lối tắt và góc nhìn đã lưu | Gộp tab lọc định sẵn có huy hiệu đếm bất đồng bộ và lối tắt cá nhân / chia sẻ nhóm trên một dải PageTabs.
- tables/quick-view | Ngăn xem nhanh | Tra cứu chi tiết bản ghi, đối chiếu dữ liệu đang che và chạy thao tác ngay trên trang danh sách.
- tables/summaries | Thanh tổng theo lựa chọn | Hiển thị Tổng, Trung bình, Thấp nhất và Cao nhất của truy vấn đang lọc ở chân bảng và đối soát tức thì theo dòng tick.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Xem biểu thức gấp dấu theo dialect và cách đánh chỉ mục cho bảng lớn.
- tables/sqlitefold | Gói sqlitefold và fold | Cơ chế tăng tốc tìm tiếng Việt không dấu trên SQLite với `go/sqlitefold` và `go/fold`.
- actions | Action | Cơ chế cờ `_can` từng dòng và xoá hàng loạt trong một transaction.
- actions/exports-and-imports | Xuất và nhập CSV | Cấu hình `NewCSVExport` và `NewCSVImport` trên `*tinoleaf.Table` với kiểm quyền bắt buộc.
:::
