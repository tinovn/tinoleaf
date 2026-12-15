---
title: Giới hạn đã biết ở 0.1
navTitle: Giới hạn đã biết
description: Các giới hạn phạm vi và đánh đổi kỹ thuật được chấp nhận ở Tinoleaf go/v0.1.0, trích từ CHANGELOG.md, go/README.md và docs/quyet-dinh.md.
order: 131
---

Tinoleaf `go/v0.1.0` có cùng phạm vi tính năng với bản Rust `0.1.0`. Mọi ràng buộc dưới đây đều được kiểm tra khi khởi động hoặc ghi nhận rõ trong `CHANGELOG.md`, `go/README.md` và `docs/quyet-dinh.md`.

## Framework và trình điều khiển cơ sở dữ liệu {#csdl-va-framework}

- **Go 1.27 & `go.laravel.com v0.3.0`:** module sử dụng tính năng của Go 1.27 (`encoding/json/v2` và phương thức generic trên `.Relationship(..)`) và tương thích với `go.laravel.com v0.3.0` (`go/README.md`, `docs/quyet-dinh.md` §14).
- **Cơ sở dữ liệu ngoài SQLite:** tìm kiếm tiếng Việt không dấu chạy trên SQLite qua `go/sqlitefold` (hàm SQL `tinoleaf_fold`, hoặc tự lùi về `replace()` lồng nếu chưa import `sqlitefold`), chỉ gộp chữ cái tiếng Việt. PostgreSQL và MySQL chưa vào ma trận CI; tìm kiếm trên hai hệ này dùng `LIKE` thường và ghi cảnh báo lúc khởi động (`go/README.md`, `CHANGELOG.md`, `docs/quyet-dinh.md` §14).

## Panel, resource, bảng và biểu mẫu {#panel-va-resource}

- **Một resource cho mỗi model:** tiêu đề quan hệ và `_options` tra resource đích theo kiểu model, nên bước kiểm tra khởi động từ chối hai resource dùng chung một kiểu model trong cùng panel (`docs/quyet-dinh.md` §9, §14).
- **Giới hạn trên bảng và form:** cột quan hệ `belongs_to` chưa gắn được `.Sortable()` hay `.Searchable()`; chưa có cột tổng hợp hay cột tính toán; `PerPage` chỉ nhận `10`, `25`, `50` hoặc `100`; khu biểu mẫu chỉ nhận `1` hoặc `2` cột; ô nhập số nguyên chưa chặn trần `2^53 - 1` (`docs/quyet-dinh.md` §7, §12, §13).
- **Truy vấn widget tổng quan:** hàm nạp dữ liệu của widget chạy trực tiếp mỗi lần tải trang tổng quan, chưa có lớp cache sẵn (`docs/quyet-dinh.md` §10).

## Xác thực và lệnh sinh mã {#xac-thuc-va-sinh-ma}

- **Trần giới hạn đăng nhập và xác thực hai lớp (2FA):** kẻ tấn công biết email quản trị và dùng khoảng 3 địa chỉ IP có thể chạm trần `50 lần / giờ` (`429`) của tài khoản đó. Hàm `LoginGuard` sinh tự động từ chối tài khoản đã bật trường 2FA vì `go/v0.1.0` chưa có bước nhập mã 2FA (`CHANGELOG.md`, `docs/quyet-dinh.md` §15).
- **Cache khi chạy nhiều tiến trình:** bộ đếm đăng nhập đặt trong `config.Cache.Store`; `discard` làm dừng khởi động, `memory` ghi cảnh báo, và triển khai nhiều tiến trình bắt buộc dùng store dùng chung (`database` hoặc `redis`) (`docs/quyet-dinh.md` §14).
- **Phạm vi đọc model của lệnh sinh mã:** `make:tinoleaf-resource --generate` đọc tệp struct trong `models/` bằng `go/ast` (không đọc ngược từ schema CSDL), bỏ qua thẻ `json:"-"` cùng các kiểu phức hợp để lập trình viên rà tay, và `tinoleaf:install` chỉ sinh `make:tinoleaf-user` khi `models.User` khớp mẫu khởi tạo (`docs/quyet-dinh.md` §15).

:::cards
- project/roadmap | Lộ trình | Xem các giới hạn dự kiến giải quyết ở bản `0.2.0` và các bản tiếp theo.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem các quy tắc `Package.Register` rà soát khi gọi `laravel.New`.
:::
