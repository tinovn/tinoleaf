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
| `.PerPage(int)` | Số dòng mặc định mỗi trang trong `{10, 25, 50, 100}` (mặc định `25`, kiểm lúc khởi động) |
| `.EmptyState(title, desc)` | Tiêu đề và câu mô tả khi bảng chưa có dòng nào khớp |
| `.EditAction()`, `.DeleteAction()` | Bật nút sửa (`CanUpdate`) và xoá đơn lẻ (`CanDelete`) trên từng dòng |
| `.BulkDeleteAction()` | Bật xoá nhiều dòng trong một transaction (`CanDelete` từng bản ghi) |
| `.ExportCSV(..)` | Bật nút xuất CSV trên đầu trang và thanh chọn nhiều dòng qua `NewCSVExport` (`CanExport` bắt buộc) |
| `.ImportCSV(..)` | Bật nút nhập CSV mở hộp thoại tải tệp mẫu và kiểm lỗi theo dòng qua `NewCSVImport` (`CanImport` bắt buộc) |

:::cards
- tables/columns | Các loại cột | Cấu hình sáu loại cột Go, dòng phụ `.Description(..)`, nhãn màu và ẩn cột trên màn hẹp.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Tìm tiếng Việt không dấu trên SQLite, PostgreSQL và MySQL, lọc theo quan hệ, chip lọc và sắp xếp.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Xem biểu thức gấp dấu theo dialect và cách đánh chỉ mục cho bảng lớn.
- tables/sqlitefold | Gói sqlitefold và fold | Cơ chế tăng tốc tìm tiếng Việt không dấu trên SQLite với `go/sqlitefold` và `go/fold`.
- actions | Action | Cơ chế cờ `_can` từng dòng và xoá hàng loạt trong một transaction.
- actions/exports-and-imports | Xuất và nhập CSV | Cấu hình `NewCSVExport` và `NewCSVImport` trên `*tinoleaf.Table` với kiểm quyền bắt buộc.
:::
