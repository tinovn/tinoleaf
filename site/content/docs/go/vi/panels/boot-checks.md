---
title: Kiểm tra lúc khởi động
navTitle: Kiểm tra lúc khởi động
description: Danh sách đầy đủ các quy tắc kiểm tra cấu hình mà tinoleaf.New và Package.Register thực thi khi ứng dụng Go khởi tạo laravel.New.
order: 81
---

Khi `laravel.New` chạy `tinoleaf.New(panels...)`, Tinoleaf biên dịch trước toàn bộ panel, resource, bảng, form và widget. Mọi lỗi khai báo đều trả `error` rõ ràng ngay từ `laravel.New` trước khi máy chủ mở cổng nhận kết nối.

## Các quy tắc kiểm tra trong `Package.Register` {#quy-tac-register}

```go check="New,NewPanel,Access"
// Mọi sai sót về resource, policy hay quan hệ sẽ báo lỗi ngay khi khởi tạo client test:
client := tests.New(t)
```

| Hạng mục kiểm tra | Điều kiện bắt buộc ở `go/v0.4.3` |
| --- | --- |
| Phiên bản schema bộ hiển thị | Tệp nhúng `go/dist/BUILD.txt` phải khớp `tinoleaf.SchemaVersion` (`1`) |
| Nhiều panel | Nhiều panel có thể dùng chung một kiểu người dùng `U` đặt cạnh nhau (ví dụ `/admin` và `/warehouse`); trùng id, trùng path hoặc path lồng nhau (như `/admin` và `/admin/stock`) sẽ dừng khởi động |
| `Access`, `Locale` và `Timezone` của panel | `.Access(..)` bắt buộc khác `nil`; `.Locale(..)` là `tinoleaf.Vi` hoặc `tinoleaf.En`; `.Timezone(..)` phải là múi giờ IANA hợp lệ nạp được qua `time.LoadLocation` |
| `Path`, `BrandColor`, `ChromeColor`, `Appearance`, `AssetPrefix`, `LoginHero` và `ContextPicker` | `Path` có dạng `/admin` (chữ thường ASCII, số, `-`, `_`) và không nằm ở `/vendor` hoặc `/vendor/...`; `BrandColor` và `ChromeColor` (nếu đặt) là `#rrggbb`; `Appearance` không được `nil`, mọi khoá `Palette`/`Font`/`Corners` phải hợp lệ và không kết hợp `Palette` với `BrandColor` hoặc `ChromeColor`; `AssetPrefix` (nếu đặt) bắt đầu bằng `/`, không kết thúc bằng `/` và không chứa `//`, `\`, `?`, `#`, `"` hoặc khoảng trắng; không gọi đồng thời `.LoginHero(..)` và `.LoginScene()`; `LoginHero` và `ContextPicker` không được `nil`, URL cùng nguồn hợp lệ (`≤ 2048` ký tự), nhãn `1..40` ký tự, tiêu đề `1..120` ký tự và mô tả `1..240` ký tự |
| Hồ sơ, thông báo, khu nhân viên và tài khoản demo | `PasswordMinLength` trong `8..128`; `TwoFactor(issuer)` dài 1–60 ký tự và không có `:`; `NotificationsPollSeconds` trong `30..300` kèm `DatabaseNotifications()`; `EnvironmentLabel` và `EmptyEntryText` dài 1–40 ký tự; tối đa 5 tài khoản demo đủ nhãn, email và mật khẩu |
| `Query` và 5 policy của resource | `Query`, `CanViewAny`, `CanView`, `CanCreate`, `CanUpdate` và `CanDelete` đều bắt buộc khác `nil` |
| Duy nhất slug và model | Mỗi `Resource.Slug` dài 1–64 ký tự (`a-z`, `0-9`, `-`) và không trùng (slug `profile` được giữ riêng khi bật `Panel.Profile`); mỗi struct model `M` chỉ gắn với tối đa một resource trong cùng panel |
| Nhóm menu (`Cluster`, `ClusterSection`) | `slug` nhóm đúng dạng `Slug` (`a-z`, `0-9`, `-`, 1–64 ký tự, không mở đầu bằng `-`), không trùng slug resource hay nhóm khác, không dùng tên dành riêng (`profile`, `login`, `logout`, hoặc bắt đầu bằng `_`), có ít nhất một `.Resource(..)`, không gọi `.ClusterSection(..)` ngoài nhóm, và nhãn nhóm lẫn nhãn phần đều không rỗng |
| Trang tuỳ biến (`CustomPage`) | `slug` đúng dạng `Slug`, không trùng `Resource`, `Cluster` hay tên dành riêng (`dashboard`, `profile`, `login`, `logout`, tiền tố `_`); bắt buộc có `.CanAccess(..)`; `id` của các khối trong cùng trang không được trùng nhau; `NewPageTable` phải trỏ tới `*Resource[M, U]` đã đăng ký trong panel, cấm thao tác ghi và cấm cột nhạy cảm; `NewPageForm` có `.Save(..)` bắt buộc có `.CanSave(..)`, cấm trường nhạy cảm, `NewFileUpload` và `NewMultiSelectRelation`; mọi `HeaderAction` bắt buộc có `CanRun` |
| Resource đích của quan hệ | Mọi `.Relationship(..)` trên cột bảng, bộ lọc, trường form, mục infolist, trường hộp thoại action, quản lý quan hệ hoặc cột `TableWidget` phải trỏ tới model đã có resource trong cùng panel, và trường JSON trên struct input phải khớp tên cột khoá ngoại |
| Sắp xếp / tìm trên quan hệ | Cột bảng `BelongsTo` (`.BelongsTo(..)` / `.Relationship(..)`) được phép gắn `.Sortable()` và `.Searchable()` (kèm `DefaultSort` khi `Sortable`); bật `.Searchable()` đòi cột tiêu đề đích là kiểu chuỗi (`string` / `*string`) có tên định danh SQL thuần |
| Giới hạn bảng, form, infolist và widget | `Table.PerPage` nhận `10`, `25`, `50`, `100`; `Table.EmptyAction` và quan hệ `.EmptyAction` đòi bảng có `EmptyState`, nhãn `1..60` ký tự và URL cố định hợp lệ theo luật URL tương đối; `Columns` của `Form`, `Section` và `Fieldset` nhận `1..4` (không trộn section/field cấp trên với `Tabs`); trường form không được dùng tên dành riêng `_expected_version`; `Infolist` nhận `1..3` cột và `ViewAction()` đòi `Infolist` không rỗng; id widget đúng dạng slug và duy nhất; `TableWidget` giới hạn `1..100` dòng và có ít nhất 1 cột |
| Action, xoá mềm, quan hệ, CSV và tải tệp | Action tuỳ chỉnh bắt buộc có `CanRun`, có `Handle` (trừ action liên kết dùng `URL`, vốn không được đi cùng `Handle`, `Field` hay `Confirm*`; `NewTab` đòi `URL`), tên slug không trùng tên hệ thống và input không có phương thức `Authorize`; action thùng rác đòi `SoftDelete`; quan hệ khai `HiddenOnEdit()` đòi resource cha có `Infolist`; `NewFileUpload` chặn MIME chạy script và thư mục sai chuẩn, `NewImageColumn`/`NewImageEntry` đòi `NewFileUpload` tương ứng trên form và cấm `NewFileUpload` trong quản lý quan hệ hay hộp thoại action; cấm `NewMultiSelectRelation` trong hộp thoại action; form `has_many` không được chứa cột khoá ngoại cha; cột nhập CSV phải là trường không nhạy cảm của form tạo |
| Tìm kiếm toàn panel (`⌘K`) | Mọi cột trong `GlobalSearchColumns` phải là con trỏ trường chuỗi (`string`/`*string`) của model, tên cột SQL thuần, không trùng lặp và không thuộc nhóm trường nhạy cảm (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …); `GlobalSearchPlaceholder` (nếu đặt) không được rỗng |
| Kiểm tra cache store | `CACHE_STORE=discard` dừng khởi động; `memory` ghi cảnh báo đa tiến trình (dùng `database` hoặc `redis` khi chạy thật) |

:::cards
- panels | Panel | Xem lại toàn bộ phương thức cấu hình `NewPanel`.
- panels/appearance | Giao diện panel | Đặt bộ màu, phông chữ, kiểu bo góc và ngăn Giao diện cho người dùng.
- panels/custom-pages | Trang tuỳ biến | Dựng trang `NewCustomPage[U]` với kiểm quyền mặc định từ chối trên từng khối.
- panels/multiple-panels | Nhiều panel | Đặt nhiều panel cạnh nhau dùng chung kiểu người dùng.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Tìm kiếm tiếng Việt không dấu chạy trên SQLite, PostgreSQL và MySQL mà không ghi cảnh báo khởi động.
- production | Triển khai production | Cấu hình cache dùng chung và reverse proxy cho binary Go chạy thật.
:::
