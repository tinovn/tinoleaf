---
title: Xuất và nhập CSV
navTitle: Xuất và nhập CSV
groupTitle: Xuất và nhập CSV
description: Cấu hình CsvExport và CsvImport trên bảng PHP với kiểm quyền bắt buộc, BOM UTF-8 cho Excel, chống chèn công thức CSV và giao dịch kiểm lỗi theo dòng.
order: 60.6
---

Tinoleaf tích hợp cặp thao tác trao đổi bảng tính CSV ở cấp `Table`:

- **`CsvExport`** (`Table::exportCsv(...)`) — thêm nút **Xuất CSV** trên đầu trang danh sách (ngay trước nút **Tạo**) và nút **Xuất N dòng đã chọn** trên thanh chọn nhiều dòng. Dữ liệu xuất khớp bộ lọc `q`, `filter[...]`, `sort`, `dir`, `trashed` hoặc danh sách `ids[]` hiện tại và luôn chạy qua `Resource::query($user)`.
- **`CsvImport`** (`Table::importCsv(...)`) — thêm nút **Nhập CSV** mở hộp thoại có liên kết tải tệp mẫu `.csv`, vùng chọn tệp và bảng báo lỗi theo từng dòng.

## Xuất CSV (`CsvExport`) {#xuat-csv}

`CsvExport` xuất đúng các cột đã khai trên `Table` (cột không khai trên bảng không bao giờ xuất ra tệp).

:::showcase action-export-csv

```php check="Table,exportCsv,CsvExport,filename,maxRows,canExport"
public static function table(Table $table): Table
{
    return $table->exportCsv(
        CsvExport::make()
            ->filename('don-hang.csv')
            ->maxRows(10000)
            ->canExport([OrderPolicy::class, 'viewAny']),
    );
}
```

| Tuỳ chọn | Mặc định | Giới hạn lúc khởi động |
| --- | --- | --- |
| `->filename($name)` | `{slug}.csv` | Không rỗng, tối đa 120 ký tự, không chứa `/`, `\`, `..`, không ký tự điều khiển |
| `->maxRows($n)` | `10000` | Từ `1` đến `50000` dòng |
| `->canExport($cb)` | *Bắt buộc* | Thiếu `canExport` làm `Panel::check()` từ chối khởi động |

## Nhập CSV (`CsvImport`) {#nhap-csv}

`CsvImport` yêu cầu liệt kê rõ từng cột được phép nhập qua `->column($name, $label, $required = false)`. Mọi dòng trong tệp đều đi qua `Resource::createRules()`, `mutateFormDataBeforeCreate()`, kiểm tra quan hệ trong phạm vi người dùng và `createRecord()` trong **một giao dịch `DB::transaction` duy nhất** — chỉ cần một dòng không hợp lệ, toàn bộ tệp được quay lui và không bản ghi nào bị ghi vào cơ sở dữ liệu.

:::showcase action-import-csv

```php check="Table,exportCsv,importCsv,CsvExport,CsvImport,filename,maxRows,maxKb,canExport,canImport,column"
public static function table(Table $table): Table
{
    return $table
        ->exportCsv(
            CsvExport::make()
                ->filename('san-pham.csv')
                ->canExport([ProductPolicy::class, 'viewAny']),
        )
        ->importCsv(
            CsvImport::make()
                ->maxRows(1000)
                ->maxKb(2048)
                ->canImport([ProductPolicy::class, 'create'])
                ->column('name', 'Tên sản phẩm', true)
                ->column('sku', 'SKU', true)
                ->column('category_id', 'ID danh mục', true)
                ->column('price', 'Giá bán (VND)', true)
                ->column('stock', 'Tồn kho', false),
        );
}
```

| Tuỳ chọn | Mặc định | Giới hạn lúc khởi động |
| --- | --- | --- |
| `->maxRows($n)` | `1000` | Từ `1` đến `50000` dòng |
| `->maxKb($kb)` | `2048` (2 MB) | Từ `1` đến `10240` KB (10 MB) |
| `->canImport($cb)` | *Bắt buộc* | Thiếu `canImport` làm `Panel::check()` từ chối khởi động |
| `->column($name, $label, $required)` | *Ít nhất 1 cột* | `$name` hợp lệ, có trong biểu mẫu tạo và không thuộc danh sách trường nhạy cảm |

## Quy tắc kiểm tra lúc khởi động {#kiem-tra-boot}

`Panel::check()` từ chối khởi động nếu cấu hình CSV vi phạm một trong các quy tắc sau:

1. **Bắt buộc khai báo quyền:** thiếu `->canExport(...)` hoặc `->canImport(...)`.
2. **Giới hạn dung lượng và số dòng hợp lệ:** `maxRows` ngoài `1..50000` hoặc `maxKb` ngoài `1..10240`.
3. **Cột nhập hợp lệ và không nhạy cảm:** resource phải khai báo `form()`; danh sách cột không rỗng, không trùng tên trường hay nhãn; mọi cột phải khớp trường có trong biểu mẫu tạo và không thuộc nhóm trường nhạy cảm (mật khẩu, token, khoá bí mật, cờ quản trị).

## Hợp đồng HTTP và an toàn dữ liệu {#hop-dong-http}

| Endpoint | Quyền kiểm tra | Thành công | Lỗi |
| --- | --- | --- | --- |
| `GET {path}/_export/{resource}` | Panel + `Policy::viewAny` + `canExport` | `200 text/csv; charset=utf-8` (BOM UTF-8) | `401`, `403`, `404`, `422`, `429` |
| `GET {path}/_import/{resource}/template` | Panel + `Policy::create` + `canImport` | `200 text/csv; charset=utf-8` (dòng tiêu đề mẫu) | `401`, `403`, `404` |
| `POST {path}/_import/{resource}` | Panel + `Policy::create` + `canImport` | `200 CsvImportResult` | `401`, `403`, `404`, `413`, `422`, `429` |

- **Mở tiếng Việt chuẩn trên Excel:** tệp xuất và tệp mẫu gắn sẵn 3 byte UTF-8 BOM (`EF BB BF`) để Microsoft Excel hiển thị đầy đủ dấu tiếng Việt mà không cần chọn mã hoá thủ công.
- **Chống chèn công thức CSV (CSV Formula Injection):** mọi chuỗi bắt đầu bằng `=`, `+`, `-`, `@`, `\t` hoặc `\r` (kể cả sau khoảng trắng đầu dòng, trừ số thuần) được thêm nháy đơn `'` trước khi bọc RFC 4180, ngăn bảng tính thực thi công thức độc hại.
- **Phân biệt lỗi cả tệp và lỗi từng dòng:** tệp vượt cỡ trả `413`; lỗi định dạng hoặc thiếu cột trả `422 ValidationError` trên khoá `file`; lỗi dữ liệu theo dòng trả `422 CsvImportFailed` kèm tối đa 50 `row_errors` (số dòng tính từ dòng 2) và `total_errors` tổng số dòng lỗi để hộp thoại hiển thị gọn và báo số lỗi còn lại.
- **Tải trong cùng tab:** bộ hiển thị tải tệp xuất bằng `fetch` blob trong cùng phiên để hiển thị thông báo tiếng Việt rõ ràng khi gặp `403` hoặc giới hạn nhịp `429`.

:::cards
- actions/custom-actions | Thao tác tự định nghĩa | Khai báo `Action`, `HeaderAction` và `BulkAction` với `canRun` bắt buộc.
- tables | Tổng quan bảng | Cấu hình cột, bộ lọc, tìm kiếm tiếng Việt không dấu và sắp xếp.
- resources/authorization | Phân quyền resource | Thiết lập `Resource::query($user)`, `Policy::viewAny` và `Policy::create`.
:::
