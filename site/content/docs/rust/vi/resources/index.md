---
title: Resource
navTitle: Tổng quan
sectionTitle: Resource
description: Một resource biến một model thành trang danh sách, form tạo mới và form chỉnh sửa, được canh giữ ở mọi lần đọc và ghi bởi phạm vi dòng cùng năm quyền bắt buộc.
order: 30
---

Một resource nối một model của ứng dụng với khu quản trị. Thay vì tự viết controller, route, bộ tuần tự hoá JSON và giao diện React, bạn cài đặt trait `Resource` một lần: Tinoleaf tự phục vụ các endpoint danh sách, tạo, sửa, xoá, xoá hàng loạt, tra cứu lựa chọn quan hệ và vẽ giao diện theo Tino Design System v2.

## Một resource trong một khối {#mot-resource-trong-mot-khoi}

Dưới đây là trọn bộ `ProductResource` trong `examples/shop`, gồm bảng danh sách, form hai khối, truy vấn phạm vi dòng, năm hàm kiểm quyền và ba thao tác ghi CSDL:

{{snippet:product-resource}}

## Model và cột có kiểm tra kiểu {#model-va-cot-co-kieu}

Mọi builder bên trong resource đều gắn chặt với kiểu `Self::Model`:

- `Table<Product>` và `Form<Product>` chỉ nhận cột thuộc `Product`, ví dụ `TextColumn::make(Product::name)` hoặc `MoneyInput::make(Product::price)`.
- Các ràng buộc kiểu giá trị (`TextValue`, `NumberValue`, `IntegerValue`, `BoolValue`, `TemporalValue`) đảm bảo loại cột và ô nhập khớp kiểu Rust của trường—đặt `MoneyColumn` lên cột `String` hay `Toggle` lên cột `i64` sẽ báo lỗi ngay khi chạy `cargo build`.
- Liên kết `belongs_to` như `.relationship(Category::name)` lấy tiêu đề và danh sách lựa chọn qua chính resource của model đích (`CategoryResource`), được `Panel::check` kiểm chứng lúc khởi động.

## Trang nào sinh ra từ đâu {#trang-nao-sinh-ra-tu-dau}

Khi đăng ký `.resource::<ProductResource>()` vào panel ở đường dẫn `/admin`, Tinoleaf tạo ba màn hình giao diện cùng nhóm endpoint JSON tương ứng:

| Màn hình | Đường dẫn trình duyệt | Khai báo nguồn | Endpoint JSON phía sau |
| --- | --- | --- | --- |
| Trang danh sách | `/admin/products` | `Resource::table` | `GET _schema?page=products`, `GET _rows/products`, `POST _action/products/bulk_delete` |
| Trang xem chi tiết | `/admin/orders/{key}` | `Resource::infolist` + `ViewAction` | `GET _schema?page=orders/{key}`, `GET _infolist/orders/{key}` |
| Trang tạo mới | `/admin/products/create` | `Resource::form` + `CreateInput` + `create` | `GET _schema?page=products/create`, `GET _options/products/{field}`, `POST _records/products` |
| Trang chỉnh sửa | `/admin/products/{key}/edit` | `Resource::form` + `UpdateInput` + `update` / `delete` | `GET _schema?page=products/{key}/edit`, `GET _records/products/{key}`, `PATCH` / `DELETE _records/products/{key}` |

> [!NOTE]
> Trang xem chi tiết chỉ đọc được bật khi resource khai báo `Resource::infolist` và gắn `ViewAction` vào bảng. Khi không khai báo `infolist`, bấm vào dòng vẫn mở thẳng trang chỉnh sửa.

## Được canh giữ ở mọi lần đọc và ghi {#duoc-canh-giu-moi-lan-doc-ghi}

Không một endpoint nào tin vào nút bấm trên trình duyệt:

1. **Giới hạn phạm vi dòng (`query(user)`):** danh sách, đọc theo khoá, xoá hàng loạt, widget bảng, tiêu đề quan hệ và tìm kiếm `_options` đều chỉ lấy dữ liệu qua `R::query(user)`. Bản ghi nằm ngoài phạm vi trả `404`.
2. **Năm quyền bắt buộc:** `can_view_any`, `can_view`, `can_create`, `can_update` và `can_delete` không có cài đặt mặc định. Policy do lệnh sinh mã tạo luôn trả `false` cho đến khi bạn mở quyền, và quyền luôn được kiểm tra trước khi kiểm dữ liệu (`403` trước `422`).
3. **Struct input có kiểu và quay lui giao dịch:** dữ liệu ghi chỉ đi qua `CreateInput` hoặc `UpdateInput` (chống gán hàng loạt), kiểm tra khoá ngoại phải nằm trong danh sách người dùng được xem ở resource đích, và tự quay lui transaction với mã `403` nếu bản ghi sau khi ghi rơi ra ngoài `R::query(user)`.

## Danh sách hướng dẫn {#danh-sach-huong-dan}

:::cards
- resources/creating-resources | Tạo resource | Sinh mã bằng `make:tinoleaf-resource --generate`, lọc trường nhạy cảm và đăng ký vào `Panel`.
- resources/list-page | Trang danh sách | Chiếu cột, tải tiêu đề quan hệ, sắp xếp, phân trang và trạng thái rỗng.
- resources/create-and-edit-pages | Trang tạo và sửa | `CreateInput`, sửa một phần bằng `Sometimes<T>` và tuỳ biến `create`/`update`/`delete`.
- resources/view-page | Trang xem chi tiết | Khai báo `Infolist`, `ViewAction`, endpoint `_infolist` và kiểm quyền `can_view`.
- resources/relation-managers | Quản lý bản ghi liên quan | Khai báo `RelationManager::has_many` và `belongs_to_many` bên dưới trang Sửa và Xem.
- resources/authorization | Phân quyền resource | Năm hàm policy, thứ tự kiểm quyền trước kiểm dữ liệu và cờ `_can` từng dòng.
- resources/scoping | Giới hạn phạm vi dòng | Áp `query(user)` xuyên suốt truy vấn đọc, ô chọn quan hệ, xoá hàng loạt và transaction ghi.
- resources/navigation-and-labels | Nhãn, đường dẫn và số đếm menu | Quy tắc `SLUG`, khoá bản ghi chuẩn tắc, 48 biểu tượng 2 lớp, nhóm menu và `navigation_badge`.
- navigation/global-search | Tìm kiếm toàn panel (⌘K) | Khai báo `globally_searchable_columns`, `global_search_subtitle` và ô tìm nhanh trên `Topbar`.
:::

## Tham chiếu trait `Resource` {#tham-chieu-trait}

| Thành phần trên `Resource` | Loại | Công dụng |
| --- | --- | --- |
| `Model`, `User` | Kiểu liên kết | Model ORM (`Model + Serialize`) và kiểu người dùng khớp `Panel<U>` |
| `CreateInput`, `UpdateInput` | Kiểu liên kết | Struct dữ liệu đầu vào có kiểm tra (`DeserializeOwned + ValidatesRequest`) |
| `SLUG`, `ICON` | Hằng | Đoạn URL (`chữ thường`, số, `-`) và biểu tượng 2 lớp `Icon` trên thanh bên |
| `label()`, `plural_label()` | Hàm | Nhãn số ít và số nhiều (dùng cho tiêu đề trang, nút tạo và mục menu) |
| `table(..)`, `form(..)` | Hàm | Khai báo `Table<Self::Model>` và `Form<Self::Model>` |
| `infolist(..)` | Hàm tuỳ chọn | Khai báo `Infolist<Self::Model>` cho trang xem chi tiết chỉ đọc (mặc định rỗng) |
| `globally_searchable_columns()` | Hàm tuỳ chọn | Các cột chuỗi `&'static [Column<Self::Model, String>]` tham gia tìm kiếm toàn panel `⌘K` (mặc định `&[]`) |
| `global_search_subtitle(record)` | Hàm tuỳ chọn | Dòng phụ `Option<String>` hiển thị dưới tiêu đề bản ghi trong kết quả `⌘K` (mặc định `None`) |
| `record_title()` | Hàm tuỳ chọn | Tên của một bản ghi; mặc định là cột đầu tiên người đọc hiểu được |
| `query(user)` | Hàm | Truy vấn gốc `Builder<Self::Model>` giới hạn bản ghi mà `user` được chạm tới |
| `can_view_any`, `can_view`, `can_create`, `can_update`, `can_delete` | Hàm | Năm bước kiểm quyền bắt buộc trên máy chủ |
| `create`, `update`, `delete` | Hàm async | Ghi và xoá qua model ORM để giữ nguyên sự kiện, hook và mốc thời gian |
| `navigation_badge(user)` | Hàm async tuỳ chọn | Số đếm hiển thị cạnh mục menu (mặc định `Ok(None)`) |
| `navigation_badge_color(user)` | Hàm tuỳ chọn | Màu của số đếm đó (mặc định `None`; từ `0.4`) |
| `relations()` | Hàm tuỳ chọn | Danh sách `RelationManager<Self::Model, Self::User>` hiển thị dưới trang Sửa và Xem (mặc định rỗng) |

## Tên của một bản ghi {#ten-ban-ghi}

Trang xem và sửa, đường dẫn trên đầu trang, thẻ trình duyệt, hộp thoại xoá, nhãn của dòng và ô tìm toàn panel đều gọi một bản ghi bằng cùng một tên. Mặc định là cột đầu tiên của bảng mà người đọc hiểu được: chữ, ngày viết theo ngôn ngữ của panel, nhãn của huy hiệu, hoặc tiêu đề bản ghi liên quan. Khoá dạng UUID hay ULID không bao giờ hiện ra; bản ghi không có gì đọc được thì chỉ mang tên loại.

Khi một cột chưa đủ, khai các phần của tên:

```rust check="Resource,RecordTitle,record_title"
fn record_title() -> RecordTitle<DailyReport> {
    RecordTitle::new()
        .related(DailyReport::person_id, Person::name)
        .column(DailyReport::day)
}
```

Kết quả là "Trần Thu Hà, 21/12/2026". Phần trống được bỏ qua. Tiêu đề bản ghi liên quan chỉ hiện với người được xem bản ghi đó ở resource của nó, và cột bị che vẫn bị che.
