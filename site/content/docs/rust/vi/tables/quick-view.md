---
title: Ngăn xem nhanh bản ghi
navTitle: Ngăn xem nhanh
groupTitle: Hướng dẫn
description: Bật ngăn kéo xem nhanh bên phải ngay trên trang danh sách trong Rust bằng Table::quick_view(), dùng lại Infolist, kiểm quyền can_view và thao tác đầu trang.
order: 53.5
---

Ngăn xem nhanh mở một `Drawer` bên phải (`640 px`) ngay trên trang danh sách để tra cứu chi tiết bản ghi, xem lại các trường đang được che trên bảng và chạy thao tác nghiệp vụ mà không mất bộ lọc, trang hiện tại hay vị trí cuộn của bảng.

## Bật xem nhanh trên `Table` {#bat-xem-nhanh-table}

Gọi `.quick_view()` trên `Table<M>` của resource đã khai báo `infolist`:

{{snippet:customer-table}}

Hoặc khai báo tối giản trên bảng chưa cần nút `ViewAction` rời:

```rust check="Table,TextColumn,quick_view,Infolist,InfolistSection,TextEntry"
fn table(table: Table<Customer>) -> Table<Customer> {
    table
        .column(TextColumn::make(Customer::name).label("Khách"))
        .quick_view()
}

fn infolist(infolist: Infolist<Customer>) -> Infolist<Customer> {
    infolist.section(
        InfolistSection::make("Hồ sơ khách hàng")
            .entry(TextEntry::make(Customer::name).label("Tên")),
    )
}
```

- **Mặc định tắt:** không gọi `.quick_view()` thì JSON của `_schema`, `_rows` và `_infolist` giữ nguyên hoàn toàn như phiên bản cũ.
- **Kiểm tra lúc khởi động (`Panel::check`):** dừng ứng dụng nếu bật `.quick_view()` trên resource chưa khai báo `fn infolist` có ít nhất một mục.
- **Bảng nhúng:** khi bảng được nhúng trong `RelationManager` hoặc `CustomPage` (`PageTable`), máy chủ tự lược bỏ `quick_view`.

## Điều hướng, bàn phím và đường dẫn `?preview=<key>` {#dieu-huong-ban-phim}

- **Mở ngăn:** bấm nút biểu tượng **Xem nhanh** ở cuối dòng (chỉ hiện với dòng có `_can.view = true`), hoặc đưa tiêu điểm bàn phím lên dòng `<tr>` rồi nhấn phím **`Space`** (không chặn phím `Space` khi tiêu điểm đang ở ô nhập, hộp chọn, nút, hộp kiểm hay ô sửa trực tiếp).
- **Lên / xuống trong trang hiện tại:** thanh đầu ngăn có hai nút **Bản ghi trước** và **Bản ghi tiếp theo** (cùng phím tắt `Alt+↑` / `Alt+↓`) bước qua các dòng có quyền xem trên trang hiện tại.
- **Lịch sử trình duyệt:** mở từ danh sách thêm một bước lịch sử (`?preview=<key>`) để bấm nút **Lùi** của trình duyệt hoặc nút đóng là quay về đúng bảng; chuyển giữa các dòng thay URL tại chỗ nên chỉ cần bấm Lùi một lần. Tải lại trang hoặc gửi đường dẫn có `?preview=<key>` mở sẵn đúng bản ghi đó.

## Quyền, dữ liệu che và thao tác trong ngăn {#quyen-du-lieu-thao-tac}

- **Cùng mô hình quyền với trang chi tiết:** mỗi lần mở dòng chỉ gọi một yêu cầu `GET {path}/_infolist/{resource}/{key}` (cấu trúc `infolist` đi kèm sẵn trong `_schema` của trang danh sách). Máy chủ kiểm `can_view_any` (`403`), lọc qua `query(user)` (`404`) rồi kiểm `can_view(user, &record)` (`403`) trước khi tính `title` và `actions`.
- **Không rò rỉ dữ liệu ẩn hoặc che:** bảng `_rows` phía sau vẫn giữ nguyên chuỗi đã che (`.mask_vn_phone()`, `.mask_vn_id()`) và không gửi thêm dữ liệu gốc. Phản hồi `_infolist` chỉ chiếu các mục khai báo trong `infolist`; mọi trường bị ẩn khỏi `infolist` không lọt vào bất kỳ phần nào của phản hồi, kể cả `title`.
- **Thao tác nghiệp vụ:** các `header_actions()` được phép chạy (không gồm bản ghi trong thùng rác) xuất hiện ở chân ngăn kéo, gửi kèm `expected_version` nếu resource bật `CONFLICT_CHECK`. Chạy xong thì cả ngăn kéo lẫn bảng cùng làm mới.

:::cards
- infolists | Trang xem (Infolist) | Khai báo các khối và mục chỉ đọc dùng chung cho trang chi tiết và ngăn xem nhanh.
- tables/columns | Các loại cột | Che số điện thoại và căn cước trên bảng danh sách.
- actions | Action | Khai báo `header_actions()` với kiểm quyền `can_run`.
:::
