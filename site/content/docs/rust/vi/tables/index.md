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
| `.filter(..)` | Thêm `SelectFilter` (hộp chọn hoặc `.chips()`), `TernaryFilter` hoặc `DateRangeFilter` trên thanh công cụ bảng |
| `.advanced_filters()` | Mở khung dựng câu điều kiện nâng cao (`?rules=`, tối đa 10 dòng `và`/`hoặc`) từ các cột không nhạy cảm của bảng; bổ sung hoặc ghi đè bằng `.advanced_filter_field(..)` / `.advanced_filter_fields(..)` |
| `.tab(..)`, `.tabs(..)`, `.default_tab(..)` | Khai báo tối đa 12 tab lọc định sẵn `TableTab` trên dải `PageTabs`, kèm huy hiệu số đếm bất đồng bộ `.badge()` theo phạm vi quyền |
| `.saved_views()` | Cho phép người dùng lưu, đổi tên, cập nhật và xoá lối tắt cá nhân hoặc chia sẻ nhóm trên cùng dải `PageTabs` (cần `Panel::saved_views`) |
| `.quick_view()` | Bật ngăn xem nhanh bên phải (`?preview=<key>`) ngay trên trang danh sách, dùng lại `infolist`, `can_view` và `header_actions()` |
| `.default_sort(col, dir)` | Cột và chiều sắp xếp ban đầu `SortDirection::Asc` / `Desc` (mặc định khoá chính giảm dần) |
| `.reorderable(col)` | Bật kéo thả đổi thứ tự dòng theo cột số nguyên (`i16`/`i32`/`i64`/`u16`/`u32`/`u64` hoặc `Option<...>`) qua `POST _records/{resource}/_reorder`; khi URL không có `sort`, `_rows` mặc định sắp theo cột này tăng dần rồi khoá |
| `.before_reorder(hook)` | Chạy `|ctx: ActionContext<U>, records: Vec<M>| async move { ... }` trong cùng transaction trước khi ghi cột thứ tự; trả lỗi `422` (`invalid!`) để từ chối cả đợt |
| `.per_page(u32)` | Số dòng mặc định mỗi trang trong `{10, 25, 50, 100}` (mặc định `25`, kiểm bởi `Panel::check`) |
| `.empty_state(title, desc)` | Tiêu đề và câu mô tả tuỳ chọn khi bảng không có bản ghi nào khớp |
| `.empty_action(label, url)` | Nút chính dạng `<a href>` nằm dưới mô tả trạng thái trống khi bảng thật sự trống (đòi `.empty_state(..)`, nhãn 1–60 ký tự, URL tương đối an toàn) |
| `.action(..)` | Gắn `EditAction` (`can_update`) hoặc `DeleteAction` (`can_delete`) lên từng dòng được phép |
| `.bulk_action(..)` | Gắn `BulkDeleteAction` (`can_delete` từng dòng) cho các dòng đang chọn |
| `.export_csv(..)` | Bật nút xuất CSV trên đầu trang và thanh chọn nhiều dòng qua `CsvExport` (`can_export` bắt buộc) |
| `.import_csv(..)` | Bật nút nhập CSV mở hộp thoại tải tệp mẫu và kiểm lỗi theo dòng qua `CsvImport` (`can_import` bắt buộc) |

## Nút liên kết ở trạng thái trống (`empty_action`) {#empty-action}

Thêm một nút chính dạng liên kết `<a href>` (tải cả trang) dưới mô tả của trạng thái trống bằng `.empty_action(label, url)` trên `Table<M>` (URL cố định) hoặc `.empty_action(label, |parent: &M| -> Option<String>)` trên `RelationManager` (URL tính theo bản ghi cha). Renderer **chỉ hiển thị nút khi bảng thật sự trống** — không có chữ tìm kiếm, không có giá trị lọc và không ở chế độ thùng rác.

Bản cố định trên bảng của resource:

```rust check="Table,TextColumn,empty_state,empty_action"
Table::<Product>::new()
    .column(TextColumn::make(Product::name).label("Sản phẩm"))
    .empty_state("Chưa có sản phẩm", Some("Xem danh mục trước khi tạo sản phẩm mới."))
    .empty_action("Xem danh mục", "/admin/categories")
```

Bản tính URL theo bản ghi cha trên quan hệ `Nhãn` của sản phẩm trong Shop (`ProductResource::relations`):

{{snippet:product-tags-empty-action}}

- **Ghi đè và ẩn trên bảng quan hệ:** khi quan hệ khai `.empty_action(label, |parent| ...)`, máy chủ tính URL với bản ghi cha đã nạp khi dựng `Page.relations` ở cả trang sửa và trang xem, đè lên nút cố định nếu bảng của quan hệ cũng khai `Table::empty_action`. Trả `None` hoặc URL sai luật sẽ bỏ nút (kể cả nút cố định của bảng đó) và ghi cảnh báo `warn` một lần khi URL không hợp lệ.
- **Kiểm tra lúc khởi động (`Panel::check`):** dừng ứng dụng nếu gọi `.empty_action(..)` mà không có `.empty_state(..)`, nhãn rỗng hoặc dài quá `60` ký tự, hoặc URL cố định vi phạm luật URL tương đối an toàn (bắt đầu `/`, ký tự thứ hai không phải `/`, không `\`, khoảng trắng hay ký tự điều khiển, tối đa `2048` ký tự).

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
- tables/shortcuts-and-tabs | Dải lối tắt và góc nhìn đã lưu | Gộp tab lọc định sẵn có huy hiệu đếm bất đồng bộ và lối tắt cá nhân / chia sẻ nhóm trên một dải PageTabs.
- tables/quick-view | Ngăn xem nhanh | Tra cứu chi tiết bản ghi, đối chiếu dữ liệu đang che và chạy thao tác ngay trên trang danh sách.
- tables/summaries | Thanh tổng theo lựa chọn | Hiển thị Tổng, Trung bình, Thấp nhất và Cao nhất của truy vấn đang lọc ở chân bảng và đối soát tức thì theo dòng tick.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Xem biểu thức gấp dấu theo dialect và cách đánh chỉ mục cho bảng lớn.
- actions | Action | Cơ chế cờ `_can` từng dòng và xoá hàng loạt trong một transaction.
- actions/exports-and-imports | Xuất và nhập CSV | Cấu hình `CsvExport` và `CsvImport` ở cấp `Table` với kiểm quyền bắt buộc.
- resources/relation-managers | Bản ghi liên quan | Kéo thả sắp xếp bản ghi con `has_many` với `.reorderable(..)` và `.before_reorder(..)`.
:::
