---
title: Tìm kiếm toàn panel (⌘K)
navTitle: Tìm kiếm toàn panel
description: Bật ô tìm kiếm toàn cục ⌘K / Ctrl+K trên Topbar bằng globally_searchable_columns, global_search_subtitle và Panel::global_search_placeholder trong Rust.
order: 86
---

Tìm kiếm toàn panel đặt ô tìm **`⌘K` / `Ctrl+K`** trực tiếp trên thanh trên (`Topbar` của Tino Design System v2). Từ bất kỳ màn hình nào, người vận hành có thể gõ tiếng Việt không dấu để nhảy nhanh tới một trang trên menu hoặc mở thẳng bản ghi khớp trên nhiều resource cùng lúc.

## Khai báo cột tìm toàn cục trên Resource {#khai-bao-resource}

Mặc định mọi resource đều trả danh sách rỗng và **không** tham gia tìm kiếm toàn panel. Để bật cho một resource, ghi đè `globally_searchable_columns()` với các cột chuỗi có kiểm kiểu của model và tuỳ chọn `global_search_subtitle()` cho dòng phụ dưới tiêu đề kết quả:

```rust check="Resource,Column,globally_searchable_columns,global_search_subtitle"
impl Resource for ProductResource {
    // ...
    fn globally_searchable_columns() -> &'static [Column<Product, String>] {
        &[Product::name, Product::sku]
    }

    fn global_search_subtitle(record: &Product) -> Option<String> {
        Some(format!("SKU: {}", record.sku))
    }
}
```

- `globally_searchable_columns()` nhận `&'static [Column<Self::Model, String>]`, nhờ đó trình biên dịch Rust chặn ngay cột sai kiểu hoặc cột thuộc model khác ở bước `cargo build`.
- `global_search_subtitle(record)` nhận bản ghi đã đi qua `query(user)` và trả `Option<String>` (mặc định `None`). Bộ hiển thị ghép nhãn resource phía trước dòng phụ, ví dụ `"Sản phẩm · SKU: BM-001"`.

## Tuỳ chỉnh chữ gợi ý trên `Panel` {#tuy-chon-panel}

Dùng `.global_search_placeholder(..)` trên `Panel` để đổi dòng gợi ý xuất hiện trong ô `⌘K` và bên trong khung thả xuống:

```rust check="Panel,make,path,global_search_placeholder"
Panel::make("admin")
    .path("/admin")
    .global_search_placeholder("Tìm đơn hàng, sản phẩm, khách hàng…")
```

Nếu không gọi `.global_search_placeholder(..)`, bộ hiển thị dùng dòng gợi ý mặc định theo ngôn ngữ đang chọn (`"Tìm bản ghi, trang…"` / `"Search records, pages…"`). Chuỗi trống hoặc chỉ gồm khoảng trắng sẽ bị `Panel::check` chặn ngay lúc khởi động.

## Kiểm tra lúc khởi động (`Panel::check`) {#kiem-tra-khoi-dong}

Khi ứng dụng khởi động, `Panel::check` kiểm tra toàn bộ cột khai báo trong `globally_searchable_columns()`:

- **Định danh SQL thuần:** tên cột chỉ gồm chữ cái ASCII, chữ số và `_`.
- **Không trùng cột:** mỗi cột chỉ xuất hiện một lần trên cùng resource.
- **Chặn trường nhạy cảm:** từ chối ngay lúc khởi động mọi cột thuộc nhóm thông tin đăng nhập, bí mật hoặc định danh cá nhân nhạy cảm (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, `api_token`, `client_secret`, `ssn`, `cccd`, …) kèm hướng dẫn xoá khỏi `globally_searchable_columns()`.

## Hành vi bàn phím và giao diện trên `Topbar` {#hanh-vi-giao-dien}

Bộ hiển thị nối thẳng vào khung thả xuống của `Topbar` trong `tino-ui` (không dựng hộp thoại giữa màn hình):

- **Tự ẩn theo quyền:** ô tìm chỉ xuất hiện khi phản hồi `_schema` có trường `global_search` (tức người dùng hiện tại có quyền `can_view_any` trên ít nhất một resource có tìm toàn cục).
- **Phím tắt và điều hướng:** `⌘K` hoặc `Ctrl+K` mở khung tìm, `ArrowUp` / `ArrowDown` đổi mục đang chọn, `Enter` mở mục đang chọn và `Escape` đóng khung rồi trả focus về nút mở.
- **Gợi ý điều hướng nhanh + kết quả máy chủ:** các mục trong `navigation` khớp tên (bỏ dấu tiếng Việt) hiện ngay lập tức ở đầu danh sách, nối tiếp là bản ghi từ `GET {path}/_search?q=` (chờ gõ `180 ms`, huỷ yêu cầu cũ bằng `AbortController` và lưu đệm `[panel, "global-search", q]` trong `15 giây`).
- **Nhấn `Enter` khi chưa chọn mục:** nếu đang ở trang danh sách có cột `searchable`, áp ngay `?q=` lên bảng hiện tại; ngược lại chuyển sang resource đầu tiên có tìm kiếm kèm `?q=`.
- **Thích ứng màn hình:** dưới `1241 px` ô tìm thu gọn thành nút kính lúp trên thanh trên; từ `767 px` trở xuống khung thả xuống mở rộng toàn chiều ngang dưới thanh trên.

## Quy tắc bảo mật trên máy chủ {#bao-mat-may-chu}

Endpoint `GET {path}/_search?q=` tuân thủ đúng hợp đồng `schema/v1/http-contract.md`:

| Quy tắc | Hành vi máy chủ |
| --- | --- |
| Xác thực và quyền panel | Bắt buộc qua phiên quản trị (`401`) cùng `access` và `login_guard` (`403`) |
| Giới hạn tốc độ | Tối đa `60` yêu cầu / phút / người dùng (`429` kèm `Retry-After`) |
| Kiểm độ dài `q` | Cắt khoảng trắng hai đầu; chuỗi rỗng trả `{"hits": []}`; dài hơn `100` ký tự Unicode trả `422` |
| Phân quyền và phạm vi | Chỉ truy vấn resource thoả `can_view_any(user)`, đi qua `query(user)` và tự lọc `deleted_at IS NULL` khi bật xoá mềm |
| Giới hạn số kết quả | Tối đa `5` bản ghi mỗi resource và tối đa `20` kết quả toàn panel |
| Đích mở `href` | Ưu tiên trang Xem (có `infolist` và `can_view`), tiếp đến trang Sửa (`can_update`), cuối cùng là trang Danh sách lọc sẵn `?q=` |

:::cards
- panels | Panel | Xem toàn bộ phương thức cấu hình `Panel`, gồm `.global_search_placeholder(..)`.
- panels/boot-checks | Kiểm tra lúc khởi động | Danh sách đầy đủ các quy tắc mà `Panel::check` rà soát.
- resources/scoping | Giới hạn phạm vi dòng | Cách `query(user)` canh giữ mọi truy vấn đọc, gồm cả `_search`.
:::
