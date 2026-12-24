---
title: Kiểm tra lúc khởi động
navTitle: Kiểm tra lúc khởi động
description: Danh sách đầy đủ các quy tắc kiểm tra tĩnh trong Panel::check() lúc boot() và kiểm tra đối chiếu CSDL của php artisan tinoleaf:check.
order: 81
---

Tinoleaf bản PHP kiểm tra cấu hình theo hai tầng: `Tinoleaf::check()` / `Panel::check()` chạy ngay khi ứng dụng `boot()` (không chạm CSDL) và `php artisan tinoleaf:check` đối chiếu thêm tên cột với lược đồ bảng thật. Mọi lỗi khai báo đều ném ngoại lệ kèm đường dẫn sửa rõ ràng trước khi ứng dụng nhận lưu lượng thật.

## Hai lớp kiểm tra {#hai-lop-kiem-tra}

```php check="Tinoleaf"
// Chạy kiểm tĩnh toàn bộ panel đã đăng ký trong bài test hoặc khi khởi động:
Tinoleaf::check();
```

```sh
# Kiểm tra tĩnh + đối chiếu tên cột với CSDL hiện tại (nên đưa vào CI):
php artisan tinoleaf:check
```

| Hạng mục kiểm tra | Điều kiện bắt buộc ở `0.4.1` |
| --- | --- |
| Phiên bản schema bộ hiển thị | Tệp `php/dist/BUILD.txt` phải khớp `Tinoleaf::SCHEMA_VERSION` (`1`) |
| Nhiều panel | Nhiều `PanelProvider` có thể đặt cạnh nhau (ví dụ `/admin` và `/warehouse`); trùng `id`, trùng `path` hoặc `path` lồng nhau (như `/admin` và `/admin/stock`) sẽ dừng khởi động |
| `access`, `locale` và `timezone` | `->access(...)` bắt buộc khai báo; `->locale(...)` là `Locale::Vi` hoặc `Locale::En`; `->timezone(...)` phải là múi giờ IANA hợp lệ |
| `path`, `brandColor`, `chromeColor`, `appearance`, `assetPrefix`, `loginHero` và `contextPicker` | `path` có dạng `/admin` (chữ thường ASCII, số, `-`, `_`) và không nằm dưới `/vendor`; `brandColor` và `chromeColor` là `#rrggbb`; không kết hợp `Appearance::palette(...)` với `brandColor` hoặc `chromeColor`; `assetPrefix` bắt đầu bằng `/`, không kết thúc bằng `/` và không chứa `//`, `\`, `?`, `#`, `"` hoặc khoảng trắng; cấm gọi đồng thời `loginHero()` và `loginScene()`; URL cùng nguồn hợp lệ (`≤ 2048` ký tự), nhãn `1..40`, tiêu đề `1..120`, mô tả `1..240` |
| Hồ sơ, thông báo, khu nhân viên và tài khoản demo | `passwordMinLength` trong `8..128`; `twoFactor($issuer)` dài `1..60` ký tự và không chứa `:`; `notificationsPollSeconds` trong `30..300` kèm `databaseNotifications()`; `environmentLabel` và `emptyEntryText` dài `1..40` ký tự; tối đa 5 `demoLogin(...)` |
| Policy của resource | Mỗi `Resource` phải tìm thấy lớp Policy (qua `$policy` hoặc `Gate::getPolicyFor($model)`) có đủ 5 phương thức `viewAny`, `view`, `create`, `update`, `delete` |
| Duy nhất slug và model | Mỗi `$slug` dài `1..64` ký tự (`a-z`, `0-9`, `-`), không trùng và không trùng `profile` khi bật `profile()`; mỗi Eloquent model chỉ gắn với tối đa một resource trong cùng một panel |
| Nhóm menu (`cluster`, `clusterSection`) | `$slug` cluster đúng dạng slug, không trùng slug resource/cluster khác hay tên dành riêng (`profile`, `login`, `logout`, bắt đầu bằng `_`), có ít nhất một `resource()`, không gọi `clusterSection()` ngoài cluster, nhãn không rỗng |
| Trang tuỳ biến (`CustomPage`) | `$slug` đúng dạng slug, không trùng `Resource`, `Cluster` hay tên dành riêng (`dashboard`, `profile`, `login`, `logout`, tiền tố `_`); bắt buộc có `canAccess(...)`; `id` của các khối trong cùng trang không trùng nhau; `PageTable` phải trỏ tới lớp `Resource` đã đăng ký trong panel, cấm thao tác ghi và cấm cột nhạy cảm; `PageForm` có `save(...)` bắt buộc có `canSave(...)`, cấm trường nhạy cảm, `FileUpload` và `MultiSelect::belongsToMany`; mọi `HeaderAction` bắt buộc có `canRun(...)` |
| Resource đích của quan hệ | Mọi `->relationship(...)` trên cột, bộ lọc, trường form, mục infolist, hộp thoại action, quản lý quan hệ hoặc `TableWidget` phải trỏ tới model đã đăng ký resource trong cùng panel |
| Sắp xếp / tìm trên quan hệ | Cột bảng `belongsTo` (`->belongsTo(...)` / `->relationship(...)`) được phép gắn `->sortable()` và `->searchable()` (kèm `defaultSort` khi `sortable`); bật `->searchable()` đòi cột tiêu đề đích có định danh SQL thuần và kiểu chuỗi/văn bản khi chạy `tinoleaf:check` |
| Giới hạn bảng, form, infolist và widget | `Table::perPage` chỉ nhận `10`, `25`, `50`, `100`; `emptyAction()` đòi `emptyState()`, nhãn `1..60` ký tự và URL tương đối an toàn; `columns()` của `Form`, `Section`, `Fieldset` trong `1..4` (không trộn `tabs()` với `section()`/`field()` cấp trên); trường form không được dùng tên dành riêng `_expected_version`; `Infolist` nhận `1..3` cột và `viewAction()` đòi `infolist()` không rỗng; id widget đúng dạng slug và duy nhất; `TableWidget` giới hạn `1..100` dòng và có ít nhất 1 cột |
| Action, xoá mềm, quan hệ, CSV và tải tệp | `Action`/`HeaderAction`/`BulkAction` bắt buộc có `canRun(...)`, có `handle(...)` (trừ action liên kết `url(...)` vốn cấm trộn `handle`/`field`/`confirm*`; `newTab()` đòi `url()`); action thùng rác đòi model dùng trait `SoftDeletes`; quan hệ đặt `hiddenOnEdit()` đòi cha có `infolist()`; `FileUpload` chặn MIME thực thi và cấm dùng trong form `has_many`/hộp thoại action; `ImageColumn`/`ImageEntry` đòi `FileUpload` tương ứng trên form; cấm `MultiSelect::belongsToMany` trong hộp thoại action và cấm `disabledWhen()` trên `FileUpload` / `MultiSelect::belongsToMany`; form `has_many` không được chứa cột khoá ngoại cha |
| Tìm kiếm toàn panel (`⌘K`) | Mọi cột trong `globallySearchableColumns()` phải là định danh cột SQL thuần, không trùng lặp và không thuộc nhóm nhạy cảm (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …); `globalSearchPlaceholder` không được rỗng |
| Kiểm tra cache store | `CACHE_STORE=null` dừng khởi động; `array` chỉ dùng trong test, khi chạy nhiều worker PHP-FPM hãy dùng `database` hoặc `redis` |
| Đối chiếu CSDL (`php artisan tinoleaf:check`) | Kiểm tra mọi tên cột chuỗi trong bảng, bộ lọc, form, infolist, tìm toàn cục và khoá ngoại quan hệ đều tồn tại trong bảng thật của model Eloquent |

:::cards
- panels | Panel | Xem lại toàn bộ phương thức cấu hình `Panel`.
- panels/appearance | Giao diện panel | Đặt bộ màu, phông chữ, kiểu bo góc và ngăn Giao diện cho người dùng.
- panels/custom-pages | Trang tuỳ biến | Dựng trang `CustomPage` với kiểm quyền mặc định từ chối trên từng khối.
- panels/multiple-panels | Nhiều panel | Đặt nhiều `PanelProvider` cạnh nhau trong một ứng dụng Laravel.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Tìm kiếm tiếng Việt không dấu trên SQLite, PostgreSQL và MySQL.
- production | Triển khai production | Cấu hình cache dùng chung, PHP-FPM và reverse proxy khi chạy thật.
:::
