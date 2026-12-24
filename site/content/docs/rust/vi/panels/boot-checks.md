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

| Hạng mục kiểm tra | Điều kiện bắt buộc ở `0.4.2` |
| --- | --- |
| Quyền `access` của panel | Bắt buộc gọi `.access(..)` (để trống sẽ dừng khởi động, không bao giờ mở mặc định) |
| `id`, `path`, `brand_color`, `chrome_color`, `appearance`, `asset_prefix`, `login_hero` và `context_picker` | `id` đúng dạng slug; `path` có dạng `/admin` (chữ thường ASCII, số, `-`, `_`) và không nằm ở `/vendor` hoặc `/vendor/...`; `brand_color` và `chrome_color` (nếu đặt) là `#rrggbb`; không kết hợp `appearance.palette` với `brand_color` hoặc `chrome_color`; `asset_prefix` (nếu đặt) bắt đầu bằng `/`, không kết thúc bằng `/` và không chứa `//`, `\`, `?`, `#`, `"` hoặc khoảng trắng; không gọi đồng thời `.login_hero(..)` và `.login_scene()`; `login_hero.image_url` và `context_picker.endpoint` đúng luật URL tương đối gốc an toàn (`≤ 2048` ký tự); `login_hero.label` và `context_picker.label` dài `1..=40` ký tự, `login_hero.title` dài `1..=120` ký tự, `login_hero.text` dài `1..=240` ký tự (tiêu đề và mô tả được để rỗng); `login_footer` dài tối đa 200 ký tự |
| Hồ sơ, thông báo, khu nhân viên và tài khoản demo | `password_min_length` trong `8..=128`; `two_factor(issuer)` dài 1–60 ký tự và không có `:`; `notifications_poll_seconds` trong `30..=300` kèm `database_notifications()`; `environment_label` và `empty_entry_text` dài 1–40 ký tự; tối đa 5 tài khoản demo đủ nhãn, email và mật khẩu |
| Duy nhất slug và model | Mỗi `Resource::SLUG` dài 1–64 ký tự (`a-z`, `0-9`, `-`) và không trùng (slug `profile` được giữ riêng khi bật `Panel::profile`); mỗi kiểu `Model` chỉ gắn với tối đa một resource trong cùng panel |
| Nhóm menu (`cluster`) | `slug` của `Panel::cluster` đúng dạng `Slug`, không trùng trang dành riêng (`profile`, `login`, `logout` hoặc bắt đầu bằng `_`), không trùng resource hoặc nhóm khác; mỗi nhóm phải có ít nhất một resource; `Panel::cluster_section` chỉ gọi khi đang ở trong nhóm; nhãn nhóm và nhãn phần không được rỗng |
| Trang tuỳ biến (`CustomPage`) | `slug` đúng dạng `Slug`, không trùng `Resource`, `Cluster` hay tên dành riêng (`dashboard`, `profile`, `login`, `logout`, tiền tố `_`); bắt buộc có `.can_access(..)`; `id` của các khối trong cùng trang không được trùng nhau; `PageTable<R>` phải trỏ tới `Resource` đã đăng ký trong panel, cấm thao tác ghi và cấm cột nhạy cảm; `PageForm` có `.save(..)` bắt buộc có `.can_save(..)`, cấm trường nhạy cảm, `FileUpload` và `MultiSelect::belongs_to_many`; mọi `HeaderAction` bắt buộc có `.can_run(..)` |
| Component của ứng dụng, thẻ, đăng nhập và nguồn nội dung (từ `0.4`) | Tên component `app` gồm các phần chữ thường nối bằng `.` hoặc `-` (tối đa 64 ký tự), ID khối và tên mục không trùng; `slug` của `Panel::tabs` theo luật của nhóm menu và phải có ít nhất một trang; `sign_in` không đi cùng `Profile::two_factor` với cùng kiểu người dùng; `login_ip_limit` từ 1 trở lên; `home` không đi cùng widget của trang tổng quan; giá trị của `content_sources` là nguồn CSP hợp lệ |
| Resource đích của quan hệ | Mọi `.relationship(..)` trên cột bảng, bộ lọc, trường form, mục infolist, trường hộp thoại action, quản lý quan hệ hoặc cột `TableWidget` đều phải trỏ tới model đã đăng ký `Resource` trong cùng panel |
| Sắp xếp / tìm trên quan hệ | Cột bảng `belongs_to` (`.belongs_to(..)` / `.relationship(..)`) được phép gắn `.sortable()` và `.searchable()` (kèm `default_sort` khi `sortable`); bật `.searchable()` đòi cột tiêu đề đích là kiểu chuỗi (`String` / `Option<String>`) có tên định danh SQL thuần |
| Giới hạn bảng, form và infolist | `Table::per_page` nhận `10`, `25`, `50` hoặc `100`; `columns` của `Form`, `Section` và `Fieldset` nhận `1..=4` (không trộn section/field cấp trên với `tabs`); trường form không được dùng tên dành riêng `_expected_version`; `Infolist` nhận `1..=3` cột và `ViewAction` đòi infolist không rỗng; cột `searchable` phải có tên định danh SQL thuần |
| Action, xoá mềm, quan hệ, nút trạng thái trống, CSV và tải tệp | Action tuỳ chỉnh bắt buộc có `can_run`, handler hoặc `.url(..)` (action liên kết cấm `.handle(..)`, `.field(..)` và `.confirm*`; `.new_tab()` đòi `.url(..)`) và tên slug không trùng tên hệ thống; action thùng rác đòi `soft_delete_column()`; `RelationManager::hidden_on_edit()` đòi resource có `infolist` không rỗng; `Table::empty_action` và `.empty_action` trên quan hệ đòi `.empty_state(..)`, nhãn dài 1–60 ký tự và (với URL cố định) đúng luật URL tương đối an toàn; `FileUpload` chặn MIME chạy script và thư mục sai chuẩn, `ImageColumn`/`ImageEntry` đòi trường `FileUpload` tương ứng trên form và cấm `FileUpload` trong quản lý quan hệ hay hộp thoại action; cấm `MultiSelect::belongs_to_many` trong hộp thoại action; form `has_many` không được chứa cột khoá ngoại cha; cột nhập CSV phải là trường không nhạy cảm của form tạo |
| Widget bảng điều khiển | Id của widget phải đúng dạng slug và duy nhất; `TableWidget` giới hạn `1..=100` dòng và resource của nó phải nằm trong panel; dải thời gian và cấu hình `ChartWidget` phải hợp lệ |
| Tìm kiếm toàn panel (`⌘K`) | Mọi cột trong `globally_searchable_columns()` phải là định danh SQL thuần, không trùng lặp và không thuộc nhóm trường nhạy cảm (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …); `global_search_placeholder` (nếu đặt) không được rỗng |

## Kiểm tra mức ứng dụng trong `ServiceProvider::boot` {#kiem-tra-provider}

- **Nhiều panel cạnh nhau:** nhiều panel có thể dùng chung một kiểu người dùng `U` (ví dụ `/admin` và `/warehouse`), mỗi panel có `id`, `path` và `access(..)` riêng. Khởi động sẽ dừng nếu hai panel trùng `id`, trùng `path` hoặc lồng nhau (như `/admin` và `/admin/stock`).
- **Kiểm tra cache store:** nếu cache mặc định là `StoreConfig::Discard`, ứng dụng dừng ngay để bộ đếm đăng nhập không bao giờ bị vô hiệu hoá ngầm; nếu là `StoreConfig::Memory`, hệ thống ghi cảnh báo nhắc dùng `database` hoặc `redis` khi chạy nhiều tiến trình.

:::cards
- panels | Panel | Xem lại toàn bộ phương thức cấu hình `Panel`.
- panels/appearance | Giao diện panel | Đặt bộ màu, phông chữ, kiểu bo góc và ngăn Giao diện cho người dùng.
- panels/custom-pages | Trang tuỳ biến | Dựng trang `CustomPage<U>` với kiểm quyền mặc định từ chối trên từng khối.
- panels/multiple-panels | Nhiều panel | Đặt nhiều panel cạnh nhau dùng chung kiểu người dùng.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Tìm kiếm tiếng Việt không dấu chạy trên SQLite, PostgreSQL và MySQL mà không ghi cảnh báo khởi động.
- production | Triển khai production | Cấu hình cache dùng chung và reverse proxy trên máy chủ chạy thật.
:::
