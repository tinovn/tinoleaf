---
title: Xuất và nhập CSV
navTitle: Xuất và nhập CSV
groupTitle: Xuất và nhập CSV
description: Cấu hình CsvExport và CsvImport trên bảng Rust với kiểm quyền bắt buộc, BOM UTF-8 cho Excel, chống chèn công thức CSV và giao dịch kiểm lỗi theo dòng.
order: 60.6
---

Tinoleaf tích hợp cặp thao tác trao đổi bảng tính CSV ở cấp `Table`:

- **`CsvExport<U>`** (`Table::export_csv(...)`) — thêm nút **Xuất CSV** trên đầu trang danh sách (ngay trước nút **Tạo**) và nút **Xuất N dòng đã chọn** trên thanh chọn nhiều dòng. Dữ liệu xuất khớp bộ lọc `q`, `filter[...]`, `sort`, `dir`, `trashed` hoặc danh sách `ids[]` hiện tại và luôn chạy qua `Resource::query(user)`.
- **`CsvImport<M, U>`** (`Table::import_csv(...)`) — thêm nút **Nhập CSV** mở hộp thoại có liên kết tải tệp mẫu `.csv`, vùng chọn tệp và bảng báo lỗi theo từng dòng.

## Xuất CSV (`CsvExport`) {#xuat-csv}

Mặc định nếu không cấu hình thêm danh sách cột riêng, `CsvExport` xuất đúng các cột đã khai báo trên `Table` (cột không khai trên bảng không bao giờ xuất ra tệp).

:::showcase action-export-csv

```rust check="Table,Resource,CsvExport,export_csv,make,filename,max_rows,can_export"
impl Resource for OrderResource {
    fn table(table: Table<Order>) -> Table<Order> {
        table.export_csv(
            CsvExport::<User>::make()
                .filename("don-hang.csv")
                .max_rows(10_000)
                .can_export(OrderPolicy::view_any),
        )
    }
}
```

| Tuỳ chọn | Mặc định | Giới hạn `Panel::check()` |
| --- | --- | --- |
| `.filename(name)` | `{slug}.csv` | Không rỗng, tối đa 120 ký tự, không chứa `/`, `\`, `..`, không ký tự điều khiển |
| `.max_rows(n)` | `10_000` | Từ `1` đến `50_000` dòng |
| `.can_export(fn)` | *Bắt buộc* | Thiếu `.can_export(...)` sẽ dừng ứng dụng lúc khởi động |
| `.on_exported(hook)` | Không có | Kiểu `User` của hook phải khớp `Resource::User` |

### Ghi nhật ký mỗi lần xuất (`on_exported`) {#on-exported}

`.on_exported(hook)` nhận một `async fn(&User, ExportReport)`. Hook chạy khi tệp đã có đủ dòng và **trước** khi tệp được gửi đi; hook trả lỗi thì người dùng nhận lỗi đó và không có tệp nào được tải về. Không có giao dịch CSDL nào đang mở khi hook chạy.

```rust check="CsvExport,ExportReport,make,can_export,on_exported"
async fn record_export(user: &User, report: ExportReport) -> laravel::Result<()> {
    AuditLog::record(user.id, "export", report.rows, report.unmasked).await
}

CsvExport::<User>::make()
    .can_export(OrderPolicy::view_any)
    .on_exported(record_export)
```

| Trường của `ExportReport` | Ý nghĩa |
| --- | --- |
| `rows` | Số bản ghi trong tệp, không tính dòng tiêu đề |
| `unmasked` | `true` khi tệp chứa giá trị đầy đủ của các cột có che; `false` khi đã che hoặc bảng không có cột che |
| `ids` | Khoá các dòng người dùng đã chọn; rỗng khi xuất cả danh sách |
| `tab`, `search`, `filters`, `rules`, `trashed` | Tab đang mở, chữ tìm, bộ lọc, bộ lọc nâng cao và trạng thái thùng rác đã dùng |
| `sort` | Thứ tự thật của các dòng: cột người xem bấm, không thì thứ tự mặc định của tab hoặc của bảng |

`ExportReport` có `Serialize` nên ghi thẳng được thành JSON.

## Nhập CSV (`CsvImport`) {#nhap-csv}

`CsvImport` yêu cầu liệt kê rõ từng cột được phép nhập qua `.column(name, label, required)`. Mọi dòng trong tệp đều đi qua `CreateInput` và kiểm tra quan hệ trong phạm vi người dùng trong **một giao dịch duy nhất** — chỉ cần một dòng không hợp lệ, toàn bộ tệp được quay lui và không bản ghi nào bị ghi vào cơ sở dữ liệu.

:::showcase action-import-csv

```rust check="Table,Resource,CsvExport,CsvImport,export_csv,import_csv,make,filename,max_rows,max_kilobytes,can_export,can_import,column"
impl Resource for ProductResource {
    fn table(table: Table<Product>) -> Table<Product> {
        table
            .export_csv(
                CsvExport::<User>::make()
                    .filename("san-pham.csv")
                    .can_export(ProductPolicy::view_any),
            )
            .import_csv(
                CsvImport::<Product, User>::make()
                    .max_rows(1_000)
                    .max_kilobytes(2_048)
                    .can_import(ProductPolicy::create)
                    .column("name", "Tên sản phẩm", true)
                    .column("sku", "SKU", true)
                    .column("category_id", "ID danh mục", true)
                    .column("price", "Giá bán (VND)", true)
                    .column("stock", "Tồn kho", false),
            )
    }
}
```

| Tuỳ chọn | Mặc định | Giới hạn `Panel::check()` |
| --- | --- | --- |
| `.max_rows(n)` | `1_000` | Từ `1` đến `50_000` dòng |
| `.max_kilobytes(kb)` | `2_048` (2 MB) | Từ `1` đến `10_240` KB (10 MB) |
| `.can_import(fn)` | *Bắt buộc* | Thiếu `.can_import(...)` sẽ dừng ứng dụng lúc khởi động |
| `.column(name, label, required)` | *Ít nhất 1 cột* | `name` là tên trường hợp lệ, có trong form tạo và không thuộc danh sách trường nhạy cảm |

## Quy tắc kiểm tra lúc khởi động (`Panel::check`) {#kiem-tra-boot}

`Panel::check()` từ chối khởi động (`PanelError`) nếu cấu hình CSV vi phạm một trong các quy tắc sau:

1. **Bắt buộc khai báo quyền:** quên `.can_export(...)` hoặc `.can_import(...)`, hoặc kiểu `User` không khớp `Resource::User`.
2. **Giới hạn dung lượng và số dòng hợp lệ:** `max_rows` ngoài `1..=50_000` hoặc `max_kilobytes` ngoài `1..=10_240`.
3. **Cột nhập hợp lệ và không nhạy cảm:** danh sách cột của `CsvImport` không được rỗng, không trùng tên trường hay nhãn, mọi cột phải khớp trường có mặt trong form tạo (`Resource::form`) và không thuộc nhóm trường nhạy cảm (như mật khẩu, token, khoá bí mật, cờ quản trị).

## Hợp đồng HTTP và an toàn dữ liệu {#hop-dong-http}

| Endpoint | Quyền kiểm tra | Thành công | Lỗi |
| --- | --- | --- | --- |
| `GET {path}/_export/{resource}` | Panel + `can_view_any` + `can_export` | `200 text/csv; charset=utf-8` (BOM UTF-8) | `401`, `403`, `404`, `422`, `429` |
| `GET {path}/_import/{resource}/template` | Panel + `can_create` + `can_import` | `200 text/csv; charset=utf-8` (dòng tiêu đề mẫu) | `401`, `403`, `404` |
| `POST {path}/_import/{resource}` | Panel + `can_create` + `can_import` | `200 CsvImportResult` | `401`, `403`, `404`, `413`, `422`, `429` |

- **Mở tiếng Việt chuẩn trên Excel:** tệp xuất và tệp mẫu gắn sẵn 3 byte UTF-8 BOM (`EF BB BF`) để Microsoft Excel hiển thị đầy đủ dấu tiếng Việt mà không cần bước chọn mã hoá thủ công.
- **Chống chèn công thức CSV (CSV Formula Injection):** mọi chuỗi bắt đầu bằng `=`, `+`, `-`, `@`, `\t` hoặc `\r` (kể cả sau khoảng trắng đầu dòng, trừ số thuần) được thêm nháy đơn `'` trước khi bọc RFC 4180, ngăn bảng tính thực thi công thức độc hại.
- **Phân biệt lỗi cả tệp và lỗi từng dòng:** tệp vượt cỡ trả `413`; lỗi định dạng hoặc thiếu cột trả `422 ValidationError` trên khoá `file`; lỗi dữ liệu theo dòng trả `422 CsvImportFailed` kèm tối đa 50 `row_errors` (số dòng tính từ dòng 2) và `total_errors` tổng số dòng lỗi để hộp thoại hiển thị gọn và báo số lỗi còn lại.
- **Tải trong cùng tab:** renderer tải tệp xuất bằng `fetch` blob trong cùng phiên để hiển thị thông báo tiếng Việt rõ ràng khi gặp `403` hoặc giới hạn nhịp `429`.

:::cards
- actions/custom-actions | Thao tác tự định nghĩa | Khai báo `Action`, `HeaderAction` và `BulkCustomAction` với `can_run` bắt buộc.
- tables | Tổng quan bảng | Cấu hình cột, bộ lọc, tìm kiếm tiếng Việt không dấu và sắp xếp.
- resources/authorization | Phân quyền resource | Thiết lập `query(user)`, `can_view_any` và `can_create`.
:::
