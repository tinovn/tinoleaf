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
| `.Filter(..)` | Thêm `NewSelectFilter` (hộp chọn hoặc `.Chips()`) hoặc `NewTernaryFilter` trên đầu bảng |
| `.DefaultSort(&p.Col, dir)` | Cột và chiều sắp xếp ban đầu `tinoleaf.Asc` / `tinoleaf.Desc` (mặc định khoá chính giảm dần) |
| `.Reorderable(&c.Position)` | Bật kéo thả / bàn phím sắp xếp dòng, ghi thứ tự `1..n` vào cột số nguyên và sắp mặc định theo cột đó |
| `.BeforeReorder(fn)` | Hook chạy trong transaction `_reorder` với danh sách bản ghi theo thứ tự mới; trả `*web.InputError` để chặn `422` |
| `.PerPage(int)` | Số dòng mặc định mỗi trang trong `{10, 25, 50, 100}` (mặc định `25`, kiểm lúc khởi động) |
| `.EmptyState(title, desc)` | Tiêu đề và câu mô tả khi bảng chưa có dòng nào khớp |
| `.EditAction()`, `.DeleteAction()` | Bật nút sửa (`CanUpdate`) và xoá đơn lẻ (`CanDelete`) trên từng dòng |
| `.BulkDeleteAction()` | Bật xoá nhiều dòng trong một transaction (`CanDelete` từng bản ghi) |
| `.ExportCSV(..)` | Bật nút xuất CSV trên đầu trang và thanh chọn nhiều dòng qua `NewCSVExport` (`CanExport` bắt buộc) |
| `.ImportCSV(..)` | Bật nút nhập CSV mở hộp thoại tải tệp mẫu và kiểm lỗi theo dòng qua `NewCSVImport` (`CanImport` bắt buộc) |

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
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Xem biểu thức gấp dấu theo dialect và cách đánh chỉ mục cho bảng lớn.
- tables/sqlitefold | Gói sqlitefold và fold | Cơ chế tăng tốc tìm tiếng Việt không dấu trên SQLite với `go/sqlitefold` và `go/fold`.
- actions | Action | Cơ chế cờ `_can` từng dòng và xoá hàng loạt trong một transaction.
- actions/exports-and-imports | Xuất và nhập CSV | Cấu hình `NewCSVExport` và `NewCSVImport` trên `*tinoleaf.Table` với kiểm quyền bắt buộc.
:::
