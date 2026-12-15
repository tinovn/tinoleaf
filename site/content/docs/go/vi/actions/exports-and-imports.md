---
title: Xuất và nhập CSV
navTitle: Xuất và nhập CSV
groupTitle: Xuất và nhập CSV
description: Cấu hình NewCSVExport và NewCSVImport trên bảng Go với kiểm quyền bắt buộc, BOM UTF-8 cho Excel, chống chèn công thức CSV và giao dịch kiểm lỗi theo dòng.
order: 60.6
---

Tinoleaf tích hợp cặp thao tác trao đổi bảng tính CSV ở cấp `*tinoleaf.Table`:

- **`NewCSVExport[U]`** (`Table.ExportCSV(...)`) — thêm nút **Xuất CSV** trên đầu trang danh sách (ngay trước nút **Tạo**) và nút **Xuất N dòng đã chọn** trên thanh chọn nhiều dòng. Dữ liệu xuất khớp bộ lọc `q`, `filter[...]`, `sort`, `dir`, `trashed` hoặc danh sách `ids[]` hiện tại và luôn chạy qua `Resource.Query(ctx, user)`.
- **`NewCSVImport[M, U]`** (`Table.ImportCSV(...)`) — thêm nút **Nhập CSV** mở hộp thoại có liên kết tải tệp mẫu `.csv`, vùng chọn tệp và bảng báo lỗi theo từng dòng.

## Xuất CSV (`NewCSVExport`) {#xuat-csv}

Mặc định nếu không khai báo thêm cột riêng, `NewCSVExport` xuất đúng các cột đã khai trên `*tinoleaf.Table` (cột không khai trên bảng không bao giờ xuất ra tệp).

:::showcase action-export-csv

```go check="NewTable,ExportCSV,NewCSVExport,Filename,MaxRows,CanExport,Resource,Table"
&tinoleaf.Resource[models.Order, models.User]{
	Slug: "orders",
	Table: func(o *models.Order) *tinoleaf.Table {
		return tinoleaf.NewTable().
			ExportCSV(
				tinoleaf.NewCSVExport[models.User]().
					Filename("don-hang.csv").
					MaxRows(10000).
					CanExport(policies.ViewAnyOrders),
			)
	},
}
```

| Tuỳ chọn | Mặc định | Giới hạn lúc khởi động |
| --- | --- | --- |
| `.Filename(name)` | `{slug}.csv` | Không rỗng, tối đa 120 ký tự, không chứa `/`, `\`, `..`, không ký tự điều khiển |
| `.MaxRows(n)` | `10000` | Từ `1` đến `50000` dòng |
| `.CanExport(ability)` | *Bắt buộc* | Thiếu `CanExport` làm panel từ chối khởi động |

## Nhập CSV (`NewCSVImport`) {#nhap-csv}

`NewCSVImport` yêu cầu liệt kê rõ từng cột được phép nhập qua `.Column(name, label, required)`. Mọi dòng trong tệp đều đi qua kiểu `Create` của resource và kiểm tra quan hệ trong phạm vi người dùng trong **một giao dịch duy nhất** — chỉ cần một dòng không hợp lệ, toàn bộ tệp được quay lui và không bản ghi nào bị ghi vào cơ sở dữ liệu.

:::showcase action-import-csv

```go check="NewTable,ExportCSV,ImportCSV,NewCSVExport,NewCSVImport,Filename,MaxRows,MaxKB,CanExport,CanImport,Column,Resource,Table"
&tinoleaf.Resource[models.Product, models.User]{
	Slug: "products",
	Table: func(p *models.Product) *tinoleaf.Table {
		return tinoleaf.NewTable().
			ExportCSV(
				tinoleaf.NewCSVExport[models.User]().
					Filename("san-pham.csv").
					CanExport(policies.ViewAnyProducts),
			).
			ImportCSV(
				tinoleaf.NewCSVImport[models.Product, models.User]().
					MaxRows(1000).
					MaxKB(2048).
					CanImport(policies.CreateProduct).
					Column("name", "Tên sản phẩm", true).
					Column("sku", "SKU", true).
					Column("category_id", "ID danh mục", true).
					Column("price", "Giá bán (VND)", true).
					Column("stock", "Tồn kho", false),
			)
	},
}
```

| Tuỳ chọn | Mặc định | Giới hạn lúc khởi động |
| --- | --- | --- |
| `.MaxRows(n)` | `1000` | Từ `1` đến `50000` dòng |
| `.MaxKB(kb)` | `2048` (2 MB) | Từ `1` đến `10240` KB (10 MB) |
| `.CanImport(ability)` | *Bắt buộc* | Thiếu `CanImport` làm panel từ chối khởi động |
| `.Column(name, label, required)` | *Ít nhất 1 cột* | `name` hợp lệ, có trong biểu mẫu tạo và không thuộc danh sách trường nhạy cảm |

## Quy tắc kiểm tra lúc khởi động {#kiem-tra-boot}

`(*Panel[U]).check()` từ chối khởi động nếu cấu hình CSV vi phạm một trong các quy tắc sau:

1. **Bắt buộc khai báo quyền và khớp kiểu:** thiếu `.CanExport(...)` hoặc `.CanImport(...)`, hoặc kiểu `M`, `U` không khớp `Resource[M, U]`.
2. **Giới hạn dung lượng và số dòng hợp lệ:** `MaxRows` ngoài `1..50000` hoặc `MaxKB` ngoài `1..10240`.
3. **Cột nhập hợp lệ và không nhạy cảm:** resource phải khai báo `Form` và `Create`; danh sách cột không rỗng, không trùng tên trường hay nhãn; mọi cột phải khớp trường có trong biểu mẫu tạo và không thuộc nhóm trường nhạy cảm (mật khẩu, token, khoá bí mật, cờ quản trị).

## Hợp đồng HTTP và an toàn dữ liệu {#hop-dong-http}

| Endpoint | Quyền kiểm tra | Thành công | Lỗi |
| --- | --- | --- | --- |
| `GET {path}/_export/{resource}` | Panel + `CanViewAny` + `CanExport` | `200 text/csv; charset=utf-8` (BOM UTF-8) | `401`, `403`, `404`, `422`, `429` |
| `GET {path}/_import/{resource}/template` | Panel + `CanCreate` + `CanImport` | `200 text/csv; charset=utf-8` (dòng tiêu đề mẫu) | `401`, `403`, `404` |
| `POST {path}/_import/{resource}` | Panel + `CanCreate` + `CanImport` | `200 CSVImportResult` | `401`, `403`, `404`, `413`, `422`, `429` |

- **Mở tiếng Việt chuẩn trên Excel:** tệp xuất và tệp mẫu gắn sẵn 3 byte UTF-8 BOM (`EF BB BF`) để Microsoft Excel hiển thị đầy đủ dấu tiếng Việt mà không cần chọn mã hoá thủ công.
- **Chống chèn công thức CSV (CSV Formula Injection):** mọi chuỗi bắt đầu bằng `=`, `+`, `-`, `@`, `\t` hoặc `\r` (kể cả sau khoảng trắng đầu dòng, trừ số thuần) được thêm nháy đơn `'` trước khi bọc RFC 4180, ngăn bảng tính thực thi công thức độc hại.
- **Phân biệt lỗi cả tệp và lỗi từng dòng:** tệp vượt cỡ trả `413`; lỗi định dạng hoặc thiếu cột trả `422 ValidationError` trên khoá `file`; lỗi dữ liệu theo dòng trả `422 CSVImportFailed` kèm tối đa 50 `row_errors` (số dòng tính từ dòng 2) và `total_errors` tổng số dòng lỗi để hộp thoại hiển thị gọn và báo số lỗi còn lại.
- **Tải trong cùng tab:** renderer tải tệp xuất bằng `fetch` blob trong cùng phiên để hiển thị thông báo tiếng Việt rõ ràng khi gặp `403` hoặc giới hạn nhịp `429`.

:::cards
- actions/custom-actions | Thao tác tự định nghĩa | Khai báo `NewAction`, `NewHeaderAction` và `NewBulkAction` với `CanRun` bắt buộc.
- tables | Tổng quan bảng | Cấu hình cột, bộ lọc, tìm kiếm tiếng Việt không dấu và sắp xếp.
- resources/authorization | Phân quyền resource | Thiết lập `Query`, `CanViewAny` và `CanCreate`.
:::
