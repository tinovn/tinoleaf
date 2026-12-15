---
title: Kiểm tra lúc khởi động
navTitle: Kiểm tra lúc khởi động
description: Danh sách đầy đủ các quy tắc kiểm tra cấu hình mà Panel::check và TinoleafServiceProvider::boot thực thi khi ứng dụng Rust khởi động.
order: 81
---

Những mối liên kết giữa nhiều khai báo mà trình biên dịch Rust không thể kiểm hết ở mức kiểu đơn lẻ sẽ được `Panel::check` và `TinoleafServiceProvider::boot` rà soát một lần duy nhất ngay khi ứng dụng khởi động. Cấu hình sai sẽ dừng ứng dụng kèm hướng dẫn sửa cụ thể thay vì để phát sinh lỗi khi có người dùng truy cập.

## Các quy tắc trong `Panel::check` {#quy-tac-panel-check}

Bạn cũng có thể gọi thẳng `panel().check()` trong unit test:

```rust check="Panel,PanelError,check"
#[test]
fn admin_panel_configuration_is_valid() {
    crate::admin::panel().check().expect("cấu hình panel hợp lệ");
}
```

| Hạng mục kiểm tra | Điều kiện bắt buộc ở `0.1.0` |
| --- | --- |
| Quyền `access` của panel | Bắt buộc gọi `.access(..)` (để trống sẽ dừng khởi động, không bao giờ mở mặc định) |
| `path` và `asset_prefix` | `path` phải có dạng `/admin` (chữ thường ASCII, số, `-`, `_`); `asset_prefix` (nếu đặt) bắt đầu bằng `/`, không kết thúc bằng `/` và không chứa `//`, `\`, `?`, `#`, `"` hoặc khoảng trắng |
| Duy nhất slug và model | Mỗi `Resource::SLUG` dài 1–64 ký tự (`a-z`, `0-9`, `-`) và không trùng; mỗi kiểu `Model` chỉ gắn với tối đa một resource trong panel |
| Resource đích của quan hệ | Mọi `.relationship(..)` trên cột bảng, bộ lọc, ô `Select` hoặc cột `TableWidget` đều phải trỏ tới model đã đăng ký `Resource` trong cùng panel |
| Sắp xếp / tìm trên quan hệ | Cột quan hệ không được gắn `.sortable()` hoặc `.searchable()` ở `0.1.0` |
| Giới hạn bảng và form | `Table::per_page` chỉ nhận `10`, `25`, `50` hoặc `100`; `Form::columns` chỉ nhận `1` hoặc `2`; cột `searchable` phải có tên định danh SQL thuần |
| Widget bảng điều khiển | Id của widget phải đúng dạng slug và duy nhất; `TableWidget` giới hạn `1..=100` dòng và resource của nó phải nằm trong panel |
| Tìm kiếm toàn panel (`⌘K`) | Mọi cột trong `globally_searchable_columns()` phải là định danh SQL thuần, không trùng lặp và không thuộc nhóm trường nhạy cảm (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …); `global_search_placeholder` (nếu đặt) không được rỗng |

## Kiểm tra mức ứng dụng trong `ServiceProvider::boot` {#kiem-tra-provider}

- **Mỗi kiểu người dùng một panel:** đăng ký hai panel dùng chung kiểu `U` sẽ dừng khởi động (`0.1.0` lưu panel trong container theo `TypeId` của `U`).
- **Kiểm tra cache store:** nếu cache mặc định là `StoreConfig::Discard`, ứng dụng dừng ngay để bộ đếm đăng nhập không bao giờ bị vô hiệu hoá ngầm; nếu là `StoreConfig::Memory`, hệ thống ghi cảnh báo nhắc dùng `database` hoặc `redis` khi chạy nhiều tiến trình.
- **Cảnh báo driver CSDL:** nếu CSDL không phải SQLite, ứng dụng ghi cảnh báo lúc khởi động rằng tìm tiếng Việt không dấu chỉ hoạt động trên SQLite ở bản `0.1.0`.

:::cards
- panels | Panel | Xem lại toàn bộ phương thức cấu hình `Panel`.
- production | Triển khai production | Cấu hình cache dùng chung và reverse proxy trên máy chủ chạy thật.
:::
