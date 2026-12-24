---
title: Giới hạn đã biết ở 0.4
navTitle: Giới hạn đã biết
description: Các giới hạn phạm vi và đánh đổi kỹ thuật được chấp nhận ở Tinoleaf go/v0.4.4, trích từ CHANGELOG.md, go/README.md và docs/quyet-dinh.md.
order: 131
---

Tinoleaf `go/v0.4.4` có cùng tính năng với bản PHP `0.4.4`. Component của ứng dụng, trang dạng thẻ, trang chủ theo người dùng, màu số đếm, đăng nhập qua dịch vụ khác, thứ tự riêng của tab, cách tìm riêng của bảng và chữ trong ô tìm, các tuỳ chọn của trang đăng nhập, hook sau khi xuất CSV, ghi không giao dịch và các phần thêm ở `0.4.2` ghi trong `docs/parity.md` chưa có phần khai báo ở bản Go; các phần đó nằm ở bản Rust. Mọi ràng buộc dưới đây đều được kiểm trong mã nguồn, chặn lúc khởi động hoặc ghi nhận trong `CHANGELOG.md`, `go/README.md` và `docs/quyet-dinh.md`.

## Framework và trình điều khiển cơ sở dữ liệu {#csdl-va-framework}

- **Go 1.27 & `go.laravel.com v0.3.0`:** module sử dụng tính năng của Go 1.27 (`encoding/json/v2` và phương thức generic trên `.Relationship(..)`) và tương thích với `go.laravel.com v0.3.0` (`go/README.md`, `docs/quyet-dinh.md` §14).
- **CI cơ sở dữ liệu và đánh chỉ mục tìm kiếm:** tìm kiếm tiếng Việt không dấu đã chạy đồng nhất trên SQLite (`go/sqlitefold` hoặc tự lùi về `replace()` lồng), PostgreSQL (`translate`) và MySQL / MariaDB (không còn cảnh báo khởi động), chỉ gộp chữ cái và dấu tổ hợp tiếng Việt (chưa gộp các hệ chữ có dấu khác). GitHub Actions CI chạy bộ test trên SQLite (`ci-rust`, `ci-go`) và chạy lại trên PostgreSQL 18 và MySQL 8.4 (`ci-db`). Bảng lớn cần chỉ mục biểu thức (`pg_trgm` GIN trên PostgreSQL) hoặc cột sinh (MySQL) (`go/README.md`, `guides/databases-and-search`).

## Panel, resource, bảng và biểu mẫu {#panel-va-resource}

- **Một resource cho mỗi model trong một panel:** một ứng dụng có thể đăng ký nhiều panel cạnh nhau dùng chung kiểu người dùng (ví dụ `/admin` và `/warehouse`) và mỗi panel có thể có resource riêng cho cùng model. Trong phạm vi **một panel**, tiêu đề quan hệ và `_options` tra resource đích theo kiểu model nên bước kiểm tra khởi động từ chối hai resource dùng chung một kiểu model trong cùng panel (`go/panel_check.go`, `docs/quyet-dinh.md` §9, §14).
- **Giới hạn trên bảng, form và tải tệp:** chưa có cột tổng hợp trên từng dòng theo quan hệ (`withCount`, `withSum`) hay cột tính toán (tổng cột ở chân bảng `Sum`/`Avg`/`Min`/`Max` đã hỗ trợ trên `MoneyColumn` và `NumberColumn`); `PerPage` chỉ nhận `10`, `25`, `50` hoặc `100`; form nhận `1` đến `4` cột (kèm `Tabs` và `Fieldset`), infolist nhận `1` đến `3` cột; `NewFileUpload` chỉ dùng được trên form chính của resource (không dùng trong quản lý quan hệ hay hộp thoại action), `NewMultiSelectRelation` chỉ dùng trong form resource; ô nhập số nguyên chưa chặn trần `2^53 - 1`, và thao tác sửa chỉ khoá dòng (`SELECT ... FOR UPDATE`) ở resource bật `ConflictCheck` (`CHANGELOG.md`, `docs/quyet-dinh.md` §7, §12, §13).
- **Truy vấn widget tổng quan:** hàm nạp dữ liệu của `StatsWidget`, `TableWidget` và `ChartWidget` chạy trực tiếp mỗi lần tải trang tổng quan, chưa có lớp cache sẵn (`docs/quyet-dinh.md` §10).

## Xác thực, hồ sơ và lệnh sinh mã {#xac-thuc-va-sinh-ma}

- **Trần giới hạn đăng nhập:** kẻ tấn công biết email quản trị và dùng khoảng 3 địa chỉ IP vẫn có thể chạm trần `50 lần / giờ` (`429`) của bộ đếm tài khoản đã chuẩn hoá NFKD (`CHANGELOG.md`, `docs/quyet-dinh.md` §15).
- **Hồ sơ, 2FA và phiên đăng nhập:** trang hồ sơ và xác thực hai bước TOTP tích hợp yêu cầu model người dùng có khoá chính trùng auth id; danh sách phiên yêu cầu `SESSION_DRIVER=database` và chỉ thu hồi đồng loạt mọi phiên khác (chưa thu hồi từng phiên lẻ). `tinoleaf:install` vẫn sinh kiểm tra `LoginGuard` từ chối `TwoFactorSecret` / `TwoFactorConfirmedAt` nếu model `models.User` có sẵn các trường này (2FA tích hợp của Tinoleaf lưu riêng ở bảng `tinoleaf_two_factor`) (`CHANGELOG.md`, `docs/quyet-dinh.md` §15).
- **Cache khi chạy nhiều tiến trình:** bộ đếm đăng nhập đặt trong `config.Cache.Store`; `discard` làm dừng khởi động, `memory` ghi cảnh báo, và triển khai nhiều tiến trình bắt buộc dùng store dùng chung (`database` hoặc `redis`) (`docs/quyet-dinh.md` §14).
- **Phạm vi đọc model của lệnh sinh mã:** `make:tinoleaf-resource --generate` đọc tệp struct trong `models/` bằng `go/ast` (không đọc ngược từ schema CSDL), bỏ qua thẻ `json:"-"` cùng các kiểu phức hợp để lập trình viên rà tay, và `tinoleaf:install` chỉ sinh `make:tinoleaf-user` khi `models.User` khớp mẫu khởi tạo (`docs/quyet-dinh.md` §15).

:::cards
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Cấu hình SQLite, PostgreSQL, MySQL và đánh chỉ mục tìm tiếng Việt.
- panels/multiple-panels | Nhiều panel | Đặt nhiều panel cạnh nhau dùng chung kiểu người dùng.
- access/profile-and-two-factor | Hồ sơ và xác thực hai bước | Bật đổi mật khẩu, 2FA TOTP và quản lý phiên đăng nhập.
- project/roadmap | Lộ trình | Xem tính năng đã phát hành ở `go/v0.4.4` và kế hoạch cho `0.5+`.
:::
