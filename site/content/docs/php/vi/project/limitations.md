---
title: Giới hạn đã biết ở 0.4
navTitle: Giới hạn đã biết
description: Các giới hạn phạm vi và đánh đổi kỹ thuật được chấp nhận ở Tinoleaf bản PHP 0.4.4, trích từ CHANGELOG.md và docs/quyet-dinh.md.
order: 131
---

Tinoleaf bản PHP (`0.4.4`) chia sẻ cùng hợp đồng `schema/v1` (`1.24`) với bản Rust và bản Go, và có cùng tính năng với bản Go. Component của ứng dụng, trang dạng thẻ, trang chủ theo người dùng, màu số đếm, đăng nhập qua dịch vụ khác, thứ tự riêng của tab, cách tìm riêng của bảng và chữ trong ô tìm, các tuỳ chọn của trang đăng nhập, hook sau khi xuất CSV, ghi không giao dịch và các phần thêm ở `0.4.2` ghi trong `docs/parity.md` chưa có phần khai báo ở bản PHP. Mọi ràng buộc dưới đây đều được kiểm bởi `Panel::check()`, `php artisan tinoleaf:check` hoặc ghi nhận trong `CHANGELOG.md`.

## Framework và cơ sở dữ liệu {#csdl-va-framework}

- **PHP `^8.4` và Laravel `^13.0`:** gói dùng typed class constants, `readonly` classes, enum và các cơ chế sẵn có của Laravel 13 (Eloquent, `Gate`/Policy, `Validator`, `RateLimiter`, `Storage`).
- **Tìm kiếm tiếng Việt và đánh chỉ mục:** tìm kiếm không dấu chạy đồng nhất trên SQLite (`SqliteFold` hoặc `replace()` lồng), PostgreSQL (`translate`) và MySQL / MariaDB (`replace`), chỉ gấp chữ cái và dấu tổ hợp tiếng Việt (chưa gấp hệ chữ khác). Bảng lớn cần chỉ mục biểu thức (`pg_trgm` GIN trên PostgreSQL) hoặc cột sinh (MySQL).

## Panel, resource, bảng và biểu mẫu {#panel-va-resource}

- **Một resource cho mỗi model trong một panel:** nhiều panel trong cùng ứng dụng (như `/admin` và `/warehouse`) có thể có resource riêng cho cùng một Eloquent model kèm `$policy` riêng, nhưng trong **một panel** mỗi model chỉ gắn tối đa một resource.
- **Giới hạn trên bảng, form và tải tệp:** chưa có cột tổng hợp trên từng dòng theo quan hệ (`withCount`, `withSum`) hay cột tính toán (tổng cột ở chân bảng `sum`/`avg`/`min`/`max` đã hỗ trợ trên `MoneyColumn` và `NumberColumn`); `perPage()` chỉ nhận `10`, `25`, `50` hoặc `100`; form nhận `1..4` cột (kèm `Tab` và `Fieldset`), infolist nhận `1..3` cột; `FileUpload` chỉ dùng trên form chính của resource (không dùng trong form `has_many` hay hộp thoại action); `MultiSelect::belongsToMany` chỉ dùng trên form resource; thao tác sửa chỉ khoá dòng (`SELECT ... FOR UPDATE`) ở resource bật `$conflictCheck`.
- **Truy vấn widget tổng quan:** hàm nạp dữ liệu của `StatsWidget`, `TableWidget` và `ChartWidget` chạy trực tiếp mỗi lần tải tổng quan, chưa có lớp cache tự động.

## Xác thực, hồ sơ và cache nhiều tiến trình {#xac-thuc-va-cache}

- **Trần giới hạn đăng nhập:** kẻ tấn công biết email quản trị và xoay vòng khoảng 3 IP vẫn có thể chạm trần `50 lần / giờ` (`429`) của bộ đếm tài khoản chuẩn hoá NFKD.
- **Hồ sơ, 2FA, quên mật khẩu và phiên:** danh sách phiên và việc huỷ phiên trên các thiết bị khác (bao gồm khi đặt lại mật khẩu) yêu cầu `SESSION_DRIVER=database`, và thu hồi đồng loạt các phiên khác (chưa thu hồi từng phiên lẻ). Đặt lại mật khẩu luôn đổi remember token và đăng xuất phiên trình duyệt hiện tại bất kể driver phiên.
- **Cache khi chạy nhiều worker PHP-FPM:** `CACHE_STORE=null` dừng khởi động; triển khai nhiều tiến trình hãy dùng `redis` hoặc `database` (riêng khi gọi `Tinoleaf::verifyTotp()` bên trong transaction, bắt buộc dùng `redis` để bộ đếm không bị rollback theo transaction CSDL).

:::cards
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Cấu hình SQLite, PostgreSQL, MySQL và đánh chỉ mục tìm tiếng Việt.
- panels/multiple-panels | Nhiều panel | Đặt nhiều `PanelProvider` cạnh nhau trong một ứng dụng Laravel.
- access/profile-and-two-factor | Hồ sơ và xác thực hai bước | Bật đổi mật khẩu, 2FA TOTP và quản lý phiên đăng nhập.
- project/roadmap | Lộ trình | Xem các hạng mục của bản `0.4.4` và kế hoạch tiếp theo.
:::
