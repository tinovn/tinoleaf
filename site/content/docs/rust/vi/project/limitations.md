---
title: Giới hạn đã biết ở 0.4
navTitle: Giới hạn đã biết
description: Các giới hạn phạm vi và đánh đổi kỹ thuật được chấp nhận ở Tinoleaf 0.4.2, trích từ CHANGELOG.md và docs/quyet-dinh.md.
order: 131
---

Tinoleaf `0.4.2` giữ các hợp đồng rõ ràng và dễ kiểm chứng. Mọi ràng buộc dưới đây đều được kiểm trong mã nguồn, chặn lúc khởi động hoặc ghi nhận trong `CHANGELOG.md` và `docs/quyet-dinh.md`.

## Framework và trình điều khiển cơ sở dữ liệu {#csdl-va-framework}

- **Ghim phiên bản `laravel-rust`:** `tinoleaf` ghim `laravel-rust = ">=0.5.0, <0.6"` vì các bản minor trước `1.0` có thể đổi API (`docs/quyet-dinh.md` §1).
- **Ứng dụng chọn feature CSDL:** `tinoleaf` chỉ bật feature `database` của `laravel-rust`, nên `cargo build -p tinoleaf` không biên dịch rời nếu không có ứng dụng hoặc workspace bật driver cụ thể như `database-sqlite`, `database-postgres` hoặc `database-mysql` (`docs/quyet-dinh.md` §2).
- **CI cơ sở dữ liệu và đánh chỉ mục tìm kiếm:** tìm kiếm tiếng Việt không dấu đã chạy đồng nhất trên SQLite, PostgreSQL và MySQL / MariaDB (không còn cảnh báo khởi động), chỉ gộp chữ cái và dấu tổ hợp tiếng Việt (chưa gộp các hệ chữ có dấu khác). GitHub Actions CI chạy bộ test trên SQLite (`ci-rust`, `ci-go`) và chạy lại trên PostgreSQL 18 và MySQL 8.4 (`ci-db`). Bảng lớn cần chỉ mục biểu thức (`pg_trgm` GIN trên PostgreSQL) hoặc cột sinh (MySQL) để tránh quét toàn bảng (`CHANGELOG.md`, `guides/databases-and-search`).

## Panel, resource, bảng và biểu mẫu {#panel-va-resource}

- **Một resource cho mỗi model trong một panel:** một ứng dụng có thể đăng ký nhiều panel cạnh nhau dùng chung kiểu người dùng (ví dụ `/admin` và `/warehouse`) và mỗi panel có thể có resource riêng cho cùng model. Trong phạm vi **một panel**, tiêu đề quan hệ và `_options` tra resource đích theo kiểu model nên `Panel::check` chỉ cho phép tối đa một resource cho mỗi model trong cùng panel (`crates/tinoleaf/src/panel_check.rs`, `docs/quyet-dinh.md` §9).
- **Giới hạn trên bảng, form và tải tệp:** chưa có cột tổng hợp trên từng dòng theo quan hệ (`withCount`, `withSum`) hay cột tính toán (tổng cột ở chân bảng `sum`/`avg`/`min`/`max` đã hỗ trợ trên `MoneyColumn` và `NumberColumn`); `per_page` chỉ nhận `10`, `25`, `50` hoặc `100`; form nhận `1` đến `4` cột (kèm `Tabs` và `Fieldset`), infolist nhận `1` đến `3` cột; `FileUpload` chỉ dùng được trên form chính của resource (không dùng trong quản lý quan hệ hay hộp thoại action), `MultiSelect::belongs_to_many` chỉ dùng trong form resource; ô nhập số nguyên chưa chặn trần `2^53 - 1`, và thao tác sửa chỉ khoá dòng (`SELECT ... FOR UPDATE`) ở resource bật `CONFLICT_CHECK` và còn `TRANSACTIONAL` (`CHANGELOG.md`, `docs/quyet-dinh.md` §7, §12, §13).
- **Truy vấn widget tổng quan:** closure của `StatsWidget`, `TableWidget` và `ChartWidget` chạy trực tiếp mỗi lần tải trang tổng quan, chưa có lớp cache sẵn (`docs/quyet-dinh.md` §10).

## Xác thực, hồ sơ và lệnh sinh mã {#xac-thuc-va-sinh-ma}

- **Bộ đếm đăng nhập:** đăng nhập thành công xoá hai bộ đếm theo tài khoản đã chuẩn hoá NFKD (`5 lần / 15 phút` theo email+IP và `50 lần / 60 phút` theo email), nhưng vẫn tính vào bộ đếm theo IP (`20 lần / 15 phút`) vì `laravel-rust` `0.5` chưa có `Bucket::give_back`. Kẻ tấn công biết email quản trị và dùng khoảng 3 IP vẫn có thể chạm trần `50 lần / giờ` của tài khoản đó (`CHANGELOG.md`, `docs/quyet-dinh.md` §8, §13, §15).
- **Hồ sơ, 2FA và phiên đăng nhập:** trang hồ sơ và xác thực hai bước TOTP tích hợp yêu cầu model người dùng có khoá chính trùng auth id; danh sách phiên yêu cầu `SESSION_DRIVER=database` và chỉ thu hồi đồng loạt mọi phiên khác (chưa thu hồi từng phiên lẻ). `tinoleaf:install` vẫn sinh kiểm tra `login_guard` từ chối cột `users.two_factor_secret` / `users.two_factor_confirmed_at` nếu model `User` có sẵn các cột này của framework (2FA tích hợp của Tinoleaf lưu riêng ở bảng `tinoleaf_two_factor`) (`CHANGELOG.md`, `docs/quyet-dinh.md` §11).
- **Kiểm tra cache & băm lại mật khẩu:** kiểm tra cache lúc khởi động chỉ xét store cấp trên cùng (chưa đọc sâu bên trong `Failover` hay `Custom`); `Auth::validate` tự băm lại hash mật khẩu cũ khi khớp (`docs/quyet-dinh.md` §8, §13).
- **Phạm vi đọc model của lệnh sinh mã:** `make:tinoleaf-resource --generate` đọc trực tiếp tệp `src/models/<model>.rs` (không đọc ngược từ schema CSDL), bỏ qua enum, `usize`, `Json` và luật `exists` qua `owner_key` để lập trình viên rà tay, đổi số nhiều theo quy tắc tiếng Anh cơ bản, và chỉ sinh `make:tinoleaf-user` khi `User` khớp mẫu khởi tạo (`docs/quyet-dinh.md` §11).

:::cards
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Cấu hình SQLite, PostgreSQL, MySQL và đánh chỉ mục tìm tiếng Việt.
- panels/multiple-panels | Nhiều panel | Đặt nhiều panel cạnh nhau dùng chung kiểu người dùng.
- access/profile-and-two-factor | Hồ sơ và xác thực hai bước | Bật đổi mật khẩu, 2FA TOTP và quản lý phiên đăng nhập.
- project/roadmap | Lộ trình | Xem tính năng đã phát hành ở `0.4.2` và kế hoạch cho `0.5+`.
:::
