---
title: Bảng
navTitle: Tổng quan
sectionTitle: Bảng
description: Khai báo bảng danh sách bằng cột Rust có kiểm kiểu, tìm kiếm tiếng Việt không dấu, bộ lọc dạng chip và ba trạng thái, sắp xếp, phân trang và thao tác dòng.
order: 50
---

`Resource::table` dựng một `Table<Self::Model>` mô tả các cột, bộ lọc, thứ tự sắp xếp mặc định, số dòng mỗi trang, thông báo khi rỗng và thao tác trên từng dòng hoặc hàng loạt. Bước khai báo bảng không truy vấn CSDL; `GET {path}/_rows/{resource}` mới thực thi truy vấn theo phạm vi người dùng ở từng request.

{{snippet:product-table}}

:::preview table

## Thư viện component Bảng {#thu-vien-component}

:::gallery tables

## Các phương thức trên `Table` {#phuong-thuc-table}

| Phương thức | Công dụng |
| --- | --- |
| `.column(..)` | Thêm cột `TextColumn`, `MoneyColumn`, `NumberColumn`, `BadgeColumn`, `ToggleColumn` hoặc `DateColumn` |
| `.filter(..)` | Thêm `SelectFilter` (hộp chọn hoặc `.chips()`) hoặc `TernaryFilter` trên thanh công cụ bảng |
| `.default_sort(col, dir)` | Cột và chiều sắp xếp ban đầu `SortDirection::Asc` / `Desc` (mặc định khoá chính giảm dần) |
| `.reorderable(col)` | Bật kéo thả đổi thứ tự dòng theo cột số nguyên (`i16`/`i32`/`i64`/`u16`/`u32`/`u64` hoặc `Option<...>`) qua `POST _records/{resource}/_reorder`; khi URL không có `sort`, `_rows` mặc định sắp theo cột này tăng dần rồi khoá |
| `.before_reorder(hook)` | Chạy `|ctx: ActionContext<U>, records: Vec<M>| async move { ... }` trong cùng transaction trước khi ghi cột thứ tự; trả lỗi `422` (`invalid!`) để từ chối cả đợt |
| `.per_page(u32)` | Số dòng mặc định mỗi trang trong `{10, 25, 50, 100}` (mặc định `25`, kiểm bởi `Panel::check`) |
| `.empty_state(title, desc)` | Tiêu đề và câu mô tả tuỳ chọn khi bảng không có bản ghi nào khớp |
| `.action(..)` | Gắn `EditAction` (`can_update`) hoặc `DeleteAction` (`can_delete`) lên từng dòng được phép |
| `.bulk_action(..)` | Gắn `BulkDeleteAction` (`can_delete` từng dòng) cho các dòng đang chọn |
| `.export_csv(..)` | Bật nút xuất CSV trên đầu trang và thanh chọn nhiều dòng qua `CsvExport` (`can_export` bắt buộc) |
| `.import_csv(..)` | Bật nút nhập CSV mở hộp thoại tải tệp mẫu và kiểm lỗi theo dòng qua `CsvImport` (`can_import` bắt buộc) |

## Kéo thả sắp xếp dòng (`reorderable`, `before_reorder`) {#reorderable}

Gọi `.reorderable(Model::position)` trên bảng dùng cột thứ tự số nguyên (`OrderValue`: `i16`, `i32`, `i64`, `u16`, `u32`, `u64` và `Option<...>`). Khi URL không có tham số `sort`, `GET {path}/_rows/{resource}` tự sắp theo cột thứ tự tăng dần rồi theo khoá chính:

{{snippet:category-reorderable}}

`POST {path}/_records/{resource}/_reorder` nhận `{"keys": [...]}` (1–200 khoá không trùng), kiểm quyền và phạm vi trước khi ghi: `can_view_any`, khớp đúng toàn bộ bản ghi đang sống trong `query(user)` (tối đa 200), và `can_update` cho từng bản ghi (`403` nếu thiếu quyền ở bất kỳ dòng nào; `422` nếu danh sách đã thay đổi hoặc vượt 200). Khi đạt, máy chủ chạy `.before_reorder(..)` (nếu khai báo) và cập nhật vị trí `1..=n` trong một transaction duy nhất rồi trả `204`.

Gắn `.before_reorder(..)` để kiểm tra quy tắc nghiệp vụ trước khi lưu thứ tự (xem trang Quản lý bản ghi liên quan cho ví dụ đầy đủ):

```rust check="Table,ActionContext,reorderable,before_reorder"
Table::<Category>::new()
    .reorderable(Category::position)
    .before_reorder(|_ctx: ActionContext<User>, _categories| async move {
        Ok(())
    })
```

:::cards
- tables/columns | Các loại cột | Cấu hình sáu loại cột, dòng phụ `.description(..)`, nhãn màu và ẩn cột trên màn hẹp.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Tìm tiếng Việt không dấu trên SQLite, PostgreSQL và MySQL, lọc theo quan hệ, chip lọc và sắp xếp.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Xem biểu thức gấp dấu theo dialect và cách đánh chỉ mục cho bảng lớn.
- actions | Action | Cơ chế cờ `_can` từng dòng và xoá hàng loạt trong một transaction.
- actions/exports-and-imports | Xuất và nhập CSV | Cấu hình `CsvExport` và `CsvImport` ở cấp `Table` với kiểm quyền bắt buộc.
- resources/relation-managers | Bản ghi liên quan | Kéo thả sắp xếp bản ghi con `has_many` với `.reorderable(..)` và `.before_reorder(..)`.
:::
