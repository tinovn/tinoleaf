---
title: Giới hạn đã biết ở 0.1
navTitle: Giới hạn đã biết
description: Các giới hạn phạm vi và đánh đổi kỹ thuật được chấp nhận ở Tinoleaf 0.1.0, trích từ CHANGELOG.md và docs/quyet-dinh.md.
order: 131
---

Tinoleaf `0.1.0` chủ đích giữ bề mặt tính năng gọn và dễ kiểm chứng. Mọi ràng buộc dưới đây đều được kiểm tra khi khởi động hoặc ghi nhận rõ trong `CHANGELOG.md` và `docs/quyet-dinh.md`.

## Framework và trình điều khiển cơ sở dữ liệu {#csdl-va-framework}

- **Ghim phiên bản `laravel-rust`:** `tinoleaf` ghim `laravel-rust = ">=0.3.0, <0.4"` vì các bản minor trước `1.0` có thể đổi API (`docs/quyet-dinh.md` §1).
- **Ứng dụng chọn feature CSDL:** `tinoleaf` chỉ bật feature `database` của `laravel-rust`, nên `cargo build -p tinoleaf` không biên dịch rời nếu không có ứng dụng hoặc workspace bật driver cụ thể như `database-sqlite` (`docs/quyet-dinh.md` §2).
- **Cơ sở dữ liệu ngoài SQLite:** tìm kiếm tiếng Việt không dấu hiện chạy trên SQLite (quét bảng qua `replace()` lồng quanh `lower()`, chỉ gộp chữ cái tiếng Việt). PostgreSQL chưa vào ma trận CI và vẫn phân biệt dấu tiếng Việt khi tìm (ứng dụng ghi cảnh báo lúc khởi động); MySQL chưa hỗ trợ ở `0.1.0` (`CHANGELOG.md`, `docs/quyet-dinh.md` §2, §9, §13).

## Panel, resource, bảng và biểu mẫu {#panel-va-resource}

- **Một panel cho mỗi kiểu người dùng & một resource cho mỗi model:** panel đăng ký vào container theo kiểu người dùng, còn quan hệ tra resource đích theo kiểu model, nên `Panel::check` chỉ cho phép tối đa một panel trên mỗi kiểu `User` và một resource trên mỗi model (`docs/quyet-dinh.md` §8, §9).
- **Giới hạn trên bảng và form:** cột quan hệ `belongs_to` chưa gắn được `.sortable()` hay `.searchable()`; chưa có cột tổng hợp hay cột tính toán; `per_page` chỉ nhận `10`, `25`, `50` hoặc `100`; khu biểu mẫu chỉ nhận `1` hoặc `2` cột; ô nhập số nguyên chưa chặn trần `2^53 - 1` (`docs/quyet-dinh.md` §7, §12, §13).
- **Truy vấn widget tổng quan:** closure của widget chạy trực tiếp mỗi lần tải trang tổng quan, chưa có lớp cache sẵn (`docs/quyet-dinh.md` §10).

## Xác thực và lệnh sinh mã {#xac-thuc-va-sinh-ma}

- **Bộ đếm đăng nhập và xác thực hai lớp (2FA):** đăng nhập thành công xoá hai bộ đếm theo tài khoản (`5 lần / 15 phút` theo email+IP và `50 lần / 60 phút` theo email), nhưng vẫn tính vào bộ đếm theo IP (`20 lần / 15 phút`) vì `laravel-rust 0.3.0` chưa xuất `Bucket::give_back`. Kẻ tấn công biết email quản trị và dùng khoảng 3 IP có thể chạm trần `50 lần / giờ` của tài khoản đó. Hàm `login_guard` sinh tự động từ chối người dùng đã bật `two_factor_secret` hoặc `two_factor_confirmed_at` vì `0.1.0` chưa có bước nhập mã 2FA (`CHANGELOG.md`, `docs/quyet-dinh.md` §8, §11, §15).
- **Kiểm tra cache & băm lại mật khẩu:** kiểm tra cache lúc khởi động chỉ xét store cấp trên cùng (chưa đọc sâu bên trong `Failover` hay `Custom`); `Auth::validate` tự băm lại hash mật khẩu cũ khi khớp (`docs/quyet-dinh.md` §8, §13).
- **Phạm vi đọc model của lệnh sinh mã:** `make:tinoleaf-resource --generate` đọc trực tiếp tệp `src/models/<model>.rs` (không đọc ngược từ schema CSDL), bỏ qua enum, `usize`, `Json` và luật `exists` qua `owner_key` để lập trình viên rà tay, đổi số nhiều theo quy tắc tiếng Anh cơ bản, và chỉ sinh `make:tinoleaf-user` khi `User` khớp mẫu khởi tạo (`docs/quyet-dinh.md` §11).

:::cards
- project/roadmap | Lộ trình | Xem các giới hạn dự kiến giải quyết ở bản `0.2.0` và các bản tiếp theo.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem đầy đủ các quy tắc `Panel::check` rà soát khi mở ứng dụng.
:::
